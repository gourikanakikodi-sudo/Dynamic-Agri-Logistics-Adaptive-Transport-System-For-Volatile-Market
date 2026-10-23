'use strict';

/**
 * ApiResponse — Standard Success Response Wrapper
 *
 * Every successful API response in AgriMove follows this exact envelope.
 * Controllers call res.status(code).json(new ApiResponse(...)) — never
 * construct raw JSON objects. This enforces a consistent shape that the
 * frontend Redux RTK Query layer can rely on unconditionally.
 *
 * Shape:
 * {
 *   success:    true,
 *   statusCode: 200,
 *   message:    "Shipments fetched successfully",
 *   data:       { ... },
 *   timestamp:  "2025-08-05T10:30:00.000Z"
 * }
 */
class ApiResponse {
  /**
   * @param {number} statusCode  - HTTP status code (200, 201, 204 etc.)
   * @param {string} message     - Human-readable success message
   * @param {*}      data        - Response payload (object, array, or null)
   */
  constructor(statusCode, message, data = null) {
    this.success = true;
    this.statusCode = statusCode;
    this.message = message;
    this.data = data;
    this.timestamp = new Date().toISOString();
  }
}

module.exports = ApiResponse;
