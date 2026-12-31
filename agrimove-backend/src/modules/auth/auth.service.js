'use strict';

/**
 * Auth Service â€” PostgreSQL implementation (Step 5C)
 *
 * All authentication business logic is preserved exactly.
 * MongoDB/Mongoose User model replaced with UserRepository (parameterized SQL).
 *
 * Methods:
 *   register()          â†’ Create account, send verification OTP
 *   verifyEmail()       â†’ Verify OTP, activate account, send welcome email
 *   resendOTP()         â†’ Regenerate and resend verification OTP
 *   login()             â†’ Validate credentials, issue token pair
 *   refreshTokens()     â†’ Rotate refresh token, issue new token pair
 *   logout()            â†’ Invalidate single session refresh token
 *   logoutAll()         â†’ Invalidate all refresh tokens (all devices)
 *   getCurrentUser()    â†’ Return sanitized current user document
 *   forgotPassword()    â†’ Generate and send password reset OTP
 *   resetPassword()     â†’ Verify OTP, update password, invalidate all tokens
 *   changePassword()    â†’ Verify current password, update to new password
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
const normalizeIndianPhone = require('../../utils/normalizeIndianPhone');

// â”€â”€â”€ OTP helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const isOTPLocked = (otpLockedUntil) =>
  otpLockedUntil !== null &&
  otpLockedUntil !== undefined &&
  new Date() < new Date(otpLockedUntil);

// â”€â”€â”€ register â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const register = async ({ fullName, email, phone, password, role }) => {
  email = email.toLowerCase().trim();
  const normalizedPhone = normalizeIndianPhone(phone);
  // â”€â”€ Duplicate checks â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const existingByEmail = await UserRepo.findByEmail(email, { withOTP: true });
  if (existingByEmail) {
    if (existingByEmail.isEmailVerified || existingByEmail.status !== 'PENDING_VERIFICATION') {
      throw new ApiError(HTTP_STATUS.CONFLICT, 'An account with this email already exists.');
    }

    if (await UserRepo.existsByPhone(normalizedPhone, existingByEmail._id)) {
      throw new ApiError(HTTP_STATUS.CONFLICT, 'An account with this phone number already exists.');
    }

    // A previous registration can persist before SMTP reports a delivery error.
    // Keep that pending row, but update its credentials to the values the user
    // is submitting now so successful verification can actually be followed by login.
    const passwordHash = await bcrypt.hash(password, config.bcrypt.saltRounds);
    const otp       = generateOTP();
    const hashedOTP = await hashOTP(otp);
    let refreshedUser;
    try {
      refreshedUser = await UserRepo.updatePendingRegistration(existingByEmail._id, {
        fullName,
        phone: normalizedPhone,
        passwordHash,
        role,
        emailOtpHash: hashedOTP,
        emailOtpExpiry: getOTPExpiry(),
      });
    } catch (error) {
      if (error.code === '23505') {
        const field = /phone/i.test(error.constraint || '') ? 'phone number' : 'email';
        throw new ApiError(HTTP_STATUS.CONFLICT, `An account with this ${field} already exists.`);
      }
      throw error;
    }
    if (!refreshedUser) {
      throw new ApiError(HTTP_STATUS.CONFLICT, 'This account was already verified. Please log in.');
    }

    const emailResult = await sendVerificationEmail(email, refreshedUser.fullName, otp);
    if (!emailResult.success) {
      await UserRepo.clearEmailOTP(refreshedUser._id);
      throw new ApiError(
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        'Account exists but we could not send a fresh verification code. Check SMTP configuration and try again.'
      );
    }

    logger.info(`Verification OTP refreshed for existing unverified user: ${email}`);
    return { user: refreshedUser.toSafeObject(), verificationEmailSent: true };
  }
  if (await UserRepo.existsByPhone(normalizedPhone)) {
    throw new ApiError(HTTP_STATUS.CONFLICT, 'An account with this phone number already exists.');
  }

  // â”€â”€ Hash password â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const passwordHash = await bcrypt.hash(password, config.bcrypt.saltRounds);

  // â”€â”€ Generate OTP â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const otp       = generateOTP();
  const hashedOTP = await hashOTP(otp);
  const otpExpiry = getOTPExpiry();

  // â”€â”€ Persist â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  let user;
  try {
    user = await UserRepo.create({
      fullName,
      email,
      phone: normalizedPhone,
      passwordHash,
      role,
      status:          'PENDING_VERIFICATION',
      isEmailVerified: false,
      emailOtpHash:    hashedOTP,
      emailOtpExpiry:  otpExpiry,
    });
  } catch (error) {
    if (error.code === '23505') {
      const field = /phone/i.test(error.constraint || '') ? 'phone number' : 'email';
      throw new ApiError(HTTP_STATUS.CONFLICT, `An account with this ${field} already exists.`);
    }
    throw error;
  }

  // â”€â”€ Send verification email (fire-and-forget) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const emailResult = await sendVerificationEmail(email, fullName, otp);
  if (!emailResult.success) {
    await UserRepo.clearEmailOTP(user._id);
    throw new ApiError(
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      'Account created but verification email could not be sent. Check SMTP configuration and request a new OTP.'
    );
  }

  logger.info(`New user registered: ${email} | Role: ${role}`);
  return { user: user.toSafeObject(), verificationEmailSent: true };
};

// â”€â”€â”€ verifyEmail â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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
    logger.warn(`[SECURITY] OTP verification blocked â€” account locked | user: ${user._id} | remaining: ${remainingMin}m`);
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
      logger.warn(`[SECURITY] OTP brute-force threshold reached â€” account locked | user: ${user._id}`);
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

  // OTP valid â€” activate account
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

// â”€â”€â”€ resendOTP â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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
    await UserRepo.clearEmailOTP(user._id);
    throw new ApiError(
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      'Could not send verification code. Check SMTP configuration and try again.'
    );
  }

  logger.info(`OTP resent to: ${email}`);
};

// â”€â”€â”€ login â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const login = async ({ email, phone, password }) => {
  const INVALID_CREDENTIALS_MSG = 'Invalid email or password.';
  const normalizedPhone = phone ? normalizeIndianPhone(phone) : null;

  const user = normalizedPhone
    ? await UserRepo.findByPhone(normalizedPhone, { withPassword: true })
    : await UserRepo.findByEmail(email, { withPassword: true });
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

  logger.info(`User logged in: ${user.email} | Role: ${user.role}`);

  return {
    user:         user.toSafeObject(),
    accessToken,
    refreshToken,
  };
};

// â”€â”€â”€ refreshTokens â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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
    // Token reuse detected â€” clear all sessions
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

// â”€â”€â”€ logout â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const logout = async (userId, incomingRefreshToken) => {
  if (!incomingRefreshToken) {
    // No cookie â€” nothing to revoke, still succeeds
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

// â”€â”€â”€ logoutAll â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const logoutAll = async (userId) => {
  await UserRepo.clearAllRefreshTokens(userId);
  logger.info(`All sessions terminated for user: ${userId}`);
};

// â”€â”€â”€ getCurrentUser â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const getCurrentUser = (user) => {
  const { toSafeUser } = require('../../utils/safeUser');
  return toSafeUser(user);
};

// â”€â”€â”€ forgotPassword â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const forgotPassword = async ({ email }) => {
  const user = await UserRepo.findByEmail(email, { withPasswordOTP: true });

  // Return silently if not found or not verified â€” prevents email enumeration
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
    await UserRepo.clearPasswordResetOTP(user._id);
    throw new ApiError(
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      'Could not send password reset code. Check SMTP configuration and try again.'
    );
  }

  logger.info(`Password reset OTP sent to: ${email}`);
};

// â”€â”€â”€ resetPassword â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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
    logger.warn(`[SECURITY] Password reset OTP blocked â€” account locked | user: ${user._id} | remaining: ${remainingMin}m`);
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
      logger.warn(`[SECURITY] Password reset OTP brute-force threshold reached â€” account locked | user: ${user._id}`);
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

  // Valid â€” update password, clear everything, revoke all sessions
  const newPasswordHash = await bcrypt.hash(newPassword, config.bcrypt.saltRounds);
  await UserRepo.setNewPassword(user._id, newPasswordHash);

  logger.info(`Password reset successful for: ${email}`);
};

// â”€â”€â”€ changePassword â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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
  // Exported for testing â€” internal helpers still usable
  _isOTPLocked: isOTPLocked,
};

