const mongoose = require('mongoose');

const walletSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true,
  },
  coins: { type: Number, default: 0, min: 0 },
  cash: { type: Number, default: 0, min: 0 },       // Real money (₹)
  diamonds: { type: Number, default: 0, min: 0 },
  energy: { type: Number, default: 30, min: 0, max: 30 },
  tickets: { type: Number, default: 5, min: 0 },
  lockedCoins: { type: Number, default: 0, min: 0 }, // In active games
  lockedCash: { type: Number, default: 0, min: 0 },
}, {
  timestamps: true,
});

// Get available (unlocked) balance
walletSchema.methods.getAvailable = function (currency) {
  if (currency === 'coins') return this.coins - this.lockedCoins;
  if (currency === 'cash') return this.cash - this.lockedCash;
  if (currency === 'diamonds') return this.diamonds;
  return 0;
};

// Check if user can afford
walletSchema.methods.canAfford = function (currency, amount) {
  return this.getAvailable(currency) >= amount;
};

walletSchema.methods.toJSON = function () {
  return {
    coins: this.coins,
    cash: this.cash,
    diamonds: this.diamonds,
    energy: this.energy,
    tickets: this.tickets,
    lockedCoins: this.lockedCoins,
    lockedCash: this.lockedCash,
    availableCoins: this.coins - this.lockedCoins,
    availableCash: this.cash - this.lockedCash,
  };
};

module.exports = mongoose.model('Wallet', walletSchema);
