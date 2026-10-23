'use strict';

/**
 * JWT Token Utilities
 *
 * Token Architecture:
 *
 *   Access Token (short-lived: 15 minutes)
 *     → Sent in Authorization header: "Bearer <token>"
 *     → Contains: userId, role, email
 *     → Stateless — no DB lookup required for verification
 *     → Stored in memory on the client (NOT localStorage — XSS risk)
 *
 *   Refresh Token (long-lived: 7 days)
 *     → Sent as HttpOnly Secure cookie — not accessible via JavaScript
 *     → Contains: userId only (minimal payload)
 *     → Stateful — hashed copy stored in user.refreshTokens[]
 *     → On use: old token is invalidated, new pair issued (rotation)
 *     → Rotation prevents refresh token theft: if a stolen token is used,
 *       the legitimate user's next refresh will fail (token already rotated),
 *       triggering a forced re-login.
 *
 * Why two tokens?
 *   A single long-lived JWT cannot be invalidated before expiry (stateless).
 *   Short access tokens + server-tracked refresh tokens give us the best of
 *   both worlds: low DB load (access token requires no lookup) + revocability
 *   (refresh token is in the DB and can be deleted to force logout).
 */

const jwt = require('jsonwebtoken');
const config = require('../config/env');

// ─── Access Token ─────────────────────────────────────────────────────────────

/**
 * Generates a signed JWT access token.
 * @param {{ _id: string, role: string, email: string }} user
 * @returns {string} Signed JWT
 */
const generateAccessToken = (user) => {
  const payload = {
    sub:   user._id.toString(), // 'sub' (subject) is the JWT standard claim for user ID
    role:  user.role,
    email: user.email,
    type:  'access',
  };

  return jwt.sign(payload, config.jwt.accessSecret, {
    expiresIn: config.jwt.accessExpiresIn,
    issuer:    'agrimove-api',
    audience:  'agrimove-client',
  });
};

// ─── Refresh Token ────────────────────────────────────────────────────────────

/**
 * Generates a signed JWT refresh token.
 * Minimal payload — only userId. Role/email are fetched fresh from DB on refresh.
 * @param {{ _id: string }} user
 * @returns {string} Signed JWT
 */
const generateRefreshToken = (user) => {
  const payload = {
    sub:  user._id.toString(),
    type: 'refresh',
  };

  return jwt.sign(payload, config.jwt.refreshSecret, {
    expiresIn: config.jwt.refreshExpiresIn,
    issuer:    'agrimove-api',
    audience:  'agrimove-client',
  });
};

// ─── Generate Both Tokens ─────────────────────────────────────────────────────

/**
 * Convenience function — generates both access and refresh tokens in one call.
 * Used during login and token refresh.
 * @param {object} user - Mongoose user document
 * @returns {{ accessToken: string, refreshToken: string }}
 */
const generateTokenPair = (user) => ({
  accessToken:  generateAccessToken(user),
  refreshToken: generateRefreshToken(user),
});

// ─── Verify Token ─────────────────────────────────────────────────────────────

/**
 * Verifies a JWT token and returns the decoded payload.
 * Throws JsonWebTokenError or TokenExpiredError on failure —
 * these are caught and mapped by the global error handler.
 *
 * @param {string} token
 * @param {'access'|'refresh'} type
 * @returns {object} Decoded JWT payload
 */
const verifyToken = (token, type = 'access') => {
  const secret = type === 'access' ? config.jwt.accessSecret : config.jwt.refreshSecret;

  const decoded = jwt.verify(token, secret, {
    issuer:   'agrimove-api',
    audience: 'agrimove-client',
  });

  // Guard: ensure token type matches what we expect
  // Prevents using a refresh token where an access token is required
  if (decoded.type !== type) {
    const err = new Error('Invalid token type');
    err.name = 'JsonWebTokenError';
    throw err;
  }

  return decoded;
};

// ─── Cookie Options ───────────────────────────────────────────────────────────

/**
 * Standard options for the refresh token HttpOnly cookie.
 * Uses config.server.isProd (from env.js) rather than reading process.env directly.
 * This ensures the cookie's `secure` flag is consistent with the central config.
 */
const buildCookieOptions = () => {
  const config = require('../config/env');
  return Object.freeze({
    httpOnly: true,
    secure:   config.server.isProd,
    sameSite: 'strict',
    maxAge:   7 * 24 * 60 * 60 * 1000,
    path:     '/api/v1/auth',
  });
};

const buildClearCookieOptions = () => {
  const config = require('../config/env');
  return Object.freeze({
    httpOnly: true,
    secure:   config.server.isProd,
    sameSite: 'strict',
    path:     '/api/v1/auth',
  });
};

// Evaluated at call time (not module load time) so config is fully loaded.
// All callers use these getters rather than the old frozen constants.
const REFRESH_COOKIE_OPTIONS = buildCookieOptions();
const CLEAR_COOKIE_OPTIONS   = buildClearCookieOptions();

module.exports = {
  generateAccessToken,
  generateRefreshToken,
  generateTokenPair,
  verifyToken,
  REFRESH_COOKIE_OPTIONS,
  CLEAR_COOKIE_OPTIONS,
};
