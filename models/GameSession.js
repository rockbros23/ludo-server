const mongoose = require('mongoose');

const gameSessionSchema = new mongoose.Schema({
  poolId: { type: String, required: true },
  mode: { type: String, required: true },
  players: [{
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    color: { type: String },
    username: { type: String },
    isGhost: { type: Boolean, default: false },
    finalPosition: { type: Number, default: 0 },
    earnings: { type: Number, default: 0 },
  }],
  winner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  winnerColor: { type: String, default: null },
  status: {
    type: String,
    enum: ['WAITING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
    default: 'WAITING',
  },
  entryFee: { type: Number, default: 0 },
  currency: { type: String, default: 'coins' },
  prizePool: { type: Number, default: 0 },
  commission: { type: Number, default: 0 },
  startedAt: { type: Date, default: null },
  endedAt: { type: Date, default: null },
  moveLog: [{
    turn: Number,
    color: String,
    dice: Number,
    tokenIndex: Number,
    fromPos: Number,
    toPos: Number,
    timestamp: { type: Date, default: Date.now },
  }],
}, {
  timestamps: true,
});

gameSessionSchema.index({ status: 1 });
gameSessionSchema.index({ 'players.userId': 1 });
gameSessionSchema.index({ createdAt: -1 });

module.exports = mongoose.model('GameSession', gameSessionSchema);
