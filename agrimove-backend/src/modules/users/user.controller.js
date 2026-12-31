'use strict';

/**
 * User Controller — Sprint 4
 *
 * HTTP layer only. All business logic is in user.service.js.
 *
 * Pattern for passing request context to service (IP, user-agent for audit logs):
 *   The actor object is enriched with _ipAddress and _userAgent before passing
 *   to the service. Services never access req directly — they receive plain data.
 */

const userService = require('./user.service');
const asyncHandler = require('../../utils/asyncHandler');
const ApiResponse = require('../../utils/ApiResponse');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');

// ─── Helper: attach request context to actor ───────────────────────────────────
const withContext = (user, req) => ({
  ...user.toObject ? user.toObject() : user,
  _ipAddress: req.ip,
  _userAgent: req.headers['user-agent'],
});

// ─── GET /users/me ────────────────────────────────────────────────────────────
const getMyProfile = asyncHandler(async (req, res) => {
  const user = await userService.getMyProfile(req.user._id);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Profile fetched successfully.', { user })
  );
});

// ─── PATCH /users/me ──────────────────────────────────────────────────────────
const updateProfile = asyncHandler(async (req, res) => {
  const user = await userService.updateProfile(
    req.user._id,
    req.body,
    withContext(req.user, req)
  );
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Profile updated successfully.', { user })
  );
});

// ─── PATCH /users/me/avatar ───────────────────────────────────────────────────
const uploadAvatar = asyncHandler(async (req, res) => {
  if (!req.file) {
    const ApiError = require('../../utils/ApiError');
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Please upload an image file.');
  }
  const user = await userService.uploadAvatar(
    req.user._id,
    req.file.buffer,
    withContext(req.user, req)
  );
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Avatar updated successfully.', { user })
  );
});

// ─── PATCH /users/me/address ──────────────────────────────────────────────────
const updateAddress = asyncHandler(async (req, res) => {
  const user = await userService.updateAddress(
    req.user._id,
    req.body,
    withContext(req.user, req)
  );
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Address updated successfully.', { user })
  );
});

// ─── PATCH /users/me/notification-preferences ────────────────────────────────
const updateNotificationPrefs = asyncHandler(async (req, res) => {
  const user = await userService.updateNotificationPrefs(
    req.user._id,
    req.body,
    withContext(req.user, req)
  );
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Notification preferences updated.', { user })
  );
});

// ─── GET /users/:id ───────────────────────────────────────────────────────────
const getUserById = asyncHandler(async (req, res) => {
  const user = await userService.getUserById(req.params.id, req.user);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'User fetched successfully.', { user })
  );
});

// ─── GET /users (Admin) ───────────────────────────────────────────────────────
const listUsers = asyncHandler(async (req, res) => {
  const result = await userService.listUsers(req.query);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Users fetched successfully.', result)
  );
});

// ─── PATCH /users/:id/status (Admin) ─────────────────────────────────────────
const updateUserStatus = asyncHandler(async (req, res) => {
  const user = await userService.updateUserStatus(
    req.params.id,
    req.body,
    withContext(req.user, req)
  );
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, `User status updated to ${req.body.status}.`, { user })
  );
});

// ─── DELETE /users/:id (Admin) ────────────────────────────────────────────────
const softDeleteUser = asyncHandler(async (req, res) => {
  await userService.softDeleteUser(req.params.id, withContext(req.user, req));
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'User account has been deactivated.')
  );
});

// ─── POST /users/me/fcm-token ─────────────────────────────────────────────────
const registerFcmToken = asyncHandler(async (req, res) => {
  await userService.registerFcmToken(req.user._id, req.body);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'FCM token registered.')
  );
});

// ─── DELETE /users/me/fcm-token ───────────────────────────────────────────────
const removeFcmToken = asyncHandler(async (req, res) => {
  await userService.removeFcmToken(req.user._id, req.body.token);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'FCM token removed.')
  );
});

// ─── PATCH /users/me/password ─────────────────────────────────────────────────
// Delegates to auth.service.changePassword — keeps business logic in one place.
// On success clears the refresh token cookie so the user must re-login on all devices.
const changePassword = asyncHandler(async (req, res) => {
  const authService = require('../auth/auth.service');
  const { CLEAR_COOKIE_OPTIONS } = require('../../utils/generateTokens');
  const { currentPassword, newPassword } = req.body;

  await authService.changePassword(req.user._id, { currentPassword, newPassword });

  res.clearCookie('refreshToken', CLEAR_COOKIE_OPTIONS);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(
      HTTP_STATUS.OK,
      'Password changed successfully. Please log in again with your new password.'
    )
  );
});

// Admins may assign an operational role only before a profile or shipment is linked.
const assignRole = asyncHandler(async (req, res) => {
  const { pgPool } = require('../../config/postgres');
  const ApiError = require('../../utils/ApiError');
  const { role } = req.body;
  if (!['FARMER','DRIVER','AGENT'].includes(role))
    throw new ApiError(400, 'Choose an operational role.');
  const result = await pgPool.query(`UPDATE users u SET role=$2,allowed_roles=ARRAY[$2::user_role]
    WHERE u.id=$1 AND NOT u.is_deleted AND u.role IN ('FARMER','DRIVER','AGENT')
    AND NOT EXISTS (SELECT 1 FROM drivers WHERE user_id=u.id)
    AND NOT EXISTS (SELECT 1 FROM logistics_providers WHERE user_id=u.id)
    AND NOT EXISTS (SELECT 1 FROM farmer_crop_listings WHERE farmer_id=u.id)
    AND NOT EXISTS (SELECT 1 FROM transport_requests WHERE requester_id=u.id)
    RETURNING id,role`,[req.params.id,role]);
  if (!result.rowCount) throw new ApiError(409, 'This account is protected or has linked work.');
  require('../auditlog/auditlog.service').log({
    eventType:'USER_PROFILE_UPDATED',actorId:req.user._id,actorRole:req.user.role,
    targetId:req.params.id,targetModel:'User',description:'Assigned role '+role,ipAddress:req.ip
  });
  res.json(new ApiResponse(200,'Role updated.',result.rows[0]));
});

module.exports = {
  assignRole,
  getMyProfile,
  updateProfile,
  uploadAvatar,
  updateAddress,
  updateNotificationPrefs,
  registerFcmToken,
  removeFcmToken,
  changePassword,
  getUserById,
  listUsers,
  updateUserStatus,
  softDeleteUser,
};
