'use strict';

/**
 * Express Application Factory
 *
 * app.js creates and configures the Express application.
 *
 * server.js creates the HTTP server and starts listening.
 *
 * Why separate app.js from server.js?
 *   - app.js can be imported in tests without binding a port
 *   - server.js owns the process lifecycle (signals, Socket.IO, port binding)
 *   - Cleaner separation of HTTP transport from application logic
 *
 * Middleware registration order matters in Express:
 *   1. Security headers (Helmet)
 *   2. CORS
 *   3. Request logger (Morgan)
 *   4. Body parsers
 *   5. Cookie parser
 *   6. Sanitization (Mongo + XSS)
 *   7. HPP
 *   8. Global rate limiter
 *   9. Routes
 *  10. 404 handler
 *  11. Global error handler
 */

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const hpp = require('hpp');

const requestId = require('./middlewares/requestId.middleware');
const morganMiddleware = require('./config/morgan');
const { globalLimiter } = require('./middlewares/rateLimiter.middleware');
const { xssClean } = require('./middlewares/sanitize.middleware');

const errorHandler = require('./middlewares/errorHandler.middleware');
const apiRoutes = require('./routes/index');
const ApiError = require('./utils/ApiError');
const { HTTP_STATUS } = require('./constants/httpStatus.constants');
const config = require('./config/env');

const app = express();

// ─── 0. Request Correlation ID ────────────────────────────────────────────────
// Must be first — every subsequent middleware and log line will reference this ID.

app.use(requestId);

// ─── 1. Security Headers — Helmet ─────────────────────────────────────────────

/**
 * Helmet sets security-related HTTP headers automatically.
 *
 * crossOriginResourcePolicy is configured to allow Cloudinary images.
 *
 * Content Security Policy is disabled during development so that
 * Swagger UI and other development resources can work correctly.
 */

app.use(
  helmet({
    crossOriginResourcePolicy: {
      policy: 'cross-origin',
    },

    contentSecurityPolicy: config.server.isProd
      ? undefined
      : false,
  })
);

// ─── 2. CORS ──────────────────────────────────────────────────────────────────

/**
 * Allowed origins are built from environment variables:
 *
 * CLIENT_URL
 *     Primary frontend URL.
 *
 * ADDITIONAL_ORIGINS
 *     Comma-separated additional origins such as staging or mobile clients.
 *
 * Production:
 *     Only explicitly configured origins are accepted.
 *
 * Development:
 *     Explicitly configured origins are accepted, plus localhost / 127.0.0.1
 *     origins used by Flutter Web development.
 *
 * Example Flutter Web development origin:
 *
 *     http://localhost:56862
 *     http://localhost:54321
 *     http://127.0.0.1:5500
 *
 * We do NOT use origin: '*', because credentials: true requires
 * an explicit origin.
 */

const buildAllowedOrigins = () => {
  const origins = new Set();

  if (config.server.clientUrl) {
    origins.add(config.server.clientUrl);
  }

  config.server.allowedOrigins.forEach((origin) => {
    origins.add(origin);
  });

  return [...origins];
};

const allowedOrigins = buildAllowedOrigins();

const corsOptions = {
  origin: (origin, callback) => {
    // ─────────────────────────────────────────────────────────────────────
    // Requests without an Origin header
    //
    // Examples:
    // - Postman
    // - Server-to-server requests
    // - Health checks
    // ─────────────────────────────────────────────────────────────────────

    if (!origin) {
      return callback(null, true);
    }

    // ─────────────────────────────────────────────────────────────────────
    // Explicitly configured origins
    // ─────────────────────────────────────────────────────────────────────

    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    // ─────────────────────────────────────────────────────────────────────
    // Flutter Web development
    //
    // Flutter Web normally runs on a dynamically assigned localhost port.
    //
    // Example:
    //     http://localhost:56862
    //
    // The port can change every time Flutter starts.
    //
    // This exception is allowed ONLY when the backend is running
    // in development mode.
    // ─────────────────────────────────────────────────────────────────────

    if (
      !config.server.isProd &&
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
    ) {
      return callback(null, true);
    }

    // ─────────────────────────────────────────────────────────────────────
    // Reject everything else
    // ─────────────────────────────────────────────────────────────────────

    return callback(
      new ApiError(
        HTTP_STATUS.FORBIDDEN,
        'CORS: Origin not allowed.'
      )
    );
  },

  credentials: true,

  methods: [
    'GET',
    'POST',
    'PUT',
    'PATCH',
    'DELETE',
    'OPTIONS',
  ],

  allowedHeaders: [
    'Content-Type',
    'Authorization',
  ],

  exposedHeaders: [
    'RateLimit-Limit',
    'RateLimit-Remaining',
    'RateLimit-Reset',
  ],

  maxAge: 86400,
};

