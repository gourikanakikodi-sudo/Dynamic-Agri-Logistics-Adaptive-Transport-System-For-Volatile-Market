'use strict';

/**
 * User Routes — /api/v1/users
 *
 * RBAC matrix:
 *   /me endpoints          → Any authenticated user (own data only)
 *   /me/avatar             → Any authenticated user
 *   GET /:id               → Any authenticated user (projection differs by role)
 *   GET / (admin list)     → ADMIN, SUPER_ADMIN only
 *   PATCH /:id/status      → ADMIN, SUPER_ADMIN only
 *   DELETE /:id            → ADMIN, SUPER_ADMIN only
 */

const { Router } = require('express');
const userController = require('./user.controller');
const authenticate = require('../../middlewares/authenticate.middleware');
const authorize = require('../../middlewares/authorize.middleware');
const validate = require('../../middlewares/validate.middleware');
const { handleUpload, uploadAvatar } = require('../../middlewares/upload.middleware');
const {
  updateProfileSchema,
  updateAddressSchema,
  updateNotificationPrefsSchema,
  updateUserStatusSchema,
  listUsersQuerySchema,
  registerFcmTokenSchema,
  removeFcmTokenSchema,
} = require('./user.validator');
const { changePasswordSchema } = require('../auth/auth.validator');
const { ROLES } = require('../../constants/roles.constants');

const router = Router();

// All user routes require authentication
router.use(authenticate);

// ─── Own-profile routes ───────────────────────────────────────────────────────

/**
 * @route   GET /api/v1/users/me
 * @desc    Get current user's full profile
 * @access  Any authenticated user
 */
router.get('/me', userController.getMyProfile);

/**
 * @route   PATCH /api/v1/users/me
 * @desc    Update fullName and/or phone
 * @access  Any authenticated user
 */
router.patch('/me', validate(updateProfileSchema), userController.updateProfile);

/**
 * @route   PATCH /api/v1/users/me/avatar
 * @desc    Upload / replace profile picture
 * @access  Any authenticated user
 */
router.patch(
  '/me/avatar',
  handleUpload(uploadAvatar),   // Multer: validate file type + size
  userController.uploadAvatar
);

/**
 * @route   PATCH /api/v1/users/me/address
 * @desc    Update embedded address
 * @access  Any authenticated user
 */
router.patch('/me/address', validate(updateAddressSchema), userController.updateAddress);

/**
 * @route   PATCH /api/v1/users/me/notification-preferences
 * @desc    Update email notification toggles
 * @access  Any authenticated user
 */
router.patch(
  '/me/notification-preferences',
  validate(updateNotificationPrefsSchema),
  userController.updateNotificationPrefs
);

/**
 * @route   POST /api/v1/users/me/fcm-token
 * @desc    Register / refresh a device FCM token for push notifications
 * @access  Any authenticated user
 */
router.post(
  '/me/fcm-token',
  validate(registerFcmTokenSchema),
  userController.registerFcmToken
);

/**
 * @route   DELETE /api/v1/users/me/fcm-token
 * @desc    Remove a device FCM token (e.g. on logout)
 * @access  Any authenticated user
 */
router.delete(
  '/me/fcm-token',
  validate(removeFcmTokenSchema),
  userController.removeFcmToken
);

/**
 * @route   PATCH /api/v1/users/me/password
 * @desc    Change own password (requires current password verification)
 * @access  Any authenticated user
 * @note    Delegates to auth.service.changePassword — single implementation, no duplication
 */
router.patch(
  '/me/password',
  validate(changePasswordSchema),
  userController.changePassword
);

// ─── Public-ish single user route ────────────────────────────────────────────

/**
 * @route   GET /api/v1/users/:id
 * @desc    Get a user by ID. Admin sees full profile; others see public fields.
 * @access  Any authenticated user
 */
router.get('/:id', userController.getUserById);

// ─── Admin-only routes ────────────────────────────────────────────────────────

/**
 * @route   GET /api/v1/users
 * @desc    Paginated user list with filters (role, status, search)
 * @access  ADMIN, SUPER_ADMIN
 */
router.get(
  '/',
  authorize(ROLES.ADMIN, ROLES.SUPER_ADMIN),
  validate(listUsersQuerySchema, 'query'),
  userController.listUsers
);

/**
 * @route   PATCH /api/v1/users/:id/status
 * @desc    Change user account status (ACTIVE / INACTIVE / SUSPENDED)
 * @access  ADMIN, SUPER_ADMIN
 */
router.patch(
  '/:id/status',
  authorize(ROLES.ADMIN, ROLES.SUPER_ADMIN),
  validate(updateUserStatusSchema),
  userController.updateUserStatus
);

/**
 * @route   DELETE /api/v1/users/:id
 * @desc    Soft-delete a user account
 * @access  ADMIN, SUPER_ADMIN
 */
router.delete(
  '/:id',
  authorize(ROLES.ADMIN, ROLES.SUPER_ADMIN),
  userController.softDeleteUser
);

router.patch('/:id/role', authorize(ROLES.ADMIN, ROLES.SUPER_ADMIN), userController.assignRole);

module.exports = router;
