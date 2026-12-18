'use strict';

/**
 * Auth Controller
 *
 * Handles HTTP request/response concerns ONLY.
 * Business logic lives entirely in auth.service.js.
 *
 * Responsibilities:
 *   - Extract data from req.body / req.cookies / req.user
 *   - Call the appropriate service method
 *   - Set/clear cookies
 *   - Send ApiResponse
 *
 * Pattern: every handler is wrapped with asyncHandler — no try/catch needed.
 * Errors thrown by the service propagate to the global error handler automatically.
 */

const authService = require('./auth.service');
const asyncHandler = require('../../utils/asyncHandler');
const ApiResponse = require('../../utils/ApiResponse');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');
const {
  REFRESH_COOKIE_OPTIONS,
  CLEAR_COOKIE_OPTIONS,
} = require('../../utils/generateTokens');

// ─── POST /api/v1/auth/register ───────────────────────────────────────────────

const register = asyncHandler(async (req, res) => {
  const { fullName, email, phone, password, role } = req.body;

  const result = await authService.register({ fullName, email, phone, password, role });

  res.status(HTTP_STATUS.CREATED).json(
    new ApiResponse(
      HTTP_STATUS.CREATED,
      'Registration successful. Please check your email for the verification code.',
      { user: result.user }
    )
  );
});

// ─── POST /api/v1/auth/verify-email ──────────────────────────────────────────

const verifyEmail = asyncHandler(async (req, res) => {
  const { email, otp } = req.body;

  const result = await authService.verifyEmail({ email, otp });

  // Set refresh token as HttpOnly cookie on successful verification
  res.cookie('refreshToken', result.refreshToken, REFRESH_COOKIE_OPTIONS);

  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Email verified successfully. Welcome to AgriMove!', {
      user:        result.user,
      accessToken: result.accessToken,
    })
  );
});

// ─── POST /api/v1/auth/resend-otp ────────────────────────────────────────────

const resendOTP = asyncHandler(async (req, res) => {
  const { email } = req.body;

  await authService.resendOTP({ email });

  // Always respond with success (prevents email enumeration)
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(
      HTTP_STATUS.OK,
      'If an unverified account exists for this email, a new verification code has been sent.'
    )
  );
});

// ─── POST /api/v1/auth/login ─────────────────────────────────────────────────

const login = asyncHandler(async (req, res) => {
  const { email, phone, password } = req.body;

  const result = await authService.login({ email, phone, password });

  // Refresh token in HttpOnly cookie — never exposed to JavaScript
  res.cookie('refreshToken', result.refreshToken, REFRESH_COOKIE_OPTIONS);

  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Login successful.', {
      user:        result.user,
      accessToken: result.accessToken,
      // NOTE: refreshToken is NOT in the response body — only in the cookie
    })
  );
});

// ─── POST /api/v1/auth/refresh ────────────────────────────────────────────────

const refresh = asyncHandler(async (req, res) => {
  // Refresh token comes from the HttpOnly cookie only
  const incomingRefreshToken = req.cookies?.refreshToken;

  const result = await authService.refreshTokens(incomingRefreshToken);

  // Rotate cookie with new refresh token
  res.cookie('refreshToken', result.refreshToken, REFRESH_COOKIE_OPTIONS);

  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Token refreshed successfully.', {
      accessToken: result.accessToken,
    })
  );
});

// ─── POST /api/v1/auth/logout ─────────────────────────────────────────────────

const logout = asyncHandler(async (req, res) => {
  const incomingRefreshToken = req.cookies?.refreshToken;

  // req.user is set by authenticate middleware
  await authService.logout(req.user._id, incomingRefreshToken);

  // Clear the refresh token cookie
  res.clearCookie('refreshToken', CLEAR_COOKIE_OPTIONS);

  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Logged out successfully.')
  );
});

// ─── POST /api/v1/auth/logout-all ────────────────────────────────────────────

const logoutAll = asyncHandler(async (req, res) => {
  await authService.logoutAll(req.user._id);

  res.clearCookie('refreshToken', CLEAR_COOKIE_OPTIONS);

  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Logged out from all devices successfully.')
  );
});

// ─── GET /api/v1/auth/me ──────────────────────────────────────────────────────

const getMe = asyncHandler(async (req, res) => {
  const user = authService.getCurrentUser(req.user);

  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'User profile fetched successfully.', { user })
  );
});

// ─── POST /api/v1/auth/forgot-password ───────────────────────────────────────

const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;

  await authService.forgotPassword({ email });

  // Always respond with success (prevents email enumeration)
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(
      HTTP_STATUS.OK,
      'If an account exists for this email, a password reset code has been sent.'
    )
  );
});

// ─── POST /api/v1/auth/reset-password ────────────────────────────────────────

const resetPassword = asyncHandler(async (req, res) => {
  const { email, otp, newPassword } = req.body;

  await authService.resetPassword({ email, otp, newPassword });

  // Clear any existing session cookie on password reset
  res.clearCookie('refreshToken', CLEAR_COOKIE_OPTIONS);

  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(
      HTTP_STATUS.OK,
      'Password reset successful. All active sessions have been terminated. Please log in again.'
    )
  );
});

// ─── PATCH /api/v1/auth/change-password ──────────────────────────────────────

const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  await authService.changePassword(req.user._id, { currentPassword, newPassword });

  // Invalidate the current session cookie — user must re-login
  res.clearCookie('refreshToken', CLEAR_COOKIE_OPTIONS);

  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(
      HTTP_STATUS.OK,
      'Password changed successfully. Please log in again with your new password.'
    )
  );
});

module.exports = {
  register,
  verifyEmail,
  resendOTP,
  login,
  refresh,
  logout,
  logoutAll,
  getMe,
  forgotPassword,
  resetPassword,
  changePassword,
};
