const User = require('../models/User');
const { generateGhostProfile } = require('../utils/ghostNames');
const { GHOST_WIN_RATE } = require('../config/constants');

/**
 * GhostPlayerService — Creates and manages AI ghost players
 * that are indistinguishable from real humans.
 */
class GhostPlayerService {
  constructor() {
    this.cachedGhosts = [];   // Pre-loaded ghost users from DB
    this.usedGhostIds = new Set(); // Track recently used ghosts to avoid repeats
  }

  /**
   * Pre-load ghost profiles from DB or create them if none exist.
   */
  async initialize() {
    let ghosts = await User.find({ isGhost: true }).limit(100);

    if (ghosts.length < 50) {
      console.log('[Ghost] Seeding ghost profiles...');
      const profiles = [];
      for (let i = 0; i < 100; i++) {
        profiles.push(generateGhostProfile());
      }
      
      // Bulk insert, skip duplicates
      try {
        const result = await User.insertMany(profiles, { ordered: false });
        console.log(`[Ghost] Seeded ${result.length} ghost profiles.`);
      } catch (e) {
        // Some duplicates are fine
        console.log('[Ghost] Seeding complete (some duplicates skipped).');
      }

      ghosts = await User.find({ isGhost: true }).limit(100);
    }

    this.cachedGhosts = ghosts;
    console.log(`[Ghost] ${this.cachedGhosts.length} ghost profiles loaded.`);
  }

  /**
   * Get a random ghost player that hasn't been used recently.
   * Returns a ghost User document with realistic public profile.
   */
  getRandomGhost() {
    // Filter out recently used
    const available = this.cachedGhosts.filter(g => !this.usedGhostIds.has(g._id.toString()));

    if (available.length === 0) {
      // Reset used list if all have been used
      this.usedGhostIds.clear();
      return this.cachedGhosts[Math.floor(Math.random() * this.cachedGhosts.length)];
    }

    const ghost = available[Math.floor(Math.random() * available.length)];
    this.usedGhostIds.add(ghost._id.toString());

    // Clear old entries to prevent memory buildup
    if (this.usedGhostIds.size > 50) {
      const arr = [...this.usedGhostIds];
      this.usedGhostIds = new Set(arr.slice(-25));
    }

    return ghost;
  }

  /**
   * Get a ghost player's public profile (same format as real player).
   * This is what gets sent to the client — NO isGhost flag.
   */
  getGhostPublicProfile(ghost) {
    return {
      _id: ghost._id,
      username: ghost.username,
      avatar: ghost.avatar,
      level: ghost.level,
      stats: {
        gamesPlayed: ghost.stats.gamesPlayed,
        gamesWon: ghost.stats.gamesWon,
        winRate: ghost.stats.winRate,
      },
      equippedSkins: ghost.equippedSkins,
      isOnline: true,
    };
  }

  /**
   * Simulate realistic ghost behavior timings.
   */
  getTimings() {
    return {
      // Time to "think" before rolling (2-6 seconds)
      rollDelay: 2000 + Math.random() * 4000,
      // Time to "think" before selecting token (1-4 seconds)
      selectDelay: 1000 + Math.random() * 3000,
      // Occasional "lag spike" (5% chance)
      lagSpike: Math.random() < 0.05 ? 2000 + Math.random() * 3000 : 0,
      // Should send emoji after this event?
      shouldEmoji: (event) => {
        const rates = {
          'CAPTURED': 0.6,
          'GOT_CAPTURED': 0.5,
          'ROLLED_SIX': 0.15,
          'TOKEN_HOME': 0.7,
          'WON': 0.9,
          'LOST': 0.3,
          'RANDOM': 0.03,
        };
        return Math.random() < (rates[event] || 0.05);
      },
      // Pick an emoji for the event
      getEmoji: (event) => {
        const emojis = {
          'CAPTURED': ['🤣', '😎', '💪', '🔥', '👑'],
          'GOT_CAPTURED': ['😭', '😡', '🤬', '💔', '😤'],
          'ROLLED_SIX': ['🔥', '🎲', '💫', '⚡'],
          'TOKEN_HOME': ['😎', '🏠', '✅', '🎯'],
          'WON': ['🏆', '👑', '🎉', '💰', '🔥'],
          'LOST': ['😭', 'GG', '👍', '🤝'],
          'RANDOM': ['👍', '🤝', '🎲', '😊', '💪'],
        };
        const list = emojis[event] || emojis['RANDOM'];
        return list[Math.floor(Math.random() * list.length)];
      },
      // Should make a suboptimal move? (8% chance)
      shouldMakeMistake: () => Math.random() < 0.08,
    };
  }

  /**
   * Determine if ghost should win this game (controlled win rate).
   */
  shouldGhostWin() {
    return Math.random() < GHOST_WIN_RATE;
  }
}

module.exports = GhostPlayerService;
