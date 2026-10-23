'use strict';

/**
 * OTP Generator Utility
 *
 * Generates cryptographically secure OTPs using Node's built-in crypto module.
 * Why crypto.randomInt over Math.random()?
 *   Math.random() is not cryptographically secure — it uses a predictable
 *   pseudo-random algorithm. An attacker who knows the seed could predict OTPs.
 *   crypto.randomInt() uses the OS entropy source, making it unpredictable.
 *
 * OTP lifecycle:
 *   1. generateOTP() → plain OTP (sent to user via email)
 *   2. hashOTP(otp)  → bcrypt hash (stored in DB — never the plain OTP)
 *   3. verifyOTP(plain, hash) → bcrypt.compare (used during verification)
 *
 * Why hash OTPs?
 *   If the DB is compromised, an attacker should not be able to extract OTPs
 *   and use them. bcrypt hashing ensures OTPs at rest are useless.
 */

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const config = require('../config/env');

const OTP_LENGTH = 6;
const OTP_MIN = 100000; // 6-digit minimum
const OTP_MAX = 999999; // 6-digit maximum

/**
 * Generates a 6-digit cryptographically secure numeric OTP.
 * @returns {string} 6-digit OTP string (zero-padded)
 */
const generateOTP = () => {
  // crypto.randomInt(min, max) — max is exclusive, so use 1000000
  const otp = crypto.randomInt(OTP_MIN, OTP_MAX + 1);
  return otp.toString().padStart(OTP_LENGTH, '0');
};

/**
 * Hashes an OTP using bcrypt for secure storage.
 * @param {string} otp - Plain OTP to hash
 * @returns {Promise<string>} bcrypt hash
 */
const hashOTP = async (otp) => {
  // Use lower salt rounds for OTPs (4) vs passwords (12).
  // OTPs are short-lived (10 min) and high-throughput operations.
  // Security is still adequate — brute-forcing bcrypt at any salt round
  // within a 10-minute window is infeasible.
  return bcrypt.hash(otp, 4);
};

/**
 * Verifies a plain OTP against its stored bcrypt hash.
 * @param {string} plainOTP   - OTP submitted by user
 * @param {string} hashedOTP  - Hash stored in DB
 * @returns {Promise<boolean>}
 */
const verifyOTP = async (plainOTP, hashedOTP) => {
  return bcrypt.compare(plainOTP, hashedOTP);
};

/**
 * Calculates the OTP expiry date (now + N minutes).
 * @returns {Date} Expiry timestamp
 */
const getOTPExpiry = () => {
  const expiryMs = config.otp.expiryMinutes * 60 * 1000;
  return new Date(Date.now() + expiryMs);
};

/**
 * Checks if an OTP expiry date has passed.
 * @param {Date} expiryDate
 * @returns {boolean} true if expired
 */
const isOTPExpired = (expiryDate) => {
  return !expiryDate || new Date() > new Date(expiryDate);
};

module.exports = { generateOTP, hashOTP, verifyOTP, getOTPExpiry, isOTPExpired };
