'use strict';

/**
 * Auth Routes
 *
 * All routes prefixed with /api/v1/auth (applied in routes/index.js)
 *
 * Middleware chain per route:
 *   Public routes:     [authLimiter] → [validate(schema)] → controller
 *   Protected routes:  [authenticate] → [validate(schema)] → controller
 *
 * Rate limiting:
 *   authLimiter (10 req/15min) applied to all auth routes.
 *   This is the strictest limiter — auth endpoints are brute-force targets.
 *
 * Validation:
 *   validate(schema) middleware runs BEFORE the controller.
 *   Invalid requests never reach the controller.
 */

const { Router } = require('express');
const authController = require('./auth.controller');
const validate = require('../../middlewares/validate.middleware');
const authenticate = require('../../middlewares/authenticate.middleware');
const { authLimiter } = require('../../middlewares/rateLimiter.middleware');
const {
  registerSchema,
  loginSchema,
  verifyEmailSchema,
  resendOTPSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
} = require('./auth.validator');

const router = Router();

// ─── Apply auth rate limiter to ALL auth routes ───────────────────────────────
router.use(authLimiter);

// ─── Public routes (no authentication required) ───────────────────────────────

/**
 * @route   POST /api/v1/auth/register
 * @desc    Register a new user account
 * @access  Public
 */
router.post('/register', validate(registerSchema), authController.register);

/**
 * @route   POST /api/v1/auth/verify-email
 * @desc    Verify email address with OTP
 * @access  Public
 */
router.post('/verify-email', validate(verifyEmailSchema), authController.verifyEmail);

/**
 * @route   POST /api/v1/auth/resend-otp
 * @desc    Resend email verification OTP
 * @access  Public
 */
router.post('/resend-otp', validate(resendOTPSchema), authController.resendOTP);

/**
 * @route   POST /api/v1/auth/login
 * @desc    Login with email and password
 * @access  Public
 */
router.post('/login', validate(loginSchema), authController.login);

/**
 * @route   POST /api/v1/auth/refresh
 * @desc    Refresh access token using refresh token cookie
 * @access  Public (uses HttpOnly cookie — no bearer token needed)
 */
router.post('/refresh', authController.refresh);

/**
 * @route   POST /api/v1/auth/forgot-password
 * @desc    Request password reset OTP
 * @access  Public
 */
router.post('/forgot-password', validate(forgotPasswordSchema), authController.forgotPassword);

/**
 * @route   POST /api/v1/auth/reset-password
 * @desc    Reset password using OTP
 * @access  Public
 */
router.post('/reset-password', validate(resetPasswordSchema), authController.resetPassword);

// ─── Protected routes (authentication required) ───────────────────────────────

/**
 * @route   GET /api/v1/auth/me
 * @desc    Get current authenticated user profile
 * @access  Private
 */
router.get('/me', authenticate, authController.getMe);

/**
 * @route   POST /api/v1/auth/logout
 * @desc    Logout from current device
 * @access  Private
 */
router.post('/logout', authenticate, authController.logout);

/**
 * @route   POST /api/v1/auth/logout-all
 * @desc    Logout from all devices
 * @access  Private
 */
router.post('/logout-all', authenticate, authController.logoutAll);

/**
 * @route   PATCH /api/v1/auth/change-password
 * @desc    Change password (requires current password verification)
 * @access  Private
 */
router.patch('/change-password', authenticate, validate(changePasswordSchema), authController.changePassword);

module.exports = router;