app.use(cors(corsOptions));

// Handle browser preflight OPTIONS requests.
app.options('*', cors(corsOptions));

// ─── 3. Request Logger ────────────────────────────────────────────────────────

app.use(morganMiddleware);

// ─── 4. Body Parsers ─────────────────────────────────────────────────────────

/**
 * Request size limits help prevent:
 *   - Large payload attacks
 *   - Memory exhaustion
 *   - Oversized JSON/form requests
 */

app.use(
  express.json({
    limit: '10kb',
  })
);

app.use(
  express.urlencoded({
    extended: true,
    limit: '10kb',
  })
);

// ─── 5. Cookie Parser ─────────────────────────────────────────────────────────

app.use(cookieParser());

// ─── 6. Input Sanitization ───────────────────────────────────────────────────
// XSS sanitization for all string fields in req.body/query/params.
// NoSQL injection middleware removed — parameterized pg queries are immune.

app.use(xssClean);

// ─── 7. HTTP Parameter Pollution Protection ───────────────────────────────────

/**
 * HPP prevents attacks such as:
 *
 * GET /api?role=ADMIN&role=FARMER
 *
 * Without HPP:
 *     req.query.role = ['ADMIN', 'FARMER']
 *
 * The following parameters are intentionally allowed to contain arrays.
 */

app.use(
  hpp({
    whitelist: [
      'status',
      'roles',
      'types',
    ],
  })
);

// ─── 8. Global Rate Limiter ───────────────────────────────────────────────────

app.use(globalLimiter);

// ─── 9. Health Check ─────────────────────────────────────────────────────────

/**
 * GET /health
 *
 * Liveness probe.
 *
 * Returns 200 as long as the Node process is running.
 * It does not check database connectivity.
 */

app.get('/health', (_req, res) => {
  res.status(HTTP_STATUS.OK).json({
    success: true,
    status: 'healthy',
    service: 'AgriMove API',
    version: 'v1',
    timestamp: new Date().toISOString(),
    uptime: Math.floor(process.uptime()),
    environment: config.server.nodeEnv,
  });
});

// ─── 10. Readiness Check ──────────────────────────────────────────────────────

/**
 * GET /ready
 *
 * Readiness probe — checks PostgreSQL connectivity with a lightweight query.
 *
 * Returns:
 *   200 → application ready (PostgreSQL reachable)
 *   503 → application not ready
 */

app.get('/ready', async (_req, res) => {
  const { pgPool } = require('./config/postgres');
  try {
    await pgPool.query('SELECT 1');
    return res.status(HTTP_STATUS.OK).json({
      success:   true,
      status:    'ready',
      database:  'connected',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return res.status(HTTP_STATUS.SERVICE_UNAVAILABLE).json({
      success:   false,
      status:    'not ready',
      database:  'disconnected',
      error:     err.message,
      timestamp: new Date().toISOString(),
    });
  }
});

// ─── 11. API Routes ───────────────────────────────────────────────────────────

app.use('/api/v1', apiRoutes);

// ─── 12. 404 Handler — Unmatched Routes ───────────────────────────────────────

/**
 * Any request that doesn't match a registered route reaches this handler.
 *
 * It must be registered after all API routes.
 */

app.use((req, _res, next) => {
  next(
    new ApiError(
      HTTP_STATUS.NOT_FOUND,
      `Route not found: ${req.method} ${req.originalUrl}`
    )
  );
});

// ─── 13. Global Error Handler ─────────────────────────────────────────────────

/**
 * MUST be the final middleware.
 *
 * Express recognizes this as an error-handling middleware because it
 * has four parameters:
 *
 *     (err, req, res, next)
 */

app.use(errorHandler);

module.exports = app;