const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  type: {
    type: String,
    enum: ['DEPOSIT', 'WITHDRAW', 'GAME_ENTRY', 'GAME_WIN', 'BONUS', 'REFUND', 'DAILY_LOGIN'],
    required: true,
  },
  currency: {
    type: String,
    enum: ['coins', 'cash', 'diamonds'],
    required: true,
  },
  amount: { type: Number, required: true },
  balanceBefore: { type: Number, required: true },
  balanceAfter: { type: Number, required: true },
  metadata: {
    gameId: { type: mongoose.Schema.Types.ObjectId, default: null },
    poolId: { type: String, default: null },
    paymentId: { type: String, default: null },
    razorpay_payment_id: { type: String, default: null },
    razorpay_order_id: { type: String, default: null },
    note: { type: String, default: '' },
  },
}, {
  timestamps: true,
});

transactionSchema.index({ userId: 1, createdAt: -1 });
transactionSchema.index({ type: 1 });

module.exports = mongoose.model('Transaction', transactionSchema);
