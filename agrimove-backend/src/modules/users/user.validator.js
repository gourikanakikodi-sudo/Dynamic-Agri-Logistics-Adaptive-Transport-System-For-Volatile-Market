'use strict';

/**
 * User Module — Zod Validation Schemas
 *
 * Covers profile management endpoints (Sprint 4).
 * Auth schemas (register, login, OTP, password) remain in auth.validator.js.
 */

const { z } = require('zod');
const {
  zPhone,
  zFullName,
  zPaginationQuery,
} = require('../../utils/zodSchemas');
const { ALL_ROLES } = require('../../constants/roles.constants');

// ─── PATCH /users/me ──────────────────────────────────────────────────────────
const updateProfileSchema = z.object({
  fullName: zFullName.optional(),
  phone: zPhone.optional(),
}).strict();

// ─── PATCH /users/me/address ─────────────────────────────────────────────────
const updateAddressSchema = z.object({
  street:  z.string().trim().max(200).optional(),
  city:    z.string().trim().max(100).optional(),
  state:   z.string().trim().max(100).optional(),
  pinCode: z.string().trim().regex(/^\d{6}$/, 'PIN code must be exactly 6 digits').optional(),
}).strict();

// ─── PATCH /users/me/notification-preferences ────────────────────────────────
const updateNotificationPrefsSchema = z.object({
  emailOnStatusChange: z.boolean().optional(),
  emailOnInvoice:      z.boolean().optional(),
  emailOnAnnouncement: z.boolean().optional(),
}).strict();

// ─── POST /users/me/fcm-token ─────────────────────────────────────────────────
const registerFcmTokenSchema = z.object({
  token:    z.string({ required_error: 'token is required' }).trim().min(1, 'token must not be empty'),
  platform: z.enum(['ANDROID', 'IOS', 'WEB'], {
    required_error:      'platform is required',
    invalid_type_error:  'platform must be ANDROID, IOS, or WEB',
  }).optional(),
}).strict();

// ─── DELETE /users/me/fcm-token ───────────────────────────────────────────────
const removeFcmTokenSchema = z.object({
  token: z.string({ required_error: 'token is required' }).trim().min(1, 'token must not be empty'),
}).strict();

// ─── PATCH /users/:id/status  (Admin) ────────────────────────────────────────
const updateUserStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED'], {
    required_error: 'Status is required',
    invalid_type_error: 'Status must be ACTIVE, INACTIVE, or SUSPENDED',
  }),
  reason: z.string().trim().max(300).optional(),
}).strict();

// ─── GET /users (Admin) query params ─────────────────────────────────────────
const listUsersQuerySchema = zPaginationQuery.extend({
  role:   z.enum(ALL_ROLES).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED', 'PENDING_VERIFICATION']).optional(),
  search: z.string().trim().max(100).optional(),
});

module.exports = {
  updateProfileSchema,
  updateAddressSchema,
  updateNotificationPrefsSchema,
  updateUserStatusSchema,
  listUsersQuerySchema,
  registerFcmTokenSchema,
  removeFcmTokenSchema,
};
