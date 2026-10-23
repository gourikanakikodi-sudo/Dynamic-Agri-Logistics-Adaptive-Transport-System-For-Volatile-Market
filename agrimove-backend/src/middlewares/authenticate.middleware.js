'use strict';

/**
 * Authentication Middleware — PostgreSQL implementation (Step 5C)
 *
 * Verifies the JWT access token on every protected route.
 * On success: attaches the full user record to req.user.
 * On failure: throws ApiError → global error handler returns 401.
 *
 * Behaviour is identical to the previous Mongoose version — only the
 * DB lookup is replaced with UserRepository.findById().
 */

const { verifyToken } = require('../utils/generateTokens');
const UserRepo        = require('../db/repositories/user.repository');
const ApiError        = require('../utils/ApiError');
const asyncHandler    = require('../utils/asyncHandler');
const { HTTP_STATUS } = require('../constants/httpStatus.constants');

const authenticate = asyncHandler(async (req, _res, next) => {
  // ── 1. Extract token ──────────────────────────────────────────────────────
  let token;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  } else if (req.cookies && req.cookies.accessToken) {
    token = req.cookies.accessToken;
  }

  if (!token) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Access denied. No token provided. Please log in.');
  }

  // ── 2. Verify token signature and expiry ──────────────────────────────────
  const decoded = verifyToken(token, 'access');

  // ── 3. Fetch live user from PostgreSQL ────────────────────────────────────
  // Fetches only the columns needed for authorization — no secrets loaded.
  const user = await UserRepo.findById(decoded.sub);

  if (!user) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'The account associated with this token no longer exists.');
  }

  // ── 4. Account status checks ──────────────────────────────────────────────
  if (user.status === 'SUSPENDED') {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Your account has been suspended. Please contact support.');
  }
  if (user.status === 'INACTIVE') {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Your account is inactive. Please contact support.');
  }
  if (!user.isEmailVerified) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Please verify your email address before accessing this resource.');
  }

  // ── 5. Attach user to request ─────────────────────────────────────────────
  // user is already a plain object (rowToUser output) — no .lean() needed.
  req.user = user;
  next();
});

module.exports = authenticate;
