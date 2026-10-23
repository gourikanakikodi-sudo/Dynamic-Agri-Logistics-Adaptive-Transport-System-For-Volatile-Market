'use strict';

/**
 * Morgan HTTP Request Logger
 *
 * Morgan sits at the Express middleware layer and logs every HTTP request.
 * It streams its output into Winston so all logs are unified in one system.
 *
 * Format used:
 *   :method :url :status :res[content-length] - :response-time ms
 *   GET /api/v1/auth/me 200 512 - 43.210 ms
 */

const morgan = require('morgan');
const logger = require('./logger');
const config = require('./env');

// ─── Winston stream adapter ────────────────────────────────────────────────────
const stream = {
  write: (message) => logger.http(message.trim()),
};

// Skip health + readiness endpoints — high-frequency, low-value log noise
const skip = (req) => req.url === '/health' || req.url === '/ready';

// ─── Custom token: request correlation ID ─────────────────────────────────────
// Allows the request ID (set by requestId.middleware.js) to appear in HTTP logs.
morgan.token('request-id', (req) => req.requestId || '-');

// ─── Morgan middleware ─────────────────────────────────────────────────────────
// Production format includes IP, user-agent, and request ID for security auditing.
// Development format is colored and concise.
const PROD_FORMAT = ':request-id :remote-addr :method :url :status :res[content-length] - :response-time ms';
const DEV_FORMAT  = ':request-id :method :url :status :response-time ms';

const morganMiddleware = morgan(
  config.server.isProd ? PROD_FORMAT : DEV_FORMAT,
  { stream, skip }
);

module.exports = morganMiddleware;
