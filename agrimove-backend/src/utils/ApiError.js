'use strict';

/**
 * ApiError — Custom Operational Error Class
 *
 * Why extend Error?
 *   Express's global error handler checks `err instanceof ApiError` to
 *   distinguish our intentional errors (404, 401, 422) from unexpected
 *   programmer errors (TypeError, ReferenceError). Different handling applies.
 *
 * isOperational flag:
 *   true  → We threw this intentionally. Send clean JSON to client.
 *   false → Unexpected crash. Log full stack, send generic 500.
 */
class ApiError extends Error {
  /**
   * @param {number} statusCode  - HTTP status code (400, 401, 403, 404, 409, 422, 500)
   * @param {string} message     - Human-readable error message
   * @param {Array}  errors      - Optional array of field-level validation errors
   * @param {string} stack       - Optional stack trace override
   */
  constructor(statusCode, message, errors = [], stack = '') {
    super(message);

    this.statusCode = statusCode;
    this.message = message;
    this.success = false;
    this.errors = errors;
    this.isOperational = true; // Marks as a known, intentional error

    if (stack) {
      this.stack = stack;
    } else {
      // Captures the call site where the error was thrown, not inside this constructor
      Error.captureStackTrace(this, this.constructor);
    }
  }
}

module.exports = ApiError;
