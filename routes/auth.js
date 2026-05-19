const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const validator = require('validator');
const User = require('../models/User');
const Wallet = require('../models/Wallet');
const Transaction = require('../models/Transaction');
const { SIGNUP_BONUS_COINS, JWT_EXPIRY, TX_TYPES } = require('../config/constants');
const { authLimiter } = require('../middleware/rateLimit');
const { OAuth2Client } = require('google-auth-library');
const crypto = require('crypto');

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
const Otp = require('../models/Otp');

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

/**
 * POST /api/auth/google
 * Verify Google idToken and login/signup user
 */
router.post('/google', authLimiter, async (req, res) => {
  try {
    const { idToken } = req.body;
    if (!idToken) return res.status(400).json({ error: 'Missing ID token.' });

    // Verify token with Google
    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    if (!payload || !payload.email) {
      return res.status(400).json({ error: 'Invalid Google token.' });
    }

    const { email, name, picture } = payload;
    const normalizedEmail = email.toLowerCase();

    // Find existing user
    let user = await User.findOne({ email: normalizedEmail, isGhost: false });
    let wallet;
    let isNewUser = false;

    if (!user) {
      // Create new user via Google
      // Generate random password hash since they use Google
      const randomPassword = crypto.randomBytes(32).toString('hex');
      const salt = await bcrypt.genSalt(12);
      const passwordHash = await bcrypt.hash(randomPassword, salt);
      
      // Ensure unique username
      let baseUsername = name ? name.replace(/[^a-zA-Z0-9_]/g, '').substring(0, 10) : 'Player';
      if (baseUsername.length < 3) baseUsername += '123';
      
      let finalUsername = baseUsername;
      let suffix = 1;
      while (await User.findOne({ username: { $regex: new RegExp(`^${escapeRegex(finalUsername)}$`, 'i') } })) {
        finalUsername = `${baseUsername}${suffix}`;
        suffix++;
      }

      user = new User({
        username: finalUsername,
        email: normalizedEmail,
        passwordHash,
        avatar: { seed: finalUsername, frame: 'none' }, // We could use 'picture' but we use dicebear currently
      });
      await user.save();

      // Give signup bonus
      wallet = new Wallet({ userId: user._id, coins: SIGNUP_BONUS_COINS });
      await wallet.save();

      await Transaction.create({
        userId: user._id,
        type: TX_TYPES.BONUS,
        currency: 'coins',
        amount: SIGNUP_BONUS_COINS,
        balanceBefore: 0,
        balanceAfter: SIGNUP_BONUS_COINS,
        metadata: { note: 'Google Signup bonus' },
      });
      isNewUser = true;
    } else {
      if (user.isBanned) return res.status(403).json({ error: 'Account suspended.' });
      wallet = await Wallet.findOne({ userId: user._id });
      if (!wallet) wallet = await Wallet.create({ userId: user._id, coins: 0 });
    }

    user.isOnline = true;
    user.lastSeen = new Date();
    await user.save();

    // Check daily login bonus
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

    if (bonusResult && !isNewUser) {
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

    console.log(`[Auth] User logged in via Google: ${user.username}`);

    res.json({
      token,
      user: user.toOwnerJSON(),
      wallet: wallet.toJSON(),
      dailyBonusClaimed,
      isNewUser,
    });

  } catch (error) {
    console.error('[Auth] Google login error:', error.message);
    res.status(500).json({ error: 'Google authentication failed.' });
  }
});

/**
 * POST /api/auth/send-otp
 * Send 6-digit OTP verification code for email or phone
 */
router.post('/send-otp', authLimiter, async (req, res) => {
  try {
    const { identifier, type } = req.body; // type is 'email' or 'phone'
    if (!identifier || !type) {
      return res.status(400).json({ error: 'Identifier and type are required.' });
    }

    let sanitizedIdentifier = identifier.trim();
    if (type === 'email') {
      sanitizedIdentifier = sanitizedIdentifier.toLowerCase();
      if (!validator.isEmail(sanitizedIdentifier)) {
        return res.status(400).json({ error: 'Invalid email address.' });
      }
    } else if (type === 'phone') {
      if (!/^\+?[1-9]\d{1,14}$/.test(sanitizedIdentifier) && sanitizedIdentifier.length < 10) {
        return res.status(400).json({ error: 'Invalid phone number.' });
      }
    } else {
      return res.status(400).json({ error: 'Invalid verification type.' });
    }

    // Generate 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes expiry

    // Delete existing OTPs
    await Otp.deleteMany({ identifier: sanitizedIdentifier, type: `${type}_verification` });

    // Save to database
    await Otp.create({
      identifier: sanitizedIdentifier,
      otp,
      type: `${type}_verification`,
      expiresAt,
    });

    console.log(`\n=============================================`);
    console.log(`[OTP VERIFICATION]`);
    console.log(`Target: ${sanitizedIdentifier} (${type})`);
    console.log(`Code:   ${otp}`);
    console.log(`Expires: 5 minutes`);
    console.log(`=============================================\n`);

    // In development mode or always for ease of testing, return testOtp:
    res.json({
      success: true,
      message: `OTP sent successfully to ${sanitizedIdentifier}.`,
      testOtp: otp, // Sending back in response so frontend can display/autofill in testing
    });

  } catch (error) {
    console.error('[Auth] Send OTP error:', error.message);
    res.status(500).json({ error: 'Server error sending verification code.' });
  }
});

/**
 * POST /api/auth/verify-otp
 * Verify OTP without logging in or signing up
 */
router.post('/verify-otp', authLimiter, async (req, res) => {
  try {
    const { identifier, otp, type } = req.body;
    if (!identifier || !otp || !type) {
      return res.status(400).json({ error: 'All fields are required.' });
    }

    let sanitizedIdentifier = identifier.trim();
    if (type === 'email') sanitizedIdentifier = sanitizedIdentifier.toLowerCase();

    const record = await Otp.findOne({
      identifier: sanitizedIdentifier,
      otp,
      type: `${type}_verification`,
      expiresAt: { $gt: new Date() }
    });

    if (!record) {
      return res.status(400).json({ error: 'Invalid or expired OTP.' });
    }

    res.json({ success: true, message: 'OTP verified successfully.' });
  } catch (error) {
    console.error('[Auth] Verify OTP error:', error.message);
    res.status(500).json({ error: 'Server error verifying code.' });
  }
});

/**
 * POST /api/auth/phone-login-signup
 * Log in or register user via Phone OTP
 */
router.post('/phone-login-signup', authLimiter, async (req, res) => {
  try {
    const { phone, otp, username } = req.body;
    if (!phone || !otp) {
      return res.status(400).json({ error: 'Phone number and OTP are required.' });
    }

    const sanitizedPhone = phone.trim();

    // 1. Verify OTP
    const otpRecord = await Otp.findOne({
      identifier: sanitizedPhone,
      otp,
      type: 'phone_verification',
      expiresAt: { $gt: new Date() }
    });

    if (!otpRecord) {
      return res.status(400).json({ error: 'Invalid or expired OTP.' });
    }

    // 2. Find user
    let user = await User.findOne({ phone: sanitizedPhone, isGhost: false });
    let isNewUser = false;
    let wallet;

    if (!user) {
      // If user does not exist, we either sign them up or tell frontend we need a username
      if (!username || !username.trim()) {
        // Do NOT delete the OTP yet — the user will re-send it with their chosen username
        return res.json({
          needsRegistration: true,
          message: 'Phone verified. Please enter a username to complete registration.'
        });
      }

      // Now that we're proceeding with registration, consume the OTP
      await Otp.deleteOne({ _id: otpRecord._id });

      const cleanUsername = username.trim();
      if (cleanUsername.length < 3 || cleanUsername.length > 15) {
        return res.status(400).json({ error: 'Username must be 3-15 characters.' });
      }
      if (!/^[a-zA-Z0-9_]+$/.test(cleanUsername)) {
        return res.status(400).json({ error: 'Username can only contain letters, numbers, and underscores.' });
      }

      // Check unique username
      const existingUsername = await User.findOne({ username: { $regex: new RegExp(`^${escapeRegex(cleanUsername)}$`, 'i') } });
      if (existingUsername) {
        return res.status(409).json({ error: 'Username already taken.' });
      }

      // Create new user via phone
      user = new User({
        username: cleanUsername,
        phone: sanitizedPhone,
        avatar: { seed: cleanUsername, frame: 'none' },
      });
      await user.save();

      // Create wallet with signup bonus
      wallet = new Wallet({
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
        metadata: { note: 'Phone Signup bonus' },
      });

      isNewUser = true;
    } else {
      // Consume the OTP for existing user login
      await Otp.deleteOne({ _id: otpRecord._id });

      if (user.isBanned) {
        return res.status(403).json({ error: 'Account suspended. Contact support.' });
      }

      // Get wallet
      wallet = await Wallet.findOne({ userId: user._id });
      if (!wallet) {
        wallet = await Wallet.create({ userId: user._id, coins: SIGNUP_BONUS_COINS });
      }
    }

    // Update online status
    user.isOnline = true;
    user.lastSeen = new Date();
    await user.save();

    // Check daily login bonus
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

    if (bonusResult && !isNewUser) {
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

    console.log(`[Auth] User logged in/signed up via Phone: ${user.username} (${phone})`);

    res.json({
      token,
      user: user.toOwnerJSON(),
      wallet: wallet.toJSON(),
      dailyBonusClaimed,
      isNewUser,
    });

  } catch (error) {
    console.error('[Auth] Phone login error:', error.message);
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

/**
 * POST /api/auth/email-signup-verify
 * Create new account with verified email OTP
 */
router.post('/email-signup-verify', authLimiter, async (req, res) => {
  try {
    const { username, email, password, otp } = req.body;

    // Validation
    if (!username || !email || !password || !otp) {
      return res.status(400).json({ error: 'All fields are required.' });
    }

    const sanitizedEmail = email.trim().toLowerCase();

    // 1. Verify OTP first
    const otpRecord = await Otp.findOne({
      identifier: sanitizedEmail,
      otp,
      type: 'email_verification',
      expiresAt: { $gt: new Date() }
    });

    if (!otpRecord) {
      return res.status(400).json({ error: 'Invalid or expired OTP.' });
    }

    // Delete OTP once verified
    await Otp.deleteOne({ _id: otpRecord._id });

    // Validate details
    if (username.length < 3 || username.length > 15) {
      return res.status(400).json({ error: 'Username must be 3-15 characters.' });
    }

    if (!/^[a-zA-Z0-9_]+$/.test(username)) {
      return res.status(400).json({ error: 'Username can only contain letters, numbers, and underscores.' });
    }

    if (!validator.isEmail(sanitizedEmail)) {
      return res.status(400).json({ error: 'Invalid email address.' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    // Check uniqueness
    const existingEmail = await User.findOne({ email: sanitizedEmail });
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
      email: sanitizedEmail,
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
      metadata: { note: 'Verified email signup bonus' },
    });

    // Generate JWT
    const token = jwt.sign(
      { userId: user._id, username: user.username },
      process.env.JWT_SECRET,
      { expiresIn: JWT_EXPIRY }
    );

    console.log(`[Auth] Verified email signup completed: ${username} (${sanitizedEmail})`);

    res.status(201).json({
      token,
      user: user.toOwnerJSON(),
      wallet: wallet.toJSON(),
    });

  } catch (error) {
    console.error('[Auth] Verified signup error:', error.message);
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

/**
 * POST /api/auth/email-login-otp
 * Log in via email OTP instead of password
 */
router.post('/email-login-otp', authLimiter, async (req, res) => {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) {
      return res.status(400).json({ error: 'Email and OTP are required.' });
    }

    const sanitizedEmail = email.trim().toLowerCase();

    // 1. Verify OTP first
    const otpRecord = await Otp.findOne({
      identifier: sanitizedEmail,
      otp,
      type: 'email_verification',
      expiresAt: { $gt: new Date() }
    });

    if (!otpRecord) {
      return res.status(400).json({ error: 'Invalid or expired OTP.' });
    }

    // Delete OTP once verified
    await Otp.deleteOne({ _id: otpRecord._id });

    // 2. Find user
    const user = await User.findOne({ email: sanitizedEmail, isGhost: false });
    if (!user) {
      return res.status(404).json({ error: 'Email not registered. Please sign up first.' });
    }

    if (user.isBanned) {
      return res.status(403).json({ error: 'Account suspended. Contact support.' });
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

    // Check daily login bonus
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

    console.log(`[Auth] User logged in via Email OTP: ${user.username}`);

    res.json({
      token,
      user: user.toOwnerJSON(),
      wallet: wallet.toJSON(),
      dailyBonusClaimed,
    });

  } catch (error) {
    console.error('[Auth] Email OTP login error:', error.message);
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

/**
 * POST /api/auth/forgot-password-send
 * Send 6-digit OTP for resetting forgotten password
 */
router.post('/forgot-password-send', authLimiter, async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ error: 'Email address is required.' });
    }

    const sanitizedEmail = email.trim().toLowerCase();
    if (!validator.isEmail(sanitizedEmail)) {
      return res.status(400).json({ error: 'Invalid email address.' });
    }

    // Verify user exists
    const user = await User.findOne({ email: sanitizedEmail, isGhost: false });
    if (!user) {
      return res.status(404).json({ error: 'No account registered with this email.' });
    }

    // Generate 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes

    // Delete existing reset codes
    await Otp.deleteMany({ identifier: sanitizedEmail, type: 'password_reset' });

    // Save to database
    await Otp.create({
      identifier: sanitizedEmail,
      otp,
      type: 'password_reset',
      expiresAt,
    });

    console.log(`\n=============================================`);
    console.log(`[PASSWORD RESET OTP]`);
    console.log(`Target: ${sanitizedEmail}`);
    console.log(`Code:   ${otp}`);
    console.log(`Expires: 5 minutes`);
    console.log(`=============================================\n`);

    res.json({
      success: true,
      message: `Reset code sent successfully to ${sanitizedEmail}.`,
      testOtp: otp, // Sandbox assistance
    });

  } catch (error) {
    console.error('[Auth] Forgot password send error:', error.message);
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

/**
 * POST /api/auth/forgot-password-reset
 * Verify reset OTP and update password
 */
router.post('/forgot-password-reset', authLimiter, async (req, res) => {
  try {
    const { email, otp, newPassword } = req.body;
    if (!email || !otp || !newPassword) {
      return res.status(400).json({ error: 'All fields are required.' });
    }

    const sanitizedEmail = email.trim().toLowerCase();

    // 1. Verify Reset OTP
    const otpRecord = await Otp.findOne({
      identifier: sanitizedEmail,
      otp,
      type: 'password_reset',
      expiresAt: { $gt: new Date() }
    });

    if (!otpRecord) {
      return res.status(400).json({ error: 'Invalid or expired reset code.' });
    }

    // 2. Validate new password
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters.' });
    }

    // 3. Find User
    const user = await User.findOne({ email: sanitizedEmail, isGhost: false });
    if (!user) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    // 4. Hash new password
    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(newPassword, salt);

    // 5. Update password and delete verification code
    user.passwordHash = passwordHash;
    await user.save();
    await Otp.deleteOne({ _id: otpRecord._id });

    console.log(`[Auth] Password reset successfully completed for: ${user.username}`);

    res.json({
      success: true,
      message: 'Password updated successfully! Please log in.'
    });

  } catch (error) {
    console.error('[Auth] Forgot password reset error:', error.message);
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

module.exports = router;
