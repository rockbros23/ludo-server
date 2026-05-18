const jwt = require('jsonwebtoken');
const User = require('../models/User');
const WalletService = require('../services/WalletService');
const GameSession = require('../models/GameSession');

/**
 * Socket.IO initialization with JWT authentication and event routing.
 */
function initializeSocket(io, matchmakingService) {

  // JWT Auth middleware for Socket.IO
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token || socket.handshake.query?.token;
      if (!token) {
        return next(new Error('Authentication required'));
      }

      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(decoded.userId).select('-passwordHash');

      if (!user || user.isBanned || user.isGhost) {
        return next(new Error('Invalid user'));
      }

      socket.user = user;
      socket.userId = user._id.toString();
      next();
    } catch (error) {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`[Socket] Connected: ${socket.user.username} (${socket.id})`);

    // Mark user online
    User.findByIdAndUpdate(socket.userId, { isOnline: true, lastSeen: new Date() }).exec();

    // ─── Matchmaking Events ───

    /**
     * Join a pool queue
     */
    socket.on('pool:join', async ({ poolId }) => {
      try {
        await matchmakingService.joinPool(poolId, socket.user, socket);
      } catch (error) {
        socket.emit('pool:error', { error: 'Failed to join pool.' });
        console.error('[Socket] pool:join error:', error.message);
      }
    });

    /**
     * Leave a pool queue
     */
    socket.on('pool:leave', async ({ poolId }) => {
      try {
        await matchmakingService.leavePool(poolId, socket.user._id);
      } catch (error) {
        console.error('[Socket] pool:leave error:', error.message);
      }
    });

    // ─── In-Game Events ───

    /**
     * Player rolls dice — with server-side turn validation
     */
    socket.on('game:roll', ({ roomId }) => {
      const game = matchmakingService.activeGames.get(roomId);
      if (!game) return;

      const playerIndex = game.players.findIndex(
        p => p.userId.toString() === socket.userId
      );
      if (playerIndex === -1) return;

      // Turn validation: only the current player can roll
      if (game.currentPlayerIndex !== playerIndex) {
        socket.emit('game:error', { error: 'Not your turn.' });
        return;
      }

      // Prevent double-roll
      if (game.phase === 'SELECTING') {
        socket.emit('game:error', { error: 'Already rolled this turn.' });
        return;
      }

      game.phase = 'SELECTING';

      // Generate dice value server-side (authoritative)
      const diceValue = Math.floor(Math.random() * 6) + 1;
      game.lastDiceValue = diceValue;

      // Reset turn timer
      _resetTurnTimer(io, game, roomId, matchmakingService);

      // Broadcast to all players in room
      io.to(roomId).emit('game:rolled', {
        color: game.players[playerIndex].color,
        value: diceValue,
        timestamp: Date.now(),
      });
    });

    /**
     * Player selects a token to move
     */
    socket.on('game:select', ({ roomId, tokenIndex, direction }) => {
      const game = matchmakingService.activeGames.get(roomId);
      if (!game) return;

      const playerIndex = game.players.findIndex(
        p => p.userId.toString() === socket.userId
      );
      if (playerIndex === -1) return;

      // Turn validation
      if (game.currentPlayerIndex !== playerIndex) {
        socket.emit('game:error', { error: 'Not your turn.' });
        return;
      }

      const playerColor = game.players[playerIndex].color;

      // Advance turn (extra turn on 6)
      if (game.lastDiceValue !== 6) {
        game.currentPlayerIndex = (game.currentPlayerIndex + 1) % game.players.length;
        // Skip forfeited/disconnected players
        _skipInactivePlayers(game);
      }
      game.phase = 'IDLE';
      game.lastDiceValue = null;

      // Reset turn timer for next player
      _resetTurnTimer(io, game, roomId, matchmakingService);

      // Notify ghost AI if next player is ghost
      if (matchmakingService.ghostAI) {
        const nextPlayer = game.players[game.currentPlayerIndex];
        if (nextPlayer && nextPlayer.isGhost) {
          matchmakingService.ghostAI.scheduleGhostTurn(roomId, game, game.currentPlayerIndex);
        }
      }

      // Broadcast move to all players
      io.to(roomId).emit('game:moved', {
        color: playerColor,
        tokenIndex,
        direction: direction || 1,
        timestamp: Date.now(),
      });
    });

    /**
     * Chat message in game
     */
    socket.on('game:chat', ({ roomId, text }) => {
      const game = matchmakingService.activeGames.get(roomId);
      if (!game) return;

      const player = game.players.find(
        p => p.userId.toString() === socket.userId
      );
      if (!player) return;

      // Rate limit: max 1 message per 2 seconds
      const now = Date.now();
      if (player._lastChat && now - player._lastChat < 2000) return;
      player._lastChat = now;

      io.to(roomId).emit('game:chat', {
        sender: player.color,
        username: player.username,
        text,
        timestamp: now,
      });
    });

    /**
     * Game over — winner declared
     */
    socket.on('game:winner', async ({ roomId, winnerColor }) => {
      const game = matchmakingService.activeGames.get(roomId);
      if (!game) return;

      // Prevent duplicate end-game processing
      if (game._completed) return;
      game._completed = true;

      // Clear timers
      if (game._turnTimer) clearTimeout(game._turnTimer);
      if (matchmakingService.ghostAI) matchmakingService.ghostAI.cancelAllTimers(roomId);

      const winner = game.players.find(p => p.color === winnerColor);
      if (!winner) return;

      // Update game session
      await GameSession.findByIdAndUpdate(game.gameSession._id, {
        status: 'COMPLETED',
        winner: winner.userId,
        winnerColor,
        endedAt: new Date(),
        players: game.players.map((p, i) => ({
          userId: p.userId,
          color: p.color,
          username: p.username,
          isGhost: p.isGhost,
          finalPosition: p.color === winnerColor ? 1 : i + 2,
          earnings: p.color === winnerColor ? game.poolConfig.prize : 0,
        })),
      });

      // Credit winner (only if real player)
      if (!winner.isGhost) {
        const result = await WalletService.creditWinnings(
          winner.userId,
          game.poolConfig.currency,
          game.poolConfig.prize,
          game.gameSession._id
        );

        if (result.success && winner.socket) {
          winner.socket.emit('wallet:updated', { wallet: result.wallet.toJSON() });
        }
      }

      // Release locks for losers
      for (const player of game.players) {
        if (player.color !== winnerColor && !player.isGhost) {
          await WalletService.releaseLock(player.userId, game.poolConfig.currency, game.poolConfig.price);
        }
      }

      // Update player stats with correct streak + winRate logic
      for (const player of game.players) {
        if (!player.isGhost) {
          const isWinner = player.color === winnerColor;
          const currentUser = await User.findById(player.userId);
          if (!currentUser) continue;

          const newStreak = isWinner ? (currentUser.stats.currentStreak || 0) + 1 : 0;
          const currentBest = currentUser.stats.bestStreak || 0;
          const gamesPlayed = (currentUser.stats.gamesPlayed || 0) + 1;
          const gamesWon = (currentUser.stats.gamesWon || 0) + (isWinner ? 1 : 0);
          const winRate = gamesPlayed > 0 ? Math.round((gamesWon / gamesPlayed) * 100) : 0;

          await User.findByIdAndUpdate(player.userId, {
            $inc: {
              'stats.gamesPlayed': 1,
              'stats.gamesWon': isWinner ? 1 : 0,
              'stats.totalEarnings': isWinner ? game.poolConfig.prize : 0,
            },
            $set: {
              'stats.currentStreak': newStreak,
              'stats.bestStreak': Math.max(newStreak, currentBest),
              'stats.winRate': winRate,
            },
          });
        }
      }

      // Broadcast result
      io.to(roomId).emit('game:result', {
        winnerColor,
        winnerName: winner.username,
        prize: game.poolConfig.prize,
      });

      // Cleanup
      matchmakingService.activeGames.delete(roomId);
      console.log(`[Game] Completed: ${roomId} — Winner: ${winner.username}`);
    });

    // ─── Reconnect to active game ───

    socket.on('game:reconnect', ({ roomId }) => {
      const game = matchmakingService.activeGames.get(roomId);
      if (!game) {
        socket.emit('game:error', { error: 'Game not found.' });
        return;
      }

      const player = game.players.find(
        p => p.userId.toString() === socket.userId
      );
      if (!player) {
        socket.emit('game:error', { error: 'Not in this game.' });
        return;
      }

      // Cancel forfeit timer
      if (player._forfeitTimer) {
        clearTimeout(player._forfeitTimer);
        player._forfeitTimer = null;
      }

      // Re-assign socket
      player.socket = socket;
      player.socketId = socket.id;
      player._disconnectedAt = null;
      socket.join(roomId);

      // Send current game state
      socket.emit('game:state_sync', {
        roomId,
        currentPlayerIndex: game.currentPlayerIndex,
        players: game.players.map(p => ({
          userId: p.userId,
          username: p.username,
          avatar: p.avatar,
          level: p.level,
          color: p.color,
          equippedSkins: p.equippedSkins,
          isDisconnected: !!p._disconnectedAt,
        })),
        phase: game.phase,
        lastDiceValue: game.lastDiceValue,
      });

      io.to(roomId).emit('game:player_reconnected', {
        color: player.color,
        username: player.username,
      });

      console.log(`[Game] ${player.username} reconnected to ${roomId}`);
    });

    // ─── Disconnect Handler ───

    socket.on('disconnect', async () => {
      console.log(`[Socket] Disconnected: ${socket.user.username}`);

      User.findByIdAndUpdate(socket.userId, {
        isOnline: false,
        lastSeen: new Date(),
      }).exec();

      // Handle matchmaking disconnect
      await matchmakingService.handleDisconnect(socket.id);

      // Handle active game disconnect (forfeit after 30s timeout)
      for (const [roomId, game] of matchmakingService.activeGames) {
        const playerIndex = game.players.findIndex(
          p => p.socketId === socket.id
        );
        if (playerIndex !== -1) {
          const player = game.players[playerIndex];
          player._disconnectedAt = Date.now();
          player.socket = null;

          io.to(roomId).emit('game:player_disconnected', {
            color: player.color,
            username: player.username,
            reconnectTimeout: 30,
          });

          // Set forfeit timer (30 seconds to reconnect)
          player._forfeitTimer = setTimeout(async () => {
            await _handleForfeit(io, roomId, game, playerIndex, matchmakingService);
          }, 30000);

          break;
        }
      }
    });
  });

  return io;
}

/**
 * Reset the per-turn timer. Auto-skip after 30 seconds of inactivity.
 */
function _resetTurnTimer(io, game, roomId, matchmakingService) {
  if (game._turnTimer) clearTimeout(game._turnTimer);

  game._turnTimer = setTimeout(() => {
    if (game._completed) return;

    const currentPlayer = game.players[game.currentPlayerIndex];
    console.log(`[Game] Turn timeout for ${currentPlayer?.username} in ${roomId}`);

    // Skip to next player
    game.currentPlayerIndex = (game.currentPlayerIndex + 1) % game.players.length;
    _skipInactivePlayers(game);
    game.phase = 'IDLE';
    game.lastDiceValue = null;

    io.to(roomId).emit('game:turn_skipped', {
      skippedColor: currentPlayer?.color,
      nextColor: game.players[game.currentPlayerIndex]?.color,
      nextPlayerIndex: game.currentPlayerIndex,
    });

    // If next player is ghost, schedule their turn
    if (matchmakingService.ghostAI) {
      const nextPlayer = game.players[game.currentPlayerIndex];
      if (nextPlayer && nextPlayer.isGhost) {
        matchmakingService.ghostAI.scheduleGhostTurn(roomId, game, game.currentPlayerIndex);
      }
    }

    _resetTurnTimer(io, game, roomId, matchmakingService);
  }, 30000);
}

/**
 * Skip over disconnected/forfeited players in the turn order.
 */
function _skipInactivePlayers(game) {
  let safety = 0;
  while (
    game.players[game.currentPlayerIndex]?._disconnectedAt &&
    safety < game.players.length
  ) {
    game.currentPlayerIndex = (game.currentPlayerIndex + 1) % game.players.length;
    safety++;
  }
}

/**
 * Handle player forfeit due to disconnect timeout.
 */
async function _handleForfeit(io, roomId, game, forfeitedIndex, matchmakingService) {
  if (game._completed) return;

  const forfeited = game.players[forfeitedIndex];
  console.log(`[Game] ${forfeited.username} forfeited (disconnect timeout) in ${roomId}`);

  // Count remaining active real players
  const activeRealPlayers = game.players.filter(
    (p, i) => i !== forfeitedIndex && !p.isGhost && !p._disconnectedAt
  );

  if (activeRealPlayers.length <= 1) {
    // Game ends — find winner (first remaining real player, or any remaining)
    const winner = activeRealPlayers[0] ||
      game.players.find((p, i) => i !== forfeitedIndex && !p._disconnectedAt);

    if (winner && !game._completed) {
      game._completed = true;
      if (game._turnTimer) clearTimeout(game._turnTimer);
      if (matchmakingService.ghostAI) matchmakingService.ghostAI.cancelAllTimers(roomId);

      await GameSession.findByIdAndUpdate(game.gameSession._id, {
        status: 'COMPLETED',
        winner: winner.userId,
        winnerColor: winner.color,
        endedAt: new Date(),
      });

      if (!winner.isGhost) {
        const result = await WalletService.creditWinnings(
          winner.userId, game.poolConfig.currency, game.poolConfig.prize, game.gameSession._id
        );
        if (result.success && winner.socket) {
          winner.socket.emit('wallet:updated', { wallet: result.wallet.toJSON() });
        }
      }

      for (const player of game.players) {
        if (player.color !== winner.color && !player.isGhost) {
          await WalletService.releaseLock(player.userId, game.poolConfig.currency, game.poolConfig.price);
        }
      }

      io.to(roomId).emit('game:result', {
        winnerColor: winner.color,
        winnerName: winner.username,
        prize: game.poolConfig.prize,
        reason: 'forfeit',
      });

      matchmakingService.activeGames.delete(roomId);
    }
  } else {
    // Game continues — skip forfeited player's turns
    io.to(roomId).emit('game:player_forfeited', {
      color: forfeited.color,
      username: forfeited.username,
    });

    if (game.currentPlayerIndex === forfeitedIndex) {
      game.currentPlayerIndex = (game.currentPlayerIndex + 1) % game.players.length;
      _skipInactivePlayers(game);
      game.phase = 'IDLE';
    }
  }
}

module.exports = { initializeSocket };
