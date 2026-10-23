'use strict';

/**
 * Auth Service — PostgreSQL implementation (Step 5C)
 *
 * All authentication business logic is preserved exactly.
 * MongoDB/Mongoose User model replaced with UserRepository (parameterized SQL).
 *
 * Methods:
 *   register()          → Create account, send verification OTP
 *   verifyEmail()       → Verify OTP, activate account, send welcome email
 *   resendOTP()         → Regenerate and resend verification OTP
 *   login()             → Validate credentials, issue token pair
 *   refreshTokens()     → Rotate refresh token, issue new token pair
 *   logout()            → Invalidate single session refresh token
 *   logoutAll()         → Invalidate all refresh tokens (all devices)
 *   getCurrentUser()    → Return sanitized current user document
 *   forgotPassword()    → Generate and send password reset OTP
 *   resetPassword()     → Verify OTP, update password, invalidate all tokens
 *   changePassword()    → Verify current password, update to new password
 */

const bcrypt   = require('bcryptjs');
const UserRepo = require('../../db/repositories/user.repository');
const ApiError = require('../../utils/ApiError');
const { HTTP_STATUS }  = require('../../constants/httpStatus.constants');
const { generateTokenPair, verifyToken } = require('../../utils/generateTokens');
const { generateOTP, hashOTP, verifyOTP, getOTPExpiry, isOTPExpired } = require('../../utils/generateOTP');
const {
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendWelcomeEmail,
} = require('../../utils/sendEmail');
const logger = require('../../config/logger');
const config  = require('../../config/env');

// ─── OTP helpers ──────────────────────────────────────────────────────────────

const isOTPLocked = (otpLockedUntil) =>
  otpLockedUntil !== null &&
  otpLockedUntil !== undefined &&
  new Date() < new Date(otpLockedUntil);

// ─── register ─────────────────────────────────────────────────────────────────

const register = async ({ fullName, email, phone, password, role }) => {
  // ── Duplicate checks ────────────────────────────────────────────────────────
  const existingByEmail = await UserRepo.findByEmail(email, { withOTP: true });
  if (existingByEmail) {
    if (existingByEmail.isEmailVerified) {
      throw new ApiError(HTTP_STATUS.CONFLICT, 'An account with this email already exists.');
    }

    const otp       = generateOTP();
    const hashedOTP = await hashOTP(otp);
    await UserRepo.setEmailOTP(existingByEmail._id, {
      otpHash:   hashedOTP,
      otpExpiry: getOTPExpiry(),
    });

    const emailResult = await sendVerificationEmail(email, existingByEmail.fullName, otp);
    if (!emailResult.success) {
      throw new ApiError(
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        'Account exists but we could not send a fresh verification code. Check SMTP configuration and try again.'
      );
    }

    logger.info(`Verification OTP refreshed for existing unverified user: ${email}`);
    return { user: existingByEmail.toSafeObject(), verificationEmailSent: true };
  }
  if (await UserRepo.existsByPhone(phone)) {
    throw new ApiError(HTTP_STATUS.CONFLICT, 'An account with this phone number already exists.');
  }

  // ── Hash password ────────────────────────────────────────────────────────────
  const passwordHash = await bcrypt.hash(password, config.bcrypt.saltRounds);

  // ── Generate OTP ─────────────────────────────────────────────────────────────
  const otp       = generateOTP();
  const hashedOTP = await hashOTP(otp);
  const otpExpiry = getOTPExpiry();

  // ── Persist ──────────────────────────────────────────────────────────────────
  const user = await UserRepo.create({
    fullName,
    email,
    phone,
    passwordHash,
    role,
    status:          'PENDING_VERIFICATION',
    isEmailVerified: false,
    emailOtpHash:    hashedOTP,
    emailOtpExpiry:  otpExpiry,
  });

  // ── Send verification email (fire-and-forget) ─────────────────────────────
  const emailResult = await sendVerificationEmail(email, fullName, otp);
  if (!emailResult.success) {
    throw new ApiError(
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      'Account created but verification email could not be sent. Check SMTP configuration and request a new OTP.'
    );
  }

  logger.info(`New user registered: ${email} | Role: ${role}`);
  return { user: user.toSafeObject(), verificationEmailSent: true };
};

// ─── verifyEmail ──────────────────────────────────────────────────────────────

const verifyEmail = async ({ email, otp }) => {
  const user = await UserRepo.findByEmail(email, { withOTP: true });

  if (!user) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Verification failed. Please check your code and try again.');
  }
  if (user.isEmailVerified) {
    throw new ApiError(HTTP_STATUS.CONFLICT, 'This email address has already been verified.');
  }

  // OTP lock check
  if (isOTPLocked(user.otpLockedUntil)) {
    const remainingMs  = new Date(user.otpLockedUntil) - new Date();
    const remainingMin = Math.ceil(remainingMs / 60000);
    logger.warn(`[SECURITY] OTP verification blocked — account locked | user: ${user._id} | remaining: ${remainingMin}m`);
    throw new ApiError(
      HTTP_STATUS.TOO_MANY_REQUESTS,
      `Too many failed attempts. Please wait ${remainingMin} minute(s) before trying again.`
    );
  }

  if (!user.emailVerificationOTP) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'No pending verification code found. Please request a new one.');
  }
  if (isOTPExpired(user.emailVerificationOTPExpiry)) {
    throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY, 'Verification code has expired. Please request a new one.');
  }

  const isValid = await verifyOTP(otp, user.emailVerificationOTP);

  if (!isValid) {
    const newAttempts = await UserRepo.incrementOTPAttempts(user._id, 'email_otp_attempts');
    const maxAttempts = config.otp.maxAttempts;

    if (newAttempts >= maxAttempts) {
      logger.warn(`[SECURITY] OTP brute-force threshold reached — account locked | user: ${user._id}`);
      throw new ApiError(
        HTTP_STATUS.TOO_MANY_REQUESTS,
        `Too many failed attempts. Your account is temporarily locked for ${config.otp.lockMinutes} minute(s).`
      );
    }
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Invalid verification code. ${maxAttempts - newAttempts} attempt(s) remaining before temporary lockout.`
    );
  }

  // OTP valid — activate account
  const activatedUser = await UserRepo.activateAndLogin(user._id);

  // Issue token pair
  const { accessToken, refreshToken } = generateTokenPair(activatedUser);
  const hashedRefresh = await bcrypt.hash(refreshToken, 4);
  await UserRepo.addRefreshToken(activatedUser._id, hashedRefresh);

  sendWelcomeEmail(user.email, user.fullName, user.role).catch((err) => {
    logger.error(`Welcome email failed for ${email}: ${err.message}`);
  });

  logger.info(`Email verified and account activated: ${email}`);

  return {
    user:         activatedUser.toSafeObject(),
    accessToken,
    refreshToken,
  };
};

// ─── resendOTP ────────────────────────────────────────────────────────────────

const resendOTP = async ({ email }) => {
  const user = await UserRepo.findByEmail(email, { withOTP: true });

  if (!user) {return;} // Security: don't reveal whether email exists

  if (user.isEmailVerified) {
    throw new ApiError(HTTP_STATUS.CONFLICT, 'This email address has already been verified.');
  }

  // 1-minute cooldown
  if (user.emailVerificationOTP && !isOTPExpired(user.emailVerificationOTPExpiry)) {
    const issuedAt   = new Date(user.emailVerificationOTPExpiry).getTime()
                       - config.otp.expiryMinutes * 60 * 1000;
    const elapsed    = Date.now() - issuedAt;
    const COOLDOWN   = 60 * 1000;

    if (elapsed < COOLDOWN) {
      const remainingSec = Math.ceil((COOLDOWN - elapsed) / 1000);
      throw new ApiError(
        HTTP_STATUS.TOO_MANY_REQUESTS,
        `Please wait ${remainingSec} second(s) before requesting a new code.`
      );
    }
  }

  const otp       = generateOTP();
  const hashedOTP = await hashOTP(otp);

  await UserRepo.setEmailOTP(user._id, {
    otpHash:   hashedOTP,
    otpExpiry: getOTPExpiry(),
  });

  const emailResult = await sendVerificationEmail(email, user.fullName, otp);
  if (!emailResult.success) {
    throw new ApiError(
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      'Could not send verification code. Check SMTP configuration and try again.'
    );
  }

  logger.info(`OTP resent to: ${email}`);
};

// ─── login ────────────────────────────────────────────────────────────────────

const login = async ({ email, password }) => {
  const INVALID_CREDENTIALS_MSG = 'Invalid email or password.';

  const user = await UserRepo.findByEmail(email, { withPassword: true });

  if (!user) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, INVALID_CREDENTIALS_MSG);
  }

  if (user.status === 'SUSPENDED') {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Your account has been suspended. Please contact support.');
  }
  if (user.status === 'INACTIVE') {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Your account is inactive. Please contact support.');
  }

  const isPasswordValid = await user.comparePassword(password);
  if (!isPasswordValid) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, INVALID_CREDENTIALS_MSG);
  }

  if (!user.isEmailVerified) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      'Please verify your email address before logging in. Check your inbox for the OTP.'
    );
  }

  // Issue tokens
  const { accessToken, refreshToken } = generateTokenPair(user);
  const hashedRefresh = await bcrypt.hash(refreshToken, 4);

  await UserRepo.addRefreshToken(user._id, hashedRefresh);
  await UserRepo.recordLogin(user._id);

  logger.info(`User logged in: ${email} | Role: ${user.role}`);

  return {
    user:         user.toSafeObject(),
    accessToken,
    refreshToken,
  };
};

// ─── refreshTokens ────────────────────────────────────────────────────────────

const refreshTokens = async (incomingRefreshToken) => {
  if (!incomingRefreshToken) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Refresh token not provided.');
  }

  let decoded;
  try {
    decoded = verifyToken(incomingRefreshToken, 'refresh');
  } catch {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Invalid or expired refresh token. Please log in again.');
  }

  const user = await UserRepo.findById(decoded.sub);
  if (!user) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'User not found. Please log in again.');
  }

  // Find matching hash
  const tokenRows = await UserRepo.getRefreshTokens(user._id);
  let matchRow = null;
  for (const row of tokenRows) {
    const matches = await bcrypt.compare(incomingRefreshToken, row.token_hash);
    if (matches) { matchRow = row; break; }
  }

  if (!matchRow) {
    // Token reuse detected — clear all sessions
    logger.warn(`[SECURITY] Refresh token reuse detected for user ${user._id}. Clearing all sessions.`);
    await UserRepo.clearAllRefreshTokens(user._id);
    throw new ApiError(
      HTTP_STATUS.UNAUTHORIZED,
      'Session invalid. All active sessions have been terminated for security. Please log in again.'
    );
  }

  // Rotate: remove old, add new
  const { accessToken, refreshToken: newRefreshToken } = generateTokenPair(user);
  const newHashedRefresh = await bcrypt.hash(newRefreshToken, 4);

  await UserRepo.removeRefreshTokenById(matchRow.id);
  await UserRepo.addRefreshToken(user._id, newHashedRefresh);

  logger.info(`Tokens rotated for user: ${user._id}`);

  return { accessToken, refreshToken: newRefreshToken };
};

// ─── logout ───────────────────────────────────────────────────────────────────

const logout = async (userId, incomingRefreshToken) => {
  if (!incomingRefreshToken) {
    // No cookie — nothing to revoke, still succeeds
    logger.info(`User logged out (no cookie): ${userId}`);
    return;
  }

  const tokenRows = await UserRepo.getRefreshTokens(userId);
  for (const row of tokenRows) {
    const matches = await bcrypt.compare(incomingRefreshToken, row.token_hash);
    if (matches) {
      await UserRepo.removeRefreshTokenById(row.id);
      break;
    }
  }

  logger.info(`User logged out: ${userId}`);
};

// ─── logoutAll ────────────────────────────────────────────────────────────────

const logoutAll = async (userId) => {
  await UserRepo.clearAllRefreshTokens(userId);
  logger.info(`All sessions terminated for user: ${userId}`);
};

// ─── getCurrentUser ───────────────────────────────────────────────────────────

const getCurrentUser = (user) => {
  const { toSafeUser } = require('../../utils/safeUser');
  return toSafeUser(user);
};

// ─── forgotPassword ───────────────────────────────────────────────────────────

const forgotPassword = async ({ email }) => {
  const user = await UserRepo.findByEmail(email, { withPasswordOTP: true });

  // Return silently if not found or not verified — prevents email enumeration
  if (!user || !user.isEmailVerified) {return;}

  // Anti-spam: only allow new OTP if existing one has expired
  if (user.passwordResetOTP && !isOTPExpired(user.passwordResetOTPExpiry)) {
    const remainingMs  = new Date(user.passwordResetOTPExpiry) - new Date();
    const remainingMin = Math.ceil(remainingMs / 60000);
    throw new ApiError(
      HTTP_STATUS.TOO_MANY_REQUESTS,
      `A reset code was already sent. Please wait ${remainingMin} minute(s) before requesting a new one.`
    );
  }

  const otp       = generateOTP();
  const hashedOTP = await hashOTP(otp);

  await UserRepo.setPasswordResetOTP(user._id, {
    otpHash:   hashedOTP,
    otpExpiry: getOTPExpiry(),
  });

  const emailResult = await sendPasswordResetEmail(email, user.fullName, otp);
  if (!emailResult.success) {
    throw new ApiError(
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      'Could not send password reset code. Check SMTP configuration and try again.'
    );
  }

  logger.info(`Password reset OTP sent to: ${email}`);
};

// ─── resetPassword ────────────────────────────────────────────────────────────

const resetPassword = async ({ email, otp, newPassword }) => {
  const user = await UserRepo.findByEmail(email, { withPasswordOTP: true });

  if (!user) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Password reset failed. Please check your code and try again.');
  }
  if (!user.passwordResetOTP) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'No password reset was requested. Please start the process again.');
  }

  if (isOTPLocked(user.otpLockedUntil)) {
    const remainingMs  = new Date(user.otpLockedUntil) - new Date();
    const remainingMin = Math.ceil(remainingMs / 60000);
    logger.warn(`[SECURITY] Password reset OTP blocked — account locked | user: ${user._id} | remaining: ${remainingMin}m`);
    throw new ApiError(
      HTTP_STATUS.TOO_MANY_REQUESTS,
      `Too many failed attempts. Please wait ${remainingMin} minute(s) before trying again.`
    );
  }

  if (isOTPExpired(user.passwordResetOTPExpiry)) {
    throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY, 'Reset code has expired. Please request a new one.');
  }

  const isValid = await verifyOTP(otp, user.passwordResetOTP);

  if (!isValid) {
    const newAttempts = await UserRepo.incrementOTPAttempts(user._id, 'password_otp_attempts');
    const maxAttempts = config.otp.maxAttempts;

    if (newAttempts >= maxAttempts) {
      logger.warn(`[SECURITY] Password reset OTP brute-force threshold reached — account locked | user: ${user._id}`);
      throw new ApiError(
        HTTP_STATUS.TOO_MANY_REQUESTS,
        `Too many failed attempts. Your account is temporarily locked for ${config.otp.lockMinutes} minute(s).`
      );
    }
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Invalid reset code. ${maxAttempts - newAttempts} attempt(s) remaining before temporary lockout.`
    );
  }

  // Valid — update password, clear everything, revoke all sessions
  const newPasswordHash = await bcrypt.hash(newPassword, config.bcrypt.saltRounds);
  await UserRepo.setNewPassword(user._id, newPasswordHash);

  logger.info(`Password reset successful for: ${email}`);
};

// ─── changePassword ───────────────────────────────────────────────────────────

const changePassword = async (userId, { currentPassword, newPassword }) => {
  const user = await UserRepo.findById(userId, { withPassword: true });

  if (!user) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, 'User not found.');
  }

  const isCurrentValid = await user.comparePassword(currentPassword);
  if (!isCurrentValid) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Current password is incorrect.');
  }

  const newPasswordHash = await bcrypt.hash(newPassword, config.bcrypt.saltRounds);
  await UserRepo.setNewPassword(userId, newPasswordHash);

  logger.info(`Password changed for user: ${userId}`);
};

module.exports = {
  register,
  verifyEmail,
  resendOTP,
  login,
  refreshTokens,
  logout,
  logoutAll,
  getCurrentUser,
  forgotPassword,
  resetPassword,
  changePassword,
  // Exported for testing — internal helpers still usable
  _isOTPLocked: isOTPLocked,
};
