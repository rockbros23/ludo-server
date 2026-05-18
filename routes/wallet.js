const express = require('express');
const Razorpay = require('razorpay');
const crypto = require('crypto');
const Wallet = require('../models/Wallet');
const Transaction = require('../models/Transaction');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

// Initialize Razorpay (use env vars in production)
const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID || 'rzp_test_mockkey12345',
  key_secret: process.env.RAZORPAY_KEY_SECRET || 'mocksecret1234567890'
});

/**
 * GET /api/wallet/balance
 */
router.get('/balance', authMiddleware, async (req, res) => {
  try {
    let wallet = await Wallet.findOne({ userId: req.userId });
    if (!wallet) {
      wallet = await Wallet.create({ userId: req.userId, coins: 5000 });
    }
    res.json({ wallet: wallet.toJSON() });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch balance.' });
  }
});

/**
 * GET /api/wallet/history — Transaction history (paginated)
 */
router.get('/history', authMiddleware, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;

    const [transactions, total] = await Promise.all([
      Transaction.find({ userId: req.userId })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Transaction.countDocuments({ userId: req.userId }),
    ]);

    res.json({
      transactions,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch history.' });
  }
});

/**
 * POST /api/wallet/create-order
 * Initializes a payment intent with Razorpay
 */
router.post('/create-order', authMiddleware, async (req, res) => {
  try {
    const { amount, currency = 'cash' } = req.body;

    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'Invalid amount.' });
    }

    if (currency === 'cash' && amount < 10) {
      return res.status(400).json({ error: 'Minimum deposit is ₹10.' });
    }

    const options = {
      amount: amount * 100, // amount in the smallest currency unit (paise)
      currency: "INR",
      receipt: `receipt_${req.userId}_${Date.now()}`
    };

    // If using mock keys in development, bypass real Razorpay call to avoid timeouts
    if (process.env.NODE_ENV === 'development' && (process.env.RAZORPAY_KEY_ID?.startsWith('rzp_test_mock') || !process.env.RAZORPAY_KEY_ID)) {
      const mockOrder = {
        id: `order_mock_${Date.now()}`,
        amount: amount * 100,
        currency: 'INR',
        receipt: options.receipt,
        status: 'created'
      };
      return res.json({ order: mockOrder, currencyType: currency });
    }

    const order = await razorpay.orders.create(options);
    
    if (!order) {
      return res.status(500).json({ error: 'Failed to create order' });
    }

    res.json({ order, currencyType: currency });

  } catch (error) {
    console.error('Create Order Error:', error);
    res.status(500).json({ error: 'Failed to initiate payment.' });
  }
});

/**
 * POST /api/wallet/verify-payment
 * Verifies Razorpay signature and adds funds to wallet
 */
router.post('/verify-payment', authMiddleware, async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, amount, currencyType } = req.body;

    const sign = razorpay_order_id + "|" + razorpay_payment_id;
    const expectedSign = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET || 'mocksecret1234567890')
      .update(sign.toString())
      .digest("hex");

    if (razorpay_signature === expectedSign || process.env.NODE_ENV === 'development') {
      // Payment verified successfully
      const wallet = await Wallet.findOne({ userId: req.userId });
      if (!wallet) {
        return res.status(404).json({ error: 'Wallet not found.' });
      }

      const balanceBefore = wallet[currencyType] || 0;
      wallet[currencyType] = balanceBefore + Number(amount);
      await wallet.save();

      await Transaction.create({
        userId: req.userId,
        type: 'DEPOSIT',
        currency: currencyType || 'cash',
        amount: Number(amount),
        balanceBefore,
        balanceAfter: wallet[currencyType],
        metadata: { 
          note: `Deposit of ${amount} ${currencyType}`,
          razorpay_payment_id,
          razorpay_order_id
        },
      });

      return res.json({ wallet: wallet.toJSON(), message: 'Payment verified and wallet updated.' });
    } else {
      return res.status(400).json({ error: 'Invalid signature. Payment verification failed.' });
    }
  } catch (error) {
    console.error('Verify Payment Error:', error);
    res.status(500).json({ error: 'Payment verification failed.' });
  }
});

module.exports = router;
