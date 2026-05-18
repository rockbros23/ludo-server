const express = require('express');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

// Pool configurations (mirrored from client — single source of truth)
const POOLS = {
  TWO_PLAYER: [
    { id: '2p_classic', label: 'Classic Royale', price: 100, currency: 'coins', players: 2, prize: 200, color: '#fbc02d', mode: 'CLASSIC' },
    { id: '2p_blitz', label: 'Blitz Rush', price: 100, currency: 'coins', players: 2, prize: 200, color: '#ff1744', mode: 'BLITZ_RUSH' },
    { id: '2p_epic', label: 'Epic Royale', price: 500, currency: 'coins', players: 2, prize: 1000, color: '#00e5ff', mode: 'EPIC_ROYALE' },
    { id: '2p_heist', label: 'Ludo Heist', price: 300, currency: 'coins', players: 2, prize: 600, color: '#00e676', mode: 'LUDO_HEIST' },
    { id: '2p_infinity', label: 'Infinity Royale', price: 10000, currency: 'coins', players: 2, prize: 20000, color: '#b964ff', mode: 'CLASSIC' },
  ],
  THREE_PLAYER: [
    { id: '3p_classic', label: 'Classic Royale', price: 100, currency: 'coins', players: 3, prize: 300, color: '#fbc02d', mode: 'CLASSIC' },
    { id: '3p_blitz', label: 'Blitz Rush', price: 100, currency: 'coins', players: 3, prize: 300, color: '#ff1744', mode: 'BLITZ_RUSH' },
    { id: '3p_epic', label: 'Epic Royale', price: 500, currency: 'coins', players: 3, prize: 1500, color: '#00e5ff', mode: 'EPIC_ROYALE' },
    { id: '3p_heist', label: 'Ludo Heist', price: 300, currency: 'coins', players: 3, prize: 900, color: '#00e676', mode: 'LUDO_HEIST' },
    { id: '3p_infinity', label: 'Infinity Royale', price: 10000, currency: 'coins', players: 3, prize: 30000, color: '#b964ff', mode: 'CLASSIC' },
  ],
  FOUR_PLAYER: [
    { id: '4p_classic', label: 'Classic Royale', price: 100, currency: 'coins', players: 4, prize: 400, color: '#fbc02d', mode: 'CLASSIC' },
    { id: '4p_blitz', label: 'Blitz Rush', price: 100, currency: 'coins', players: 4, prize: 400, color: '#ff1744', mode: 'BLITZ_RUSH' },
    { id: '4p_knockout', label: 'Knockout Arena', price: 200, currency: 'coins', players: 4, prize: 800, color: '#ff6d00', mode: 'KNOCKOUT_ARENA' },
    { id: '4p_epic', label: 'Epic Royale', price: 500, currency: 'coins', players: 4, prize: 2000, color: '#00e5ff', mode: 'EPIC_ROYALE' },
    { id: '4p_infinity', label: 'Infinity Royale', price: 10000, currency: 'coins', players: 4, prize: 40000, color: '#b964ff', mode: 'CLASSIC' },
    { id: '4p_20k', label: 'Grand Master', price: 20000, currency: 'coins', players: 4, prize: 80000, color: '#ffd700', mode: 'CLASSIC' },
    { id: '4p_30k', label: 'High Roller', price: 30000, currency: 'coins', players: 4, prize: 120000, color: '#ff3d00', mode: 'CLASSIC' },
    { id: '4p_50k', label: 'Titan Clash', price: 50000, currency: 'coins', players: 4, prize: 200000, color: '#00e5ff', mode: 'CLASSIC' },
    { id: '4p_100k', label: 'Legends Den', price: 100000, currency: 'coins', players: 4, prize: 400000, color: '#aa00ff', mode: 'CLASSIC' },
  ],
};

// Flatten all pools for lookup
const ALL_POOLS = [
  ...POOLS.TWO_PLAYER,
  ...POOLS.THREE_PLAYER,
  ...POOLS.FOUR_PLAYER,
];

/**
 * GET /api/pools — List all pools with live player counts
 */
router.get('/', authMiddleware, async (req, res) => {
  try {
    const matchmaking = req.app.get('matchmakingService');

    const commissionRate = parseFloat(process.env.COMMISSION_RATE || '0.10');
    const poolsWithLive = ALL_POOLS.map(pool => {
      const liveData = matchmaking ? matchmaking.getPoolInfo(pool.id) : null;
      return {
        ...pool,
        netPrize: Math.floor(pool.prize * (1 - commissionRate)),
        live: {
          playersInQueue: liveData ? liveData.playersInQueue : 0,
          activeGames: liveData ? liveData.activeGames : 0,
          isHot: liveData ? liveData.playersInQueue >= 2 : false,
        },
      };
    });

    res.json({ pools: poolsWithLive });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch pools.' });
  }
});

/**
 * GET /api/pools/:id/info — Detailed pool info
 */
router.get('/:id/info', authMiddleware, async (req, res) => {
  try {
    const pool = ALL_POOLS.find(p => p.id === req.params.id);
    if (!pool) {
      return res.status(404).json({ error: 'Pool not found.' });
    }

    const matchmaking = req.app.get('matchmakingService');
    const liveData = matchmaking ? matchmaking.getPoolInfo(pool.id) : null;

    res.json({
      pool: {
        ...pool,
        live: {
          playersInQueue: liveData ? liveData.playersInQueue : 0,
          activeGames: liveData ? liveData.activeGames : 0,
          queuedPlayers: liveData ? liveData.queuedPlayers : [],
          countdownSeconds: liveData ? liveData.countdownSeconds : null,
        },
      },
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch pool info.' });
  }
});

module.exports = router;
module.exports.ALL_POOLS = ALL_POOLS;
