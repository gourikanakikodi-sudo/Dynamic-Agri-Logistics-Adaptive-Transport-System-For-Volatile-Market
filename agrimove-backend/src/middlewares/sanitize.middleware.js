'use strict';

/**
 * Input Sanitization Middleware
 *
 * XSS sanitization applied to every request body, query, and params.
 * Uses the actively maintained 'xss' library to escape HTML special characters
 * in all string fields before they reach route handlers.
 *
 * Example: a user submitting fullName = '<script>alert(1)</script>'
 * will have it stored as '&lt;script&gt;alert(1)&lt;/script&gt;'.
 *
 * NoSQL injection protection (express-mongo-sanitize) has been removed:
 *   - PostgreSQL uses parameterized queries exclusively, so $ and . in input
 *     values pose no SQL injection risk.
 *   - Zod validators at route boundaries provide additional type-safety.
 *   - Keeping the mongo-sanitize middleware would strip valid field names
 *     (e.g. JSON keys containing dots) from legitimate payloads.
 */

const xss = require('xss');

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

module.exports = { xssClean };
