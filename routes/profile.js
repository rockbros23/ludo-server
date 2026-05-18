const express = require('express');
const User = require('../models/User');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * GET /api/profile/me — Get own profile
 */
router.get('/me', authMiddleware, async (req, res) => {
  try {
    res.json({ user: req.user.toOwnerJSON() });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch profile.' });
  }
});

/**
 * PUT /api/profile/me — Update own profile
 */
router.put('/me', authMiddleware, async (req, res) => {
  try {
    const { username, avatar, equippedSkins } = req.body;
    const user = await User.findById(req.userId);

    if (username && username !== user.username) {
      if (username.length < 3 || username.length > 15) {
        return res.status(400).json({ error: 'Username must be 3-15 characters.' });
      }
      if (!/^[a-zA-Z0-9_]+$/.test(username)) {
        return res.status(400).json({ error: 'Invalid username format.' });
      }
      const existing = await User.findOne({ username: { $regex: new RegExp(`^${escapeRegex(username)}$`, 'i') } });
      if (existing && existing._id.toString() !== user._id.toString()) {
        return res.status(409).json({ error: 'Username already taken.' });
      }
      user.username = username;
    }

    if (avatar) {
      if (avatar.seed) user.avatar.seed = avatar.seed;
      if (avatar.frame) user.avatar.frame = avatar.frame;
    }

    if (equippedSkins) {
      if (equippedSkins.token) user.equippedSkins.token = equippedSkins.token;
      if (equippedSkins.dice) user.equippedSkins.dice = equippedSkins.dice;
      if (equippedSkins.cover) user.equippedSkins.cover = equippedSkins.cover;
    }

    await user.save();
    res.json({ user: user.toOwnerJSON() });

  } catch (error) {
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

/**
 * GET /api/profile/:id — View another player's public profile
 */
router.get('/:id', authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select('-passwordHash');
    if (!user) {
      return res.status(404).json({ error: 'Player not found.' });
    }
    res.json({ user: user.toPublicJSON() });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch profile.' });
  }
});

/**
 * GET /api/leaderboard — Top 50 players by earnings
 */
router.get('/top/leaderboard', authMiddleware, async (req, res) => {
  try {
    const leaders = await User.find({ isBanned: false })
      .sort({ 'stats.totalEarnings': -1 })
      .limit(50)
      .select('username avatar level stats.gamesWon stats.totalEarnings stats.winRate');

    res.json({
      leaderboard: leaders.map((u, i) => ({
        rank: i + 1,
        ...u.toPublicJSON(),
      })),
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch leaderboard.' });
  }
});

module.exports = router;
