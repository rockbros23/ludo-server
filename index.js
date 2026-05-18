/**
 * Ludo Royale — Production Game Server
 * Express + Socket.IO + MongoDB
 */

require('dotenv').config();

const express = require('express');
const http = require('http');
const cors = require('cors');
const { Server } = require('socket.io');
const { connectDB } = require('./config/db');
const { apiLimiter } = require('./middleware/rateLimit');
const { initializeSocket } = require('./socket/index');
const GhostPlayerService = require('./services/GhostPlayerService');
const MatchmakingService = require('./services/MatchmakingService');

// Routes
const authRoutes = require('./routes/auth');
const profileRoutes = require('./routes/profile');
const walletRoutes = require('./routes/wallet');
const poolRoutes = require('./routes/pools');

const PORT = process.env.PORT || 3001;

async function startServer() {
  // 1. Connect to MongoDB
  await connectDB();

  // 2. Create Express app
  const app = express();
  const server = http.createServer(app);

  // 3. Middleware
  app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
  }));
  app.use(express.json({ limit: '10mb' }));
  app.use(apiLimiter);

  // 4. Create Socket.IO server
  const io = new Server(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
    pingTimeout: 60000,
    pingInterval: 25000,
  });

  // 5. Initialize services
  const ghostService = new GhostPlayerService();
  await ghostService.initialize();

  const matchmakingService = new MatchmakingService(io, ghostService);

  // Make matchmaking available to routes
  app.set('matchmakingService', matchmakingService);

  // 6. Initialize Socket handlers
  initializeSocket(io, matchmakingService);

  // 7. REST API Routes
  app.use('/api/auth', authRoutes);
  app.use('/api/profile', profileRoutes);
  app.use('/api/wallet', walletRoutes);
  app.use('/api/pools', poolRoutes);

  // Health check
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'OK',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
      activeConnections: io.engine.clientsCount,
      activeGames: matchmakingService.activeGames.size,
      activeQueues: matchmakingService.queues.size,
    });
  });

  // 404 handler
  app.use((req, res) => {
    res.status(404).json({ error: 'Endpoint not found.' });
  });

  // Global error handler
  app.use((err, req, res, next) => {
    console.error('[Server] Unhandled error:', err.message);
    res.status(500).json({ error: 'Internal server error.' });
  });

  // 8. Start server
  server.listen(PORT, '0.0.0.0', () => {
    console.log('');
    console.log('╔══════════════════════════════════════════╗');
    console.log('║     🎮 LUDO ROYALE SERVER ONLINE 🎮      ║');
    console.log('╠══════════════════════════════════════════╣');
    console.log(`║  Port:    ${PORT}                            ║`);
    console.log(`║  Mode:    ${process.env.NODE_ENV || 'development'}                  ║`);
    console.log(`║  Ghost:   ${ghostService.cachedGhosts.length} profiles loaded          ║`);
    console.log('╚══════════════════════════════════════════╝');
    console.log('');
  });
}

startServer().catch(error => {
  console.error('[Server] Fatal error:', error);
  process.exit(1);
});
