'use strict';

/**
 * AgriMove API — Server Entry Point
 *
 * Responsibilities:
 *   1. Load environment config (must be first import)
 *   2. Connect to PostgreSQL (fail-fast with retry)
 *   3. Create HTTP server from Express app
 *   4. Start Socket.IO
 *   5. Start listening on configured port
 *   6. Handle graceful shutdown (SIGTERM, SIGINT)
 *   7. Handle uncaught exceptions and unhandled rejections
 */

// ── Config MUST be imported first — sets up env validation ────────────────────
const config = require('./src/config/env');
const logger = require('./src/config/logger');
const { connectPG, disconnectPG } = require('./src/config/postgres');
const app = require('./src/app');
const http = require('http');

// ─── Create HTTP Server ───────────────────────────────────────────────────────
const server = http.createServer(app);

// ─── Socket.IO Server ─────────────────────────────────────────────────────────
const { Server: SocketIOServer } = require('socket.io');
const { initSocketIO } = require('./src/config/socket');

const io = new SocketIOServer(server, {
  cors: {
    origin: [
      config.server.clientUrl,
      ...config.server.allowedOrigins,
    ].filter(Boolean),
    methods:     ['GET', 'POST'],
    credentials: true,
  },
  pingTimeout:  20000,
  pingInterval: 25000,
});

initSocketIO(io);
app.set('io', io);

// ─── Start Server ─────────────────────────────────────────────────────────────

const startServer = async () => {
  try {
    // Connect to PostgreSQL before accepting any requests (fails fast)
    await connectPG();

    server.listen(config.server.port, () => {
      logger.info('─────────────────────────────────────────────');
      logger.info(`  AgriMove API Server`);
      logger.info(`  Environment : ${config.server.nodeEnv}`);
      logger.info(`  Port        : ${config.server.port}`);
      logger.info(`  API Base    : http://localhost:${config.server.port}/api/v1`);
      logger.info(`  Health      : http://localhost:${config.server.port}/health`);
      logger.info('─────────────────────────────────────────────');
    });
  } catch (err) {
    logger.error(`Server startup failed: ${err.message}`);
    process.exit(1);
  }
};

// ─── Graceful Shutdown ────────────────────────────────────────────────────────
const shutdown = async (signal) => {
  logger.info(`${signal} received — initiating graceful shutdown...`);

  server.close(async () => {
    logger.info('HTTP server closed');

    try {
      await io.close();
      logger.info('Socket.IO server closed');

      await disconnectPG();

      logger.info('Graceful shutdown complete');
      process.exit(0);
    } catch (err) {
      logger.error(`Error during shutdown: ${err.message}`);
      process.exit(1);
    }
  });

  // Force exit if graceful shutdown stalls
  setTimeout(() => {
    logger.error('Graceful shutdown timed out — forcing exit');
    process.exit(1);
  }, 15000);
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));

// ─── Unhandled Rejection & Uncaught Exception Guards ─────────────────────────
process.on('unhandledRejection', (reason, promise) => {
  logger.error('UNHANDLED PROMISE REJECTION', {
    reason: reason?.message || reason,
    stack:  reason?.stack,
    promise,
  });
  setTimeout(() => process.exit(1), 1000);
});

process.on('uncaughtException', (err) => {
  logger.error('UNCAUGHT EXCEPTION — process will exit', {
    message: err.message,
    stack:   err.stack,
  });
  setTimeout(() => process.exit(1), 1000);
});

// ─── Start ────────────────────────────────────────────────────────────────────
startServer();
