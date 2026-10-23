'use strict';

/**
 * safeUser — Single authoritative safe-user serializer
 *
 * Works with BOTH Mongoose documents and lean/plain objects.
 * Strips every authentication and security-internal field that must
 * never appear in an API response.
 *
 * Call this instead of:
 *   - user.toSafeObject()           (Mongoose doc only)
 *   - { ...user } + manual deletes  (easy to miss new fields)
 *   - SAFE_SELECT                   (projection, not serialization)
 *
 * Fields stripped:
 *   password                    — bcrypt hash
 *   refreshTokens               — session token hashes
 *   emailVerificationOTP        — OTP hash
 *   emailVerificationOTPExpiry  — OTP expiry
 *   passwordResetOTP            — OTP hash
 *   passwordResetOTPExpiry      — OTP expiry
 *   emailOTPAttempts            — brute-force counter
 *   passwordOTPAttempts         — brute-force counter
 *   otpLockedUntil              — lock timestamp
 *
 * @param {object} user - Mongoose document OR lean/plain object
 * @returns {object} Safe plain object suitable for API responses
 */
const SENSITIVE_FIELDS = Object.freeze([
  'password',
  'refreshTokens',
  'emailVerificationOTP',
  'emailVerificationOTPExpiry',
  'passwordResetOTP',
  'passwordResetOTPExpiry',
  'emailOTPAttempts',
  'passwordOTPAttempts',
  'otpLockedUntil',
]);

const toSafeUser = (user) => {
  // Handle Mongoose documents — convert to plain object first
  const obj = (user && typeof user.toObject === 'function') ? user.toObject() : { ...user };

  for (const field of SENSITIVE_FIELDS) {
    delete obj[field];
  }

  return obj;
};

module.exports = { toSafeUser, SENSITIVE_FIELDS };
