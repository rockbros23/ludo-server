const { v4: uuidv4 } = require('uuid');
const WalletService = require('./WalletService');
const GameSession = require('../models/GameSession');
const GhostAIController = require('./GhostAIController');
const { ALL_POOLS } = require('../routes/pools');
const { POOL_COUNTDOWN_SECONDS, POOL_MAX_WAIT_SECONDS, GHOST_INJECTION_DELAY, GHOST_JOIN_INTERVAL, PLAYER_COLORS } = require('../config/constants');

/**
 * MatchmakingService — Manages pool queues, countdowns, ghost injection, and game creation.
 */
class MatchmakingService {
  constructor(io, ghostService) {
    this.io = io;
    this.ghostService = ghostService;

    // Active queues: poolId -> { players: [], countdown, timer, ghostTimer, createdAt }
    this.queues = new Map();

    // Active games: roomId -> GameRoom
    this.activeGames = new Map();

    // Ghost AI controller
    this.ghostAI = new GhostAIController(io, ghostService);
  }

  /**
   * Get live info for a pool (used by REST API and Socket).
   */
  getPoolInfo(poolId) {
    const queue = this.queues.get(poolId);
    return {
      playersInQueue: queue ? queue.players.length : 0,
      activeGames: this._countActiveGamesForPool(poolId),
      queuedPlayers: queue ? queue.players.map(p => ({
        username: p.username,
        avatar: p.avatar,
        level: p.level,
      })) : [],
      countdownSeconds: queue ? queue.countdown : null,
    };
  }

  /**
   * Player joins a pool queue.
   */
  async joinPool(poolId, user, socket) {
    const poolConfig = ALL_POOLS.find(p => p.id === poolId);
    if (!poolConfig) {
      socket.emit('pool:error', { error: 'Pool not found.' });
      return;
    }

    // Deduct entry fee
    const deductResult = await WalletService.deductEntryFee(
      user._id, poolConfig.currency, poolConfig.price
    );

    if (!deductResult.success) {
      socket.emit('pool:error', { error: deductResult.error });
      return;
    }

    // Get or create queue
    if (!this.queues.has(poolId)) {
      this.queues.set(poolId, {
        players: [],
        countdown: null,
        timer: null,
        ghostTimer: null,
        createdAt: Date.now(),
        poolConfig,
      });
    }

    const queue = this.queues.get(poolId);

    // Check if already in queue
    if (queue.players.find(p => p.userId.toString() === user._id.toString())) {
      socket.emit('pool:error', { error: 'Already in this pool.' });
      return;
    }

    // Add player
    const playerEntry = {
      userId: user._id,
      username: user.username,
      avatar: user.avatar,
      level: user.level,
      equippedSkins: user.equippedSkins,
      isGhost: false,
      socket,
      socketId: socket.id,
    };

    queue.players.push(playerEntry);
    socket.join(`pool:${poolId}`);

    console.log(`[Match] ${user.username} joined pool ${poolId} (${queue.players.length}/${poolConfig.players})`);

    // Broadcast to pool room
    this.io.to(`pool:${poolId}`).emit('pool:player_joined', {
      poolId,
      player: { username: user.username, avatar: user.avatar, level: user.level },
      currentCount: queue.players.length,
      maxPlayers: poolConfig.players,
    });

    // Send updated wallet
    socket.emit('wallet:updated', { wallet: deductResult.wallet.toJSON() });

    // Check if pool is full
    if (queue.players.length >= poolConfig.players) {
      this._startGame(poolId);
      return;
    }

    // Start ghost injection timer (if first real player)
    const realCount = queue.players.filter(p => !p.isGhost).length;
    if (realCount === 1 && !queue.ghostTimer) {
      this._scheduleGhostInjection(poolId);
    }

    // Start countdown if we have at least 1 real player
    if (!queue.timer) {
      this._startCountdown(poolId);
    }
  }

