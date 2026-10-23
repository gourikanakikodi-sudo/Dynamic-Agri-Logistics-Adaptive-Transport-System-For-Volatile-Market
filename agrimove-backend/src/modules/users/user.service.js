'use strict';

/**
 * User Service — PostgreSQL implementation (Step 5C)
 *
 * All user profile management operations.
 * MongoDB/Mongoose User replaced with UserRepository.
 * Public API (method signatures, returned shapes) unchanged.
 */

const UserRepo   = require('../../db/repositories/user.repository');
const ApiError   = require('../../utils/ApiError');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');
const { assertExists } = require('../../utils/ownershipCheck');
const { uploadToCloudinary, deleteFromCloudinary, UPLOAD_FOLDERS } = require('../../utils/uploadToCloudinary');
const AuditLogService = require('../auditlog/auditlog.service');
const { AUDIT_EVENTS } = require('../../constants/auditEvents.constants');
const logger = require('../../config/logger');

// ─── getMyProfile ─────────────────────────────────────────────────────────────

const getMyProfile = async (userId) => {
  const user = await UserRepo.findById(userId);
  assertExists(user, 'User');
  return user.toSafeObject();
};

// ─── updateProfile ────────────────────────────────────────────────────────────

const updateProfile = async (userId, updates, actor) => {
  if (updates.phone) {
    const conflict = await UserRepo.existsByPhone(updates.phone, userId);
    if (conflict) {
      throw new ApiError(HTTP_STATUS.CONFLICT, 'This phone number is already registered to another account.');
    }
  }

  const user = await UserRepo.updateProfile(userId, {
    fullName: updates.fullName,
    phone:    updates.phone,
  });
  assertExists(user, 'User');

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.USER_PROFILE_UPDATED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    userId,
    targetModel: 'User',
    description: `User ${actor.email} updated their profile`,
    metadata:    { updatedFields: Object.keys(updates) },
    ipAddress:   actor._ipAddress,
    userAgent:   actor._userAgent,
  });

  return user.toSafeObject();
};

// ─── uploadAvatar ─────────────────────────────────────────────────────────────

const uploadAvatar = async (userId, fileBuffer, actor) => {
  assertExists(fileBuffer, 'File');

  const currentUser = await UserRepo.findById(userId);
  assertExists(currentUser, 'User');

  const { url, publicId } = await uploadToCloudinary(fileBuffer, UPLOAD_FOLDERS.AVATAR, {
    transformation: [{ width: 400, height: 400, crop: 'fill', gravity: 'face' }],
  });

  const user = await UserRepo.updateAvatar(userId, { url, publicId });

  // Delete old avatar from Cloudinary non-blocking
  if (currentUser.avatar?.publicId) {
    deleteFromCloudinary(currentUser.avatar.publicId).catch((err) => {
      logger.warn(`Failed to delete old avatar ${currentUser.avatar.publicId}: ${err.message}`);
    });
  }

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.USER_PROFILE_UPDATED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    userId,
    targetModel: 'User',
    description: `User ${actor.email} updated their avatar`,
    metadata:    { avatarUpdated: true },
  });

  return user.toSafeObject();
};

// ─── updateAddress ────────────────────────────────────────────────────────────

const updateAddress = async (userId, addressData, actor) => {
  const user = await UserRepo.updateAddress(userId, addressData);
  assertExists(user, 'User');

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.USER_PROFILE_UPDATED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    userId,
    targetModel: 'User',
    description: `User ${actor.email} updated their address`,
    metadata:    { city: addressData.city, state: addressData.state },
  });

  return user.toSafeObject();
};

// ─── updateNotificationPrefs ──────────────────────────────────────────────────

const updateNotificationPrefs = async (userId, prefs) => {
  const user = await UserRepo.updateNotificationPrefs(userId, prefs);
  assertExists(user, 'User');
  return user.toSafeObject();
};

// ─── getUserById ──────────────────────────────────────────────────────────────

const getUserById = async (targetUserId, requestingUser) => {
  const { ADMIN_ROLES } = require('../../constants/roles.constants');
  const isAdmin = ADMIN_ROLES.includes(requestingUser.role);
  const isSelf  = requestingUser._id.toString() === targetUserId;

  const user = await UserRepo.findById(targetUserId);
  assertExists(user, 'User');

  if (isAdmin || isSelf) {
    return user.toSafeObject();
  }

  // Public view — strip everything except public fields
  const { fullName, role, status, avatar, address, createdAt } = user;
  return { fullName, role, status, avatar, address, createdAt };
};

// ─── listUsers ────────────────────────────────────────────────────────────────

const listUsers = async (query) => {
  const { page, limit, sort, order, role, status, search } = query;
  return UserRepo.listUsers({ page, limit, sort, order, role, status, search });
};

// ─── updateUserStatus ─────────────────────────────────────────────────────────

const updateUserStatus = async (targetUserId, { status, reason }, actor) => {
  const user = await UserRepo.findById(targetUserId);
  assertExists(user, 'User');

  const previousStatus = user.status;

  if (user.role === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN') {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Only Super Admin can modify another Super Admin account.');
  }

  const updated = await UserRepo.updateStatus(targetUserId, status);

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.USER_STATUS_CHANGED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    targetUserId,
    targetModel: 'User',
    description: `Admin ${actor.email} changed user ${user.email} status from ${previousStatus} to ${status}`,
    metadata:    { previousStatus, newStatus: status, reason },
    ipAddress:   actor._ipAddress,
    userAgent:   actor._userAgent,
  });

  return updated.toSafeObject();
};

// ─── softDeleteUser ───────────────────────────────────────────────────────────

const softDeleteUser = async (targetUserId, actor) => {
  const user = await UserRepo.findById(targetUserId);
  assertExists(user, 'User');

  if (user.role === 'SUPER_ADMIN') {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Super Admin accounts cannot be deleted.');
  }

  await UserRepo.softDelete(targetUserId);

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.USER_DELETED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    targetUserId,
    targetModel: 'User',
    description: `Admin ${actor.email} soft-deleted user ${user.email}`,
    metadata:    { deletedUserRole: user.role },
    ipAddress:   actor._ipAddress,
    userAgent:   actor._userAgent,
  });
};

// ─── FCM tokens ───────────────────────────────────────────────────────────────

const registerFcmToken = async (userId, { token, platform }) => {
  await UserRepo.upsertFcmToken(userId, { token, platform });
};

const removeFcmToken = async (userId, token) => {
  await UserRepo.removeFcmToken(userId, token);
};

module.exports = {
  getMyProfile,
  updateProfile,
  uploadAvatar,
  updateAddress,
  updateNotificationPrefs,
  registerFcmToken,
  removeFcmToken,
  getUserById,
  listUsers,
  updateUserStatus,
  softDeleteUser,
};
