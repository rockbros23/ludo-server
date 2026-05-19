const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  username: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    minlength: 3,
    maxlength: 15,
    match: /^[a-zA-Z0-9_]+$/,
  },
  email: {
    type: String,
    required: false,
    unique: true,
    sparse: true,
    lowercase: true,
    trim: true,
    default: null,
  },
  phone: {
    type: String,
    unique: true,
    sparse: true,
    trim: true,
    default: null,
  },
  passwordHash: {
    type: String,
    required: false, // Optional for phone/OTP login
    default: null,
  },
  avatar: {
    seed: { type: String, default: 'Felix' },
    frame: { type: String, default: 'none' },
  },
  level: { type: Number, default: 1 },
  xp: { type: Number, default: 0 },
  stats: {
    gamesPlayed: { type: Number, default: 0 },
    gamesWon: { type: Number, default: 0 },
    winRate: { type: Number, default: 0 },
    totalEarnings: { type: Number, default: 0 },
    currentStreak: { type: Number, default: 0 },
    bestStreak: { type: Number, default: 0 },
    capturesMade: { type: Number, default: 0 },
    tokensHomed: { type: Number, default: 0 },
  },
  equippedSkins: {
    token: { type: String, default: 'classic' },
    dice: { type: String, default: 'standard' },
    cover: { type: String, default: 'standard' },
  },
  ownedSkins: {
    type: [String],
    default: ['classic', 'standard'],
  },
  isOnline: { type: Boolean, default: false },
  lastSeen: { type: Date, default: Date.now },
  lastDailyBonus: { type: Date, default: null },
  isBanned: { type: Boolean, default: false },

  // Ghost player flag — NEVER exposed to client via toJSON
  isGhost: { type: Boolean, default: false },
}, {
  timestamps: true,
});

// Strip sensitive fields when sending to client
userSchema.methods.toPublicJSON = function () {
  return {
    _id: this._id,
    username: this.username,
    avatar: this.avatar,
    level: this.level,
    xp: this.xp,
    stats: this.stats,
    equippedSkins: this.equippedSkins,
    isOnline: this.isOnline,
    lastSeen: this.lastSeen,
  };
};

// Full profile for the owner
userSchema.methods.toOwnerJSON = function () {
  return {
    _id: this._id,
    username: this.username,
    email: this.email,
    phone: this.phone,
    avatar: this.avatar,
    level: this.level,
    xp: this.xp,
    stats: this.stats,
    equippedSkins: this.equippedSkins,
    ownedSkins: this.ownedSkins,
    isOnline: this.isOnline,
    lastSeen: this.lastSeen,
    lastDailyBonus: this.lastDailyBonus,
    createdAt: this.createdAt,
  };
};

// Index for fast lookups
userSchema.index({ isGhost: 1 });

module.exports = mongoose.model('User', userSchema);
