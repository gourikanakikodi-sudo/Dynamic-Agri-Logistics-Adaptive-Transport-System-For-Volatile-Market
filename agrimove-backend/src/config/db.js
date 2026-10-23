'use strict';

/**
 * MongoDB Connection Module
 *
 * Strategy:
 *   - Single connection instance shared across all modules (Mongoose default)
 *   - Retry on initial connection failure (up to MAX_RETRIES attempts)
 *   - Mongoose connection events are logged for visibility
 *   - Graceful shutdown closes the connection before process exits
 *
 * Why not mongoose.connect() inline in server.js?
 *   Centralizing DB logic here means server.js stays clean, and this module
 *   can be independently tested or replaced without touching the entry point.
 */

const mongoose = require('mongoose');
const logger = require('./logger');
const config = require('./env');

const MAX_RETRIES = 5;
const RETRY_DELAY_MS = 5000; // 5 seconds between retries

// ─── Connection event listeners ───────────────────────────────────────────────

mongoose.connection.on('connected', () => {
  logger.info(`MongoDB connected: ${mongoose.connection.host}`);
});

mongoose.connection.on('error', (err) => {
  logger.error('MongoDB connection error', { error: err.message });
});

mongoose.connection.on('disconnected', () => {
  logger.warn('MongoDB disconnected');
});

// ─── Connect with retry ───────────────────────────────────────────────────────

const connectDB = async (attempt = 1) => {
  try {
    await mongoose.connect(config.db.uri, {
      // These are the recommended options for Mongoose 8.x
      // serverSelectionTimeoutMS controls how long to wait for a server
      serverSelectionTimeoutMS: 5000,
      // socketTimeoutMS controls how long a send/receive on a socket can take
      socketTimeoutMS: 45000,
    });
    // Connection success is logged by the 'connected' event listener above
  } catch (err) {
    logger.error(`MongoDB connection attempt ${attempt} failed: ${err.message}`);

    if (attempt >= MAX_RETRIES) {
      logger.error('MongoDB: Maximum connection retries reached. Shutting down.');
      process.exit(1);
    }

    logger.info(`MongoDB: Retrying connection in ${RETRY_DELAY_MS / 1000}s... (attempt ${attempt + 1}/${MAX_RETRIES})`);
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    return connectDB(attempt + 1);
  }
};

// ─── Graceful shutdown ────────────────────────────────────────────────────────
// Called by server.js when SIGTERM/SIGINT is received.
// Ensures in-flight queries complete before the connection is closed.

const disconnectDB = async () => {
  try {
    await mongoose.connection.close();
    logger.info('MongoDB connection closed gracefully');
  } catch (err) {
    logger.error('Error closing MongoDB connection', { error: err.message });
  }
};

module.exports = { connectDB, disconnectDB };
