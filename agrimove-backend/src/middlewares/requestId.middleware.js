'use strict';

/**
 * Request Correlation ID Middleware
 *
 * Assigns a unique ID to every incoming request.
 * This ID is:
 *   - Set in req.requestId
 *   - Echoed back in the X-Request-Id response header
 *   - Included in every log line for that request (via Morgan token)
 *   - Included in error responses so clients can reference it with support
 *
 * Why correlation IDs?
 *   In production, multiple requests run concurrently. Without an ID, log lines
 *   from different requests are interleaved and impossible to trace. With an ID,
 *   you can grep logs for a single request's full lifecycle.
 *
 * Format: agrimove-<timestamp>-<random hex>
 * Example: agrimove-1786900000000-a3f2c1
 */

const crypto = require('crypto');

const requestId = (req, res, next) => {
  // Accept X-Request-Id from upstream proxy (load balancer, API gateway)
  // so traces can span multiple services. Fall back to generating one.
  const existingId = req.headers['x-request-id'];

  req.requestId = existingId && /^[\w-]{8,64}$/.test(existingId)
    ? existingId
    : `agrimove-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

  // Echo the ID in the response so clients can reference it
  res.setHeader('X-Request-Id', req.requestId);

  next();
};

module.exports = requestId;
