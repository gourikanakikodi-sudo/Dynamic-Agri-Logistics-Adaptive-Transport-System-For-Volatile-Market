'use strict';

/**
 * Global Error Handler Middleware
 *
 * This is the LAST middleware registered in app.js.
 * It catches every error forwarded via next(err) from any route or middleware.
 *
 * Error classification:
 *   1. ApiError (isOperational: true)  → Our intentional errors. Send as-is.
 *   2. Mongoose ValidationError        → Map to 400 with field-level details.
 *   3. Mongoose CastError              → Invalid ObjectId → 404.
 *   4. Mongoose Duplicate Key (11000)  → Conflict → 409.
 *   5. JWT Errors                      → Unauthorized → 401.
 *   6. Multer Errors                   → Bad request → 400.
 *   7. Unknown errors                  → Log fully, send generic 500.
 */

const ApiError = require('../utils/ApiError');
const logger = require('../config/logger');
const config = require('../config/env');

// ─── Legacy error mappers (kept for defensive coverage) ─────────────────────
// These were Mongoose-specific error types. Mongoose has been removed;
// these branches are dead code but harmless to keep as a safety net.

const handleValidationError = (err) => {
  const errors = Object.values(err.errors).map((e) => ({
    field: e.path,
    message: e.message,
  }));
  return new ApiError(400, 'Validation failed', errors);
};

const handleCastError = (err) => {
  return new ApiError(404, `Invalid value for field: ${err.path}`);
};

const handleDuplicateKeyError = (err) => {
  const field = Object.keys(err.keyValue)[0];
  const value = err.keyValue[field];
  return new ApiError(409, `${field} '${value}' is already registered`);
};

// ─── JWT error mappers ─────────────────────────────────────────────────────────

const handleJWTError = () =>
  new ApiError(401, 'Invalid token. Please log in again.');

const handleJWTExpiredError = () =>
  new ApiError(401, 'Your session has expired. Please log in again.');

// ─── PostgreSQL error mappers ──────────────────────────────────────────────────

/**
 * PG error code 22P02 — invalid_text_representation
 * Thrown when a non-UUID string is passed to a UUID column (e.g. /crops/bad-id).
 * Map to 400 Bad Request rather than letting it surface as 500.
 */
const handlePgInvalidUuid = () =>
  new ApiError(400, 'Invalid ID format. A valid UUID is required.');

// ─── Multer error mapper ───────────────────────────────────────────────────────

const handleMulterError = (err) => {
  if (err.code === 'LIMIT_FILE_SIZE') {
    return new ApiError(400, 'File too large. Maximum size is 5MB.');
  }
  if (err.code === 'LIMIT_UNEXPECTED_FILE') {
    return new ApiError(400, 'Unexpected file field.');
  }
  return new ApiError(400, err.message);
};

// ─── Global error handler ─────────────────────────────────────────────────────

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  let error = err;

  // Map known error types to ApiError instances
  if (err.name === 'ValidationError') {
    error = handleValidationError(err);
  } else if (err.name === 'CastError') {
    error = handleCastError(err);
  } else if (err.code === 11000) {
    error = handleDuplicateKeyError(err);
  } else if (err.name === 'JsonWebTokenError') {
    error = handleJWTError();
  } else if (err.name === 'TokenExpiredError') {
    error = handleJWTExpiredError();
  } else if (err.name === 'MulterError') {
    error = handleMulterError(err);
  } else if (err.code === '22P02') {
    // PostgreSQL: invalid UUID / type mismatch → 400
    error = handlePgInvalidUuid();
  }

  // Log the error
  if (!error.isOperational) {
    logger.error('UNHANDLED ERROR', {
      requestId: req.requestId,
      message:   err.message,
      stack:     err.stack,
      url:       req.originalUrl,
      method:    req.method,
      ip:        req.ip,
    });
  } else {
    logger.warn(`[${error.statusCode}] ${error.message} — ${req.method} ${req.originalUrl}`, {
      requestId: req.requestId,
    });
  }

  // Send response
  res.status(error.statusCode || 500).json({
    success:    false,
    statusCode: error.statusCode || 500,
    requestId:  req.requestId,  // Always include for client support tracing
    message:    error.isOperational ? error.message : 'Something went wrong. Please try again later.',
    errors:     error.errors || [],
    // Stack trace only in development — never expose internals in production
    ...(config.server.isDev && { stack: err.stack }),
    timestamp: new Date().toISOString(),
  });
};

module.exports = errorHandler;
