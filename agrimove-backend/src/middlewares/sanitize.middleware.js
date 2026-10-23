'use strict';

/**
 * Input Sanitization Middleware
 *
 * Two-layer sanitization applied to every request:
 *
 *   1. mongoSanitize  → Strips $ and . from req.body, req.params, req.query
 *      Prevents NoSQL injection: { "email": { "$gt": "" } }
 *      Without this, an attacker can bypass authentication with operator injection.
 *
 *   2. xssClean       → Custom middleware using the 'xss' library
 *      Escapes HTML special characters in string fields.
 *      Prevents stored XSS: if user stores <script>alert(1)</script> in their name,
 *      it is escaped to &lt;script&gt; before being saved.
 *
 * Why not use the 'xss-clean' npm package?
 *   xss-clean is unmaintained (last update 2020). The 'xss' library is actively
 *   maintained and provides the same protection with a manual implementation.
 *
 * Note: Sanitization is the last line of defence.
 *   The primary defence is Zod schema validation (type enforcement + whitelisting).
 *   Sanitization handles any values that slip through unexpected paths.
 */

const mongoSanitize = require('express-mongo-sanitize');
const xss = require('xss');

// ─── MongoDB injection protection ─────────────────────────────────────────────
const mongoSanitizeMiddleware = mongoSanitize({
  replaceWith: '_', // Replace prohibited characters with underscore instead of removing
  onSanitize: ({ req, key }) => {
    // Log sanitization events — these are potential attack attempts
    const logger = require('../config/logger');
    logger.warn(`[SECURITY] MongoDB injection attempt sanitized | IP: ${req.ip} | Field: ${key}`);
  },
});

// ─── XSS protection ───────────────────────────────────────────────────────────

/**
 * Recursively sanitizes all string values in an object.
 * Handles nested objects and arrays.
 */
const sanitizeObject = (obj) => {
  if (typeof obj === 'string') {
    return xss(obj);
  }
  if (Array.isArray(obj)) {
    return obj.map(sanitizeObject);
  }
  if (obj !== null && typeof obj === 'object') {
    const sanitized = {};
    for (const key of Object.keys(obj)) {
      sanitized[key] = sanitizeObject(obj[key]);
    }
    return sanitized;
  }
  return obj; // Numbers, booleans, null — no sanitization needed
};

const xssClean = (req, _res, next) => {
  if (req.body)   { req.body   = sanitizeObject(req.body);   }
  if (req.query)  { req.query  = sanitizeObject(req.query);  }
  if (req.params) { req.params = sanitizeObject(req.params); }
  next();
};

module.exports = { mongoSanitizeMiddleware, xssClean };
