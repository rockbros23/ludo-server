const mongoose = require('mongoose');
const Wallet = require('../models/Wallet');
const Transaction = require('../models/Transaction');
const { TX_TYPES, COMMISSION_RATE } = require('../config/constants');

/**
 * WalletService — Handles all monetary operations with atomic safety.
 */
class WalletService {

  /**
   * Deduct entry fee from player wallet (atomic).
   * Returns { success, wallet, error }
   */
  static async deductEntryFee(userId, currency, amount) {
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      const wallet = await Wallet.findOne({ userId }).session(session);
      if (!wallet) {
        await session.abortTransaction();
        return { success: false, error: 'Wallet not found.' };
      }

      if (!wallet.canAfford(currency, amount)) {
        await session.abortTransaction();
        return { success: false, error: 'Insufficient balance.' };
      }

      const balanceBefore = wallet[currency];

      // Deduct and lock
      wallet[currency] -= amount;
      if (currency === 'coins') wallet.lockedCoins += amount;
      else if (currency === 'cash') wallet.lockedCash += amount;

      await wallet.save({ session });

      // Log transaction
      await Transaction.create([{
        userId,
        type: TX_TYPES.GAME_ENTRY,
        currency,
        amount: -amount,
        balanceBefore,
        balanceAfter: wallet[currency],
        metadata: { note: `Game entry fee: ${amount} ${currency}` },
      }], { session });

      await session.commitTransaction();
      return { success: true, wallet };

    } catch (error) {
      await session.abortTransaction();
      console.error('[WalletService] deductEntryFee error:', error.message);
      return { success: false, error: 'Transaction failed.' };
    } finally {
      session.endSession();
    }
  }

  /**
   * Credit winnings to player wallet (atomic).
   */
  static async creditWinnings(userId, currency, grossAmount, gameId) {
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      const wallet = await Wallet.findOne({ userId }).session(session);
      if (!wallet) {
        await session.abortTransaction();
        return { success: false, error: 'Wallet not found.' };
      }

      const commission = Math.floor(grossAmount * COMMISSION_RATE);
      const netAmount = grossAmount - commission;
      const balanceBefore = wallet[currency];

      wallet[currency] += netAmount;

      // Unlock the entry fee portion
      if (currency === 'coins') wallet.lockedCoins = Math.max(0, wallet.lockedCoins - netAmount);
      else if (currency === 'cash') wallet.lockedCash = Math.max(0, wallet.lockedCash - netAmount);

      await wallet.save({ session });

      await Transaction.create([{
        userId,
        type: TX_TYPES.GAME_WIN,
        currency,
        amount: netAmount,
        balanceBefore,
        balanceAfter: wallet[currency],
        metadata: { gameId, note: `Won ${netAmount} ${currency} (${commission} commission)` },
      }], { session });

      await session.commitTransaction();
      return { success: true, wallet, netAmount, commission };

    } catch (error) {
      await session.abortTransaction();
      console.error('[WalletService] creditWinnings error:', error.message);
      return { success: false, error: 'Transaction failed.' };
    } finally {
      session.endSession();
    }
  }

  /**
   * Refund entry fee (e.g., game cancelled).
   */
  static async refundEntryFee(userId, currency, amount, gameId) {
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      const wallet = await Wallet.findOne({ userId }).session(session);
      if (!wallet) {
        await session.abortTransaction();
        return { success: false, error: 'Wallet not found.' };
      }

      const balanceBefore = wallet[currency];
      wallet[currency] += amount;

      if (currency === 'coins') wallet.lockedCoins = Math.max(0, wallet.lockedCoins - amount);
      else if (currency === 'cash') wallet.lockedCash = Math.max(0, wallet.lockedCash - amount);

      await wallet.save({ session });

      await Transaction.create([{
        userId,
        type: TX_TYPES.REFUND,
        currency,
        amount,
        balanceBefore,
        balanceAfter: wallet[currency],
        metadata: { gameId, note: 'Game cancelled — entry fee refunded' },
      }], { session });

      await session.commitTransaction();
      return { success: true, wallet };

    } catch (error) {
      await session.abortTransaction();
      return { success: false, error: 'Refund failed.' };
    } finally {
      session.endSession();
    }
  }

  /**
   * Release locked funds after game ends (for losers — funds already deducted).
   */
  static async releaseLock(userId, currency, amount) {
    try {
      const wallet = await Wallet.findOne({ userId });
      if (!wallet) return;

      if (currency === 'coins') wallet.lockedCoins = Math.max(0, wallet.lockedCoins - amount);
      else if (currency === 'cash') wallet.lockedCash = Math.max(0, wallet.lockedCash - amount);

      await wallet.save();
    } catch (error) {
      console.error('[WalletService] releaseLock error:', error.message);
    }
  }
}

module.exports = WalletService;
