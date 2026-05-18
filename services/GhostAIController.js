/**
 * GhostAIController — Makes ghost players actually play the game
 * with realistic human-like timings, emoji reactions, and occasional mistakes.
 */
class GhostAIController {
  constructor(io, ghostService) {
    this.io = io;
    this.ghostService = ghostService;
    this.activeTimers = new Map();
  }

  /**
   * Schedule a ghost player's turn (roll + select).
   */
  scheduleGhostTurn(roomId, game, playerIndex) {
    const ghost = game.players[playerIndex];
    if (!ghost || !ghost.isGhost || game._completed) return;

    const timings = this.ghostService.getTimings();
    const rollDelay = timings.rollDelay + timings.lagSpike;

    const rollTimer = setTimeout(() => {
      if (game._completed || game.currentPlayerIndex !== playerIndex) return;

      // Generate dice value server-side
      const diceValue = Math.floor(Math.random() * 6) + 1;
      game.lastDiceValue = diceValue;
      game.phase = 'SELECTING';

      this.io.to(roomId).emit('game:rolled', {
        color: ghost.color,
        value: diceValue,
        timestamp: Date.now(),
      });

      // Send emoji on six
      if (diceValue === 6 && timings.shouldEmoji('ROLLED_SIX')) {
        this._sendDelayedEmoji(roomId, ghost, 'ROLLED_SIX');
      }

      // Schedule token selection after thinking delay
      const selectTimer = setTimeout(() => {
        if (game._completed || game.currentPlayerIndex !== playerIndex) return;

        const tokenIndex = timings.shouldMakeMistake()
          ? Math.floor(Math.random() * 4)
          : this._pickBestToken(diceValue);

        // Advance turn (extra turn on 6)
        if (diceValue !== 6) {
          game.currentPlayerIndex = (game.currentPlayerIndex + 1) % game.players.length;
        }
        game.phase = 'IDLE';
        game.lastDiceValue = null;

        this.io.to(roomId).emit('game:moved', {
          color: ghost.color,
          tokenIndex,
          direction: 1,
          timestamp: Date.now(),
        });

        // Random emoji
        if (timings.shouldEmoji('RANDOM')) {
          this._sendDelayedEmoji(roomId, ghost, 'RANDOM');
        }

        // Chain: if next player is also ghost, schedule their turn
        const nextPlayer = game.players[game.currentPlayerIndex];
        if (nextPlayer && nextPlayer.isGhost && !game._completed) {
          this.scheduleGhostTurn(roomId, game, game.currentPlayerIndex);
        }
      }, timings.selectDelay);

      this.activeTimers.set(`${roomId}:select:${playerIndex}`, selectTimer);
    }, rollDelay);

    this.activeTimers.set(`${roomId}:roll:${playerIndex}`, rollTimer);
  }

  _pickBestToken(diceValue) {
    // Prefer token 0 for a 6 (come out of home), else random active token
    if (diceValue === 6) return 0;
    return Math.floor(Math.random() * 4);
  }

  _sendDelayedEmoji(roomId, ghost, event) {
    const timings = this.ghostService.getTimings();
    setTimeout(() => {
      this.io.to(roomId).emit('game:chat', {
        sender: ghost.color,
        username: ghost.username,
        text: timings.getEmoji(event),
        timestamp: Date.now(),
      });
    }, 500 + Math.random() * 1500);
  }

  /**
   * Cancel all timers for a game room (on game end or cleanup).
   */
  cancelAllTimers(roomId) {
    for (const [key, timer] of this.activeTimers) {
      if (key.startsWith(roomId)) {
        clearTimeout(timer);
        this.activeTimers.delete(key);
      }
    }
  }
}

module.exports = GhostAIController;
