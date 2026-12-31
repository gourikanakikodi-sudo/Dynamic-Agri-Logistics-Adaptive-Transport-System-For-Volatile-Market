'use strict';

/**
 * Rate Limiting Middleware
 *
 * Two rate limiters:
 *
 *   1. globalLimiter  → Applied to ALL routes
 *      100 requests per 15 minutes per IP.
 *      Protects against general abuse and scraping.
 *
 *   2. authLimiter    → Applied ONLY to auth routes (login, register, OTP)
 *      10 requests per 15 minutes per IP.
 *      Protects against brute-force credential attacks.
 *      Much stricter than global — auth endpoints are the highest risk target.
 *
 * Why per-IP limiting?
 *   Simple and effective for an academic project. Production systems would
 *   use per-user limiting (after auth) + distributed Redis store (for multi-instance).
 *
 * standardHeaders: true  → Sends RateLimit-* headers (RFC 6585 standard)
 * legacyHeaders: false   → Disables X-RateLimit-* (deprecated)
 */

const rateLimit = require('express-rate-limit');
const config = require('../config/env');
const { HTTP_STATUS } = require('../constants/httpStatus.constants');

// ─── Response formatter (matches ApiError shape) ───────────────────────────────
const rateLimitHandler = (limiterName) => (req, res) => {
  // Keep the source of each 429 visible in server logs without logging request data.
  require('../config/logger').warn(`Rate limit exceeded: ${limiterName} ${req.method} ${req.originalUrl}`);
  res.status(HTTP_STATUS.TOO_MANY_REQUESTS).json({
    success:    false,
    statusCode: HTTP_STATUS.TOO_MANY_REQUESTS,
    message:    'Too many requests. Please slow down and try again later.',
    errors:     [],
    timestamp:  new Date().toISOString(),
  });
};

// Development/demo limits accommodate role switching and dashboard refreshes.
// Production always retains the configured strict limits (100 global / 10 auth
// requests per window by default), regardless of demo environment variables.
const isProduction = config.server.isProd;
const globalMax = isProduction ? config.rateLimit.max : config.rateLimit.devMax;
const authMax = isProduction ? config.rateLimit.authMax : config.rateLimit.devAuthMax;

// ─── Global rate limiter ──────────────────────────────────────────────────────
const globalLimiter = rateLimit({
  windowMs:       config.rateLimit.windowMs,  // 15 minutes
  max:            globalMax,
  standardHeaders: true,
  legacyHeaders:  false,
  handler:        rateLimitHandler('global'),
  // Skip rate limiting in test environment
  skip: () => process.env.NODE_ENV === 'test',
});

// ─── Auth route rate limiter ──────────────────────────────────────────────────
const authLimiter = rateLimit({
  windowMs:        config.rateLimit.windowMs, // 15 minutes
  max:             authMax,
  standardHeaders: true,
  legacyHeaders:   false,
  handler:         rateLimitHandler('auth'),
  skip: () => process.env.NODE_ENV === 'test',
  // Customise key to include the route path, preventing one endpoint's
  // limit from consuming another endpoint's quota
  keyGenerator: (req) => `${req.ip}:${req.path}`,
});

module.exports = { globalLimiter, authLimiter };