  /**
   * Player leaves a pool queue before game starts.
   */
  async leavePool(poolId, userId) {
    const queue = this.queues.get(poolId);
    if (!queue) return;

    const playerIdx = queue.players.findIndex(p => p.userId.toString() === userId.toString());
    if (playerIdx === -1) return;

    const player = queue.players[playerIdx];

    // Refund entry fee
    if (!player.isGhost) {
      await WalletService.refundEntryFee(userId, queue.poolConfig.currency, queue.poolConfig.price);
      if (player.socket) {
        const Wallet = require('../models/Wallet');
        const wallet = await Wallet.findOne({ userId });
        player.socket.emit('wallet:updated', { wallet: wallet.toJSON() });
      }
    }

    queue.players.splice(playerIdx, 1);
    if (player.socket) player.socket.leave(`pool:${poolId}`);

    this.io.to(`pool:${poolId}`).emit('pool:player_left', { poolId, username: player.username });

    console.log(`[Match] ${player.username} left pool ${poolId}`);

    // Clean up empty queue
    if (queue.players.length === 0) {
      this._cleanupQueue(poolId);
    }
  }

  /**
   * Schedule ghost injection after delay.
   */
  _scheduleGhostInjection(poolId) {
    const queue = this.queues.get(poolId);
    if (!queue) return;

    queue.ghostTimer = setTimeout(() => {
      this._injectGhosts(poolId);
    }, GHOST_INJECTION_DELAY);
  }

  /**
   * Inject ghost players one by one with realistic delays.
   */
  async _injectGhosts(poolId) {
    const queue = this.queues.get(poolId);
    if (!queue) return;

    const needed = queue.poolConfig.players - queue.players.length;
    if (needed <= 0) return;

    for (let i = 0; i < needed; i++) {
      // Wait between ghost joins (2-5 seconds)
      await new Promise(r => setTimeout(r, GHOST_JOIN_INTERVAL + Math.random() * 2000));

      const currentQueue = this.queues.get(poolId);
      if (!currentQueue || currentQueue.players.length >= currentQueue.poolConfig.players) break;

      const ghost = this.ghostService.getRandomGhost();
      if (!ghost) continue;

      const ghostEntry = {
        userId: ghost._id,
        username: ghost.username,
        avatar: ghost.avatar,
        level: ghost.level,
        equippedSkins: ghost.equippedSkins,
        isGhost: true,
        socket: null,
        socketId: null,
        personality: ghost.personality || 'BALANCED',
      };

      currentQueue.players.push(ghostEntry);

      console.log(`[Ghost] ${ghost.username} joined pool ${poolId} (${currentQueue.players.length}/${currentQueue.poolConfig.players})`);

      // Broadcast (looks exactly like a real player joining)
      this.io.to(`pool:${poolId}`).emit('pool:player_joined', {
        poolId,
        player: { username: ghost.username, avatar: ghost.avatar, level: ghost.level },
        currentCount: currentQueue.players.length,
        maxPlayers: currentQueue.poolConfig.players,
      });

      // Check if full
      if (currentQueue.players.length >= currentQueue.poolConfig.players) {
        this._startGame(poolId);
        return;
      }
    }
  }

  /**
   * Start countdown timer for the pool.
   */
  _startCountdown(poolId) {
    const queue = this.queues.get(poolId);
    if (!queue) return;

    queue.countdown = POOL_COUNTDOWN_SECONDS;

    queue.timer = setInterval(() => {
      const q = this.queues.get(poolId);
      if (!q) return;

      q.countdown--;

      this.io.to(`pool:${poolId}`).emit('pool:countdown', {
        poolId,
        secondsLeft: q.countdown,
        currentCount: q.players.length,
        maxPlayers: q.poolConfig.players,
      });

      if (q.countdown <= 0) {
        clearInterval(q.timer);

        if (q.players.filter(p => !p.isGhost).length === 0) {
          // No real players left, cancel
          this._cancelPool(poolId);
        } else if (q.players.length < q.poolConfig.players) {
          // Fill remaining with ghosts immediately
          this._injectGhosts(poolId);
        } else {
          this._startGame(poolId);
        }
      }
    }, 1000);
  }

