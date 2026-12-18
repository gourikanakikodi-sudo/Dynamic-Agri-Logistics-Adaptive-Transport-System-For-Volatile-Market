'use strict';

/**
 * Auth Module — Zod Validation Schemas
 *
 * Each schema is exported individually so routes can import exactly what they need.
 * Schemas are plain Zod objects — no Express logic here (Single Responsibility).
 */

const { z } = require('zod');
const { zEmail, zPassword, zPhone, zFullName, zOTP } = require('../../utils/zodSchemas');
const { REGISTERABLE_ROLES } = require('../../constants/roles.constants');

// ─── POST /auth/register ──────────────────────────────────────────────────────
const registerSchema = z.object({
  fullName: zFullName,
  email:    zEmail,
  phone:    zPhone,
  password: zPassword,
  role: z
    .enum(REGISTERABLE_ROLES, {
      required_error: 'Role is required',
      invalid_type_error: `Role must be one of: ${REGISTERABLE_ROLES.join(', ')}`,
    }),
});

// ─── POST /auth/login ─────────────────────────────────────────────────────────
const loginSchema = z.object({
  email: zEmail.optional(),
  phone: zPhone.optional(),
  password: z.string({ required_error: 'Password is required' }).min(1, 'Password is required'),
}).refine(data => Boolean(data.email) !== Boolean(data.phone), {
  message: 'Provide either email or mobile number',
});
// ─── POST /auth/verify-email ──────────────────────────────────────────────────
const verifyEmailSchema = z.object({
  email: zEmail,
  otp:   zOTP,
});

// ─── POST /auth/resend-otp ────────────────────────────────────────────────────
const resendOTPSchema = z.object({
  email: zEmail,
});

// ─── POST /auth/forgot-password ───────────────────────────────────────────────
const forgotPasswordSchema = z.object({
  email: zEmail,
});

// ─── POST /auth/reset-password ────────────────────────────────────────────────
const resetPasswordSchema = z
  .object({
    email:           zEmail,
    otp:             zOTP,
    newPassword:     zPassword,
    confirmPassword: z.string({ required_error: 'Please confirm your password' }),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

// ─── PATCH /auth/change-password ─────────────────────────────────────────────
const changePasswordSchema = z
  .object({
    currentPassword: z.string({ required_error: 'Current password is required' }).min(1),
    newPassword:     zPassword,
    confirmPassword: z.string({ required_error: 'Please confirm your new password' }),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: 'New password must be different from current password',
    path: ['newPassword'],
  });

module.exports = {
  registerSchema,
  loginSchema,
  verifyEmailSchema,
  resendOTPSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
};
