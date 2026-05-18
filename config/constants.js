/**
 * Server-wide constants.
 */
module.exports = {
  // Signup bonus
  SIGNUP_BONUS_COINS: 5000,
  DAILY_LOGIN_BONUS: 500,

  // Commission
  COMMISSION_RATE: parseFloat(process.env.COMMISSION_RATE || '0.10'),

  // JWT
  JWT_EXPIRY: '30d',

  // Ghost Player
  GHOST_INJECTION_DELAY: parseInt(process.env.GHOST_INJECTION_DELAY_MS || '15000'),
  GHOST_JOIN_INTERVAL: parseInt(process.env.GHOST_JOIN_INTERVAL_MS || '3000'),
  GHOST_WIN_RATE: parseFloat(process.env.GHOST_WIN_RATE || '0.40'),

  // Pool
  POOL_COUNTDOWN_SECONDS: 30,
  POOL_MAX_WAIT_SECONDS: 60,

  // Rate Limits
  AUTH_RATE_LIMIT: { windowMs: 15 * 60 * 1000, max: 10 },  // 10 per 15 min
  API_RATE_LIMIT: { windowMs: 1 * 60 * 1000, max: 60 },    // 60 per minute

  // Player Colors
  PLAYER_COLORS: ['RED', 'GREEN', 'YELLOW', 'BLUE'],
  
  // Game Phases
  PHASES: {
    IDLE: 'IDLE',
    ROLLING: 'ROLLING',
    SELECTING: 'SELECTING',
    MOVING: 'MOVING',
    GAME_OVER: 'GAME_OVER',
  },

  // Transaction Types
  TX_TYPES: {
    DEPOSIT: 'DEPOSIT',
    WITHDRAW: 'WITHDRAW',
    GAME_ENTRY: 'GAME_ENTRY',
    GAME_WIN: 'GAME_WIN',
    BONUS: 'BONUS',
    REFUND: 'REFUND',
    DAILY_LOGIN: 'DAILY_LOGIN',
  },
};