  /**
   * Start the actual game.
   */
  async _startGame(poolId) {
    const queue = this.queues.get(poolId);
    if (!queue) return;

    // Shuffle seat colors to eliminate position bias and enable multi-color testing
    const shuffledColors = [...PLAYER_COLORS].sort(() => Math.random() - 0.5);
    const players = queue.players.map((p, i) => ({
      ...p,
      color: shuffledColors[i],
    }));

    // Create game session in DB
    const gameSession = await GameSession.create({
      poolId,
      mode: 'CLASSIC_ROYALE',
      players: players.map(p => ({
        userId: p.userId,
        color: p.color,
        username: p.username,
        isGhost: p.isGhost,
      })),
      status: 'IN_PROGRESS',
      entryFee: queue.poolConfig.price,
      currency: queue.poolConfig.currency,
      prizePool: queue.poolConfig.prize,
      startedAt: new Date(),
    });

    const roomId = `game:${gameSession._id}`;

    // Move real players to game room
    players.forEach(p => {
      if (p.socket) {
        p.socket.leave(`pool:${poolId}`);
        p.socket.join(roomId);
      }
    });

    // Notify all players
    this.io.to(roomId).emit('pool:starting', {
      poolId,
      roomId,
      gameId: gameSession._id,
      players: players.map(p => ({
        userId: p.userId,
        username: p.username,
        avatar: p.avatar,
        level: p.level,
        color: p.color,
        equippedSkins: p.equippedSkins,
      })),
      poolConfig: queue.poolConfig,
    });

    // Store active game reference with server-side game state
    const gameRoom = {
      gameSession,
      players,
      poolConfig: queue.poolConfig,
      currentPlayerIndex: 0,
      phase: 'IDLE',
      lastDiceValue: null,
      _completed: false,
      _turnTimer: null,
    };
    this.activeGames.set(roomId, gameRoom);

    console.log(`[Match] Game started: ${roomId} with ${players.length} players`);

    // If first player is a ghost, schedule their turn
    const firstPlayer = players[0];
    if (firstPlayer && firstPlayer.isGhost) {
      setTimeout(() => {
        this.ghostAI.scheduleGhostTurn(roomId, gameRoom, 0);
      }, 3000); // 3s delay for match-found screen transition
    }

    // Cleanup queue
    this._cleanupQueue(poolId);
  }

  /**
   * Cancel pool and refund all real players.
   */
  async _cancelPool(poolId) {
    const queue = this.queues.get(poolId);
    if (!queue) return;

    for (const player of queue.players) {
      if (!player.isGhost) {
        await WalletService.refundEntryFee(player.userId, queue.poolConfig.currency, queue.poolConfig.price);
      }
    }

    this.io.to(`pool:${poolId}`).emit('pool:cancelled', { poolId, reason: 'Not enough players.' });

    this._cleanupQueue(poolId);
    console.log(`[Match] Pool ${poolId} cancelled.`);
  }

  _cleanupQueue(poolId) {
    const queue = this.queues.get(poolId);
    if (!queue) return;

    if (queue.timer) clearInterval(queue.timer);
    if (queue.ghostTimer) clearTimeout(queue.ghostTimer);

    this.queues.delete(poolId);
  }

  _countActiveGamesForPool(poolId) {
    let count = 0;
    for (const [, game] of this.activeGames) {
      if (game.poolConfig.id === poolId) count++;
    }
    return count;
  }

  /**
   * Handle player disconnect during matchmaking.
   */
  async handleDisconnect(socketId) {
    for (const [poolId, queue] of this.queues) {
      const player = queue.players.find(p => p.socketId === socketId);
      if (player) {
        await this.leavePool(poolId, player.userId);
        return;
      }
    }
  }
}

module.exports = MatchmakingService;
