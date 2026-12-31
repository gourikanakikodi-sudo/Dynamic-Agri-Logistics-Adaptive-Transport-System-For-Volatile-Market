'use strict';

/**
 * Shared Zod Schema Primitives
 *
 * Reusable field schemas imported by every module's validator.
 * Define once, use everywhere — DRY principle applied to validation.
 *
 * Examples:
 *   const { zEmail, zPassword, zPhone } = require('../../utils/zodSchemas');
 *   const loginSchema = z.object({ email: zEmail, password: zPassword });
 */

const { z } = require('zod');
const normalizeIndianPhone = require('./normalizeIndianPhone');

// ─── Primitive field schemas ───────────────────────────────────────────────────

const zEmail = z
  .string({ required_error: 'Email is required' })
  .trim()
  .toLowerCase()
  .email('Please provide a valid email address');

const zPassword = z
  .string({ required_error: 'Password is required' })
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must not exceed 72 characters') // bcrypt max
  .regex(
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
    'Password must contain at least one uppercase letter, one lowercase letter, and one number'
  );

const zPhone = z
  .string({ required_error: 'Phone number is required' })
  .trim()
  .transform(normalizeIndianPhone)
  .refine(
    (phone) => /^[6-9]\d{9}$/.test(phone),
    'Please provide a valid 10-digit Indian mobile number'
  );

const zFullName = z
  .string({ required_error: 'Full name is required' })
  .trim()
  .min(2, 'Name must be at least 2 characters')
  .max(100, 'Name must not exceed 100 characters')
  .regex(/^[a-zA-Z\s.'-]+$/, 'Name contains invalid characters');

const zOTP = z
  .string({ required_error: 'OTP is required' })
  .trim()
  .length(6, 'OTP must be exactly 6 digits')
  .regex(/^\d{6}$/, 'OTP must contain only digits');

const zObjectId = z
  .string()
  .refine(
    (v) =>
      // MongoDB ObjectId: 24 hex characters
      /^[0-9a-fA-F]{24}$/.test(v) ||
      // PostgreSQL UUID: 8-4-4-4-12 hex groups
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(v),
    { message: 'Invalid ID format' }
  );

const zPinCode = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'PIN code must be exactly 6 digits')
  .optional();

// ─── Composite schemas ─────────────────────────────────────────────────────────

const zAddress = z
  .object({
    street:  z.string().trim().max(200).optional(),
    city:    z.string().trim().max(100).optional(),
    state:   z.string().trim().max(100).optional(),
    pinCode: zPinCode,
  })
  .optional();

// ─── Pagination query schema (reused by list endpoints) ───────────────────────

const zPaginationQuery = z.object({
  page:  z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  sort:  z.string().optional(),
  order: z.enum(['asc', 'desc']).default('desc'),
});

module.exports = {
  zEmail,
  zPassword,
  zPhone,
  zFullName,
  zOTP,
  zObjectId,
  zPinCode,
  zAddress,
  zPaginationQuery,
};
