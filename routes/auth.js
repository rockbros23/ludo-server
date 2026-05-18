const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const validator = require('validator');
const User = require('../models/User');
const Wallet = require('../models/Wallet');
const Transaction = require('../models/Transaction');
const { SIGNUP_BONUS_COINS, JWT_EXPIRY, TX_TYPES } = require('../config/constants');
const { authLimiter } = require('../middleware/rateLimit');

const router = express.Router();

// Helper to escape regex special characters in user input
function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * POST /api/auth/signup
 * Create new account + wallet with signup bonus
 */
router.post('/signup', authLimiter, async (req, res) => {
  try {
    const { username, email, password } = req.body;

    // Validation
    if (!username || !email || !password) {
      return res.status(400).json({ error: 'All fields are required.' });
    }

    if (username.length < 3 || username.length > 15) {
      return res.status(400).json({ error: 'Username must be 3-15 characters.' });
    }

    if (!/^[a-zA-Z0-9_]+$/.test(username)) {
      return res.status(400).json({ error: 'Username can only contain letters, numbers, and underscores.' });
    }

    if (!validator.isEmail(email)) {
      return res.status(400).json({ error: 'Invalid email address.' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    // Check uniqueness
    const existingEmail = await User.findOne({ email: email.toLowerCase() });
    if (existingEmail) {
      return res.status(409).json({ error: 'Email already registered.' });
    }

    const existingUsername = await User.findOne({ username: { $regex: new RegExp(`^${escapeRegex(username)}$`, 'i') } });
    if (existingUsername) {
      return res.status(409).json({ error: 'Username already taken.' });
    }

    // Hash password
    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(password, salt);

    // Create user
    const user = new User({
      username,
      email: email.toLowerCase(),
      passwordHash,
      avatar: { seed: username, frame: 'none' },
    });
    await user.save();

    // Create wallet with signup bonus
    const wallet = new Wallet({
      userId: user._id,
      coins: SIGNUP_BONUS_COINS,
    });
    await wallet.save();

    // Log signup bonus transaction
    await Transaction.create({
      userId: user._id,
      type: TX_TYPES.BONUS,
      currency: 'coins',
      amount: SIGNUP_BONUS_COINS,
      balanceBefore: 0,
      balanceAfter: SIGNUP_BONUS_COINS,
      metadata: { note: 'Welcome bonus' },
    });

    // Generate JWT
    const token = jwt.sign(
      { userId: user._id, username: user.username },
      process.env.JWT_SECRET,
      { expiresIn: JWT_EXPIRY }
    );

    console.log(`[Auth] New user signed up: ${username} (${email})`);

    res.status(201).json({
      token,
      user: user.toOwnerJSON(),
      wallet: wallet.toJSON(),
    });

  } catch (error) {
    console.error('[Auth] Signup error:', error.message);
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

/**
 * POST /api/auth/login
 * Email + password login
 */
router.post('/login', authLimiter, async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    // Find user
    const user = await User.findOne({ email: email.toLowerCase(), isGhost: false });
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (user.isBanned) {
      return res.status(403).json({ error: 'Account suspended. Contact support.' });
    }

    // Verify password
    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    // Update online status
    user.isOnline = true;
    user.lastSeen = new Date();
    await user.save();

    // Get wallet
    let wallet = await Wallet.findOne({ userId: user._id });
    if (!wallet) {
      wallet = await Wallet.create({ userId: user._id, coins: SIGNUP_BONUS_COINS });
    }

    // Check daily login bonus (atomic to prevent race condition)
    const now = new Date();
    const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    let dailyBonusClaimed = false;

    const bonusResult = await User.findOneAndUpdate(
      {
        _id: user._id,
        $or: [
          { lastDailyBonus: null },
          { lastDailyBonus: { $lt: twentyFourHoursAgo } },
        ],
      },
      { $set: { lastDailyBonus: now } },
      { new: true }
    );

    if (bonusResult) {
      const bonusAmount = 500;
      const balanceBefore = wallet.coins;
      wallet.coins += bonusAmount;
      await wallet.save();

      await Transaction.create({
        userId: user._id,
        type: TX_TYPES.DAILY_LOGIN,
        currency: 'coins',
        amount: bonusAmount,
        balanceBefore,
        balanceAfter: wallet.coins,
        metadata: { note: 'Daily login bonus' },
      });

      dailyBonusClaimed = true;
    }

    // Generate JWT
    const token = jwt.sign(
      { userId: user._id, username: user.username },
      process.env.JWT_SECRET,
      { expiresIn: JWT_EXPIRY }
    );

    console.log(`[Auth] User logged in: ${user.username}`);

    res.json({
      token,
      user: user.toOwnerJSON(),
      wallet: wallet.toJSON(),
      dailyBonusClaimed,
    });

  } catch (error) {
    console.error('[Auth] Login error:', error.message);
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

/**
 * POST /api/auth/verify-token
 * Verify existing JWT and return user data (for auto-login)
 */
router.post('/verify-token', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ valid: false });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const user = await User.findById(decoded.userId).select('-passwordHash');
    if (!user || user.isBanned || user.isGhost) {
      return res.status(401).json({ valid: false });
    }

    const wallet = await Wallet.findOne({ userId: user._id });

    user.isOnline = true;
    user.lastSeen = new Date();
    await user.save();

    res.json({
      valid: true,
      user: user.toOwnerJSON(),
      wallet: wallet ? wallet.toJSON() : null,
    });

  } catch (error) {
    res.status(401).json({ valid: false });
  }
});

module.exports = router;
