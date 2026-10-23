'use strict';

/**
 * AgriMove API — Server Entry Point
 *
 * Responsibilities:
 *   1. Load environment config (must be first import)
 *   2. Connect to MongoDB
 *   3. Create HTTP server from Express app
 *   4. Start Socket.IO (foundation — full implementation in Sprint 4)
 *   5. Start listening on configured port
 *   6. Handle graceful shutdown (SIGTERM, SIGINT)
 *   7. Handle uncaught exceptions and unhandled rejections
 *
 * Why handle uncaught exceptions here and not in app.js?
 *   app.js is the HTTP application layer — it handles Express errors.
 *   Process-level failures (uncaught exceptions) are the server's concern.
 *   This separation keeps app.js testable without process.exit() side effects.
 */

// ── Config MUST be imported first — sets up env validation ────────────────────
const config = require('./src/config/env');
const logger = require('./src/config/logger');
const { connectDB, disconnectDB } = require('./src/config/db');
const app = require('./src/app');
const http = require('http');

// ─── Create HTTP Server ───────────────────────────────────────────────────────
const server = http.createServer(app);

// ─── Socket.IO Server ─────────────────────────────────────────────────────────
/**
 * Socket.IO is initialised here and attached to the HTTP server.
 * Authentication is enforced via JWT middleware in src/config/socket.js.
 * Clients must supply a valid access token on handshake:
 *   const socket = io(url, { auth: { token: accessToken } });
 *
 * The server auto-joins each authenticated user to their private room:
 *   user:{userId}
 * Clients never supply a userId — it is derived from the verified JWT.
 */
const { Server: SocketIOServer } = require('socket.io');
const { initSocketIO } = require('./src/config/socket');

const io = new SocketIOServer(server, {
  cors: {
    // Build the full allowed origins list (same logic as app.js CORS)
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

// Initialise authenticated Socket.IO handlers
initSocketIO(io);

// Make io accessible to services that need to emit events
// Pattern: req.app.get('io') from within a request context
app.set('io', io);

// ─── Start Server ─────────────────────────────────────────────────────────────

const startServer = async () => {
  try {
    // Connect to MongoDB before accepting any requests
    await connectDB();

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
/**
 * Graceful shutdown sequence:
 *   1. Stop accepting new connections (server.close)
 *   2. Close Socket.IO connections
 *   3. Close MongoDB connection
 *   4. Exit process
 *
 * This allows in-flight requests to complete before shutdown.
 * Critical for zero-downtime deployments.
 */
const shutdown = async (signal) => {
  logger.info(`${signal} received — initiating graceful shutdown...`);

  // Stop accepting new HTTP connections
  server.close(async () => {
    logger.info('HTTP server closed');

    try {
      // Close Socket.IO
      await io.close();
      logger.info('Socket.IO server closed');

      // Close MongoDB
      await disconnectDB();

      logger.info('Graceful shutdown complete');
      process.exit(0);
    } catch (err) {
      logger.error(`Error during shutdown: ${err.message}`);
      process.exit(1);
    }
  });

  // Force shutdown after 15 seconds if graceful shutdown stalls
  setTimeout(() => {
    logger.error('Graceful shutdown timed out — forcing exit');
    process.exit(1);
  }, 15000);
};

process.on('SIGTERM', () => shutdown('SIGTERM')); // Docker, Heroku, etc.
process.on('SIGINT',  () => shutdown('SIGINT'));  // Ctrl+C in terminal

// ─── Unhandled Rejection & Uncaught Exception Guards ─────────────────────────
/**
 * These are last-resort safety nets.
 * Properly written async code should never reach here.
 * asyncHandler ensures all async errors are forwarded to Express error handler.
 *
 * If these fire, it means there is a bug — log it and restart cleanly.
 */
process.on('unhandledRejection', (reason, promise) => {
  logger.error('UNHANDLED PROMISE REJECTION', {
    reason: reason?.message || reason,
    stack:  reason?.stack,
    promise,
  });
  // Give the logger time to flush before exiting
  setTimeout(() => process.exit(1), 1000);
});

process.on('uncaughtException', (err) => {
  logger.error('UNCAUGHT EXCEPTION — process will exit', {
    message: err.message,
    stack:   err.stack,
  });
  // Uncaught exceptions leave the process in an undefined state — must exit
  setTimeout(() => process.exit(1), 1000);
});

// ─── Start ────────────────────────────────────────────────────────────────────
startServer();
