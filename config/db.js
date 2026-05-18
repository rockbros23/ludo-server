const mongoose = require('mongoose');

let isConnected = false;

async function connectDB() {
  if (isConnected) return;

  try {
    let uri = process.env.MONGODB_URI;
    
    // Automatically use in-memory db for local testing if URI is the default template
    if (uri.includes('xxxxx.mongodb.net')) {
      console.log('[DB] No real MONGODB_URI provided. Starting in-memory MongoDB for testing...');
      const { MongoMemoryServer } = require('mongodb-memory-server');
      const mongoServer = await MongoMemoryServer.create();
      uri = mongoServer.getUri();
    }

    const conn = await mongoose.connect(uri, {
      // Mongoose 8 defaults are good, no need for deprecated options
    });

    isConnected = true;
    console.log(`[DB] MongoDB connected: ${conn.connection.host}`);

    mongoose.connection.on('error', (err) => {
      console.error('[DB] MongoDB error:', err.message);
    });

    mongoose.connection.on('disconnected', () => {
      console.warn('[DB] MongoDB disconnected. Attempting reconnect...');
      isConnected = false;
    });

  } catch (error) {
    console.error('[DB] MongoDB connection failed:', error.message);
    process.exit(1);
  }
}

module.exports = { connectDB };
