'use strict';

/**
 * Logistics Provider — Zod Validation Schemas
 */

const { z } = require('zod');
const { zPhone, zEmail, zPaginationQuery } = require('../../utils/zodSchemas');
const { ALL_PROVIDER_TYPES } = require('../../constants/providerTypes.constants');
const { ALL_PROVIDER_DOC_TYPES } = require('../../constants/providerTypes.constants');

// ─── Address sub-schema ───────────────────────────────────────────────────────
const zProviderAddress = z.object({
  street:  z.string().trim().max(200).optional(),
  city:    z.string().trim().max(100).optional(),
  state:   z.string().trim().max(100).optional(),
  pinCode: z.string().trim().regex(/^\d{6}$/, 'PIN code must be 6 digits').optional(),
});

// ─── POST /logistics-providers ────────────────────────────────────────────────
const createProviderSchema = z.object({
  providerType:       z.enum(ALL_PROVIDER_TYPES, { required_error: 'Provider type is required' }),
  companyName:        z.string().trim().min(2).max(150),
  ownerName:          z.string().trim().min(2).max(100),
  registrationNumber: z.string().trim().max(50).optional(),
  gstNumber: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/, 'Invalid GST number')
    .optional()
    .or(z.literal('')),
  panNumber: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/, 'Invalid PAN number')
    .optional()
    .or(z.literal('')),
  contactEmail: zEmail,
  contactPhone: zPhone,
  address:      zProviderAddress.optional(),
  serviceZones: z
    .array(z.string().trim().min(1))
    .min(1, 'At least one service zone is required'),
});

// ─── PATCH /logistics-providers/me ───────────────────────────────────────────
const updateProviderSchema = z.object({
  companyName:        z.string().trim().min(2).max(150).optional(),
  ownerName:          z.string().trim().min(2).max(100).optional(),
  registrationNumber: z.string().trim().max(50).optional(),
  gstNumber: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/, 'Invalid GST number')
    .optional()
    .or(z.literal('')),
  panNumber: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/, 'Invalid PAN number')
    .optional()
    .or(z.literal('')),
  contactEmail: zEmail.optional(),
  contactPhone: zPhone.optional(),
  address:      zProviderAddress.optional(),
}).strict();

// ─── PATCH /logistics-providers/me/service-zones ─────────────────────────────
const updateServiceZonesSchema = z.object({
  serviceZones: z
    .array(z.string().trim().min(1))
    .min(1, 'At least one service zone is required'),
}).strict();

// ─── POST /logistics-providers/me/documents ──────────────────────────────────
const uploadDocumentSchema = z.object({
  docType: z.enum(ALL_PROVIDER_DOC_TYPES, { required_error: 'Document type is required' }),
}).strict();

// ─── PATCH /admin/logistics-providers/:id/reject ─────────────────────────────
const rejectProviderSchema = z.object({
  reason: z.string().trim().min(10, 'Rejection reason must be at least 10 characters').max(500),
}).strict();

// ─── GET /logistics-providers query ──────────────────────────────────────────
const listProvidersQuerySchema = zPaginationQuery.extend({
  verificationStatus: z.enum(['PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED']).optional(),
  serviceZone:        z.string().trim().optional(),
  search:             z.string().trim().max(100).optional(),
});

module.exports = {
  createProviderSchema,
  updateProviderSchema,
  updateServiceZonesSchema,
  uploadDocumentSchema,
  rejectProviderSchema,
  listProvidersQuerySchema,
};
