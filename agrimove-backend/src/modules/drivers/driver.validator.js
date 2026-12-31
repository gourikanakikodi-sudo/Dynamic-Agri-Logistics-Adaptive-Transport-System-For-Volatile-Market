'use strict';

/**
 * Driver Module — Zod Validation Schemas
 */

const { z } = require('zod');
const { zPaginationQuery } = require('../../utils/zodSchemas');
const { zPhone } = require('../../utils/zodSchemas');
const {
  ALL_DRIVER_AVAILABILITIES,
  ALL_LICENSE_TYPES,
} = require('../../constants/driverStatus.constants');

// UUID v4 format validator — users are PostgreSQL UUIDs since Step 5C
const zUUID = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    'Invalid UUID format'
  );

// ─── POST /drivers ────────────────────────────────────────────────────────────
const createDriverSchema = z.object({
  userId:     zUUID,
  employeeId: z.string().trim().max(30).optional(),
  licenseNumber: z
    .string({ required_error: 'License number is required' })
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}[0-9]{13}$/, 'License must be 2 letters followed by 13 digits'),
  licenseType: z.enum(ALL_LICENSE_TYPES, {
    required_error: 'License type is required',
  }),
  licenseExpiry: z
    .string({ required_error: 'License expiry is required' })
    .refine((v) => !isNaN(Date.parse(v)), 'Invalid date format')
    .refine((v) => new Date(v) > new Date(), 'License must not be expired'),
});

const eligibleDriverQuerySchema = z.object({ phone: zPhone }).strict();
const invitationIdSchema = z.object({
  invitationId: zUUID,
}).strict();

// ─── PATCH /drivers/:id ───────────────────────────────────────────────────────
const updateDriverSchema = z.object({
  employeeId:    z.string().trim().max(30).optional(),
  licenseNumber: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}[0-9]{13}$/, 'Invalid license number format')
    .optional(),
  licenseType:   z.enum(ALL_LICENSE_TYPES).optional(),
  licenseExpiry: z
    .string()
    .refine((v) => !isNaN(Date.parse(v)), 'Invalid date format')
    .refine((v) => new Date(v) > new Date(), 'License must not be expired')
    .optional(),
}).strict();

// ─── PATCH /drivers/:id/availability ─────────────────────────────────────────
const updateAvailabilitySchema = z.object({
  availability: z.enum(ALL_DRIVER_AVAILABILITIES, {
    required_error: 'Availability status is required',
  }),
}).strict();

// ─── PATCH /drivers/:id/location ─────────────────────────────────────────────
const updateLocationSchema = z.object({
  longitude: z.number({ required_error: 'Longitude is required' }).min(-180).max(180),
  latitude:  z.number({ required_error: 'Latitude is required' }).min(-90).max(90),
}).strict();

// ─── GET /drivers query ───────────────────────────────────────────────────────
const listDriversQuerySchema = zPaginationQuery.extend({
  availability:       z.enum(ALL_DRIVER_AVAILABILITIES).optional(),
  verificationStatus: z.enum(['PENDING', 'VERIFIED', 'REJECTED']).optional(),
  providerId:         zUUID.optional(),
  search:             z.string().trim().max(100).optional(),
});

module.exports = {
  createDriverSchema,
  eligibleDriverQuerySchema,
  invitationIdSchema,
  updateDriverSchema,
  updateAvailabilitySchema,
  updateLocationSchema,
  listDriversQuerySchema,
};
