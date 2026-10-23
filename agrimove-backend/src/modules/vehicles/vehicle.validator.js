'use strict';

const { z } = require('zod');
const { zPaginationQuery } = require('../../utils/zodSchemas');
const { ALL_VEHICLE_TYPES } = require('../../constants/vehicleTypes.constants');
const { ALL_VEHICLE_STATUSES } = require('../../constants/vehicleStatus.constants');

const VEHICLE_DOC_TYPES = ['INSURANCE', 'FITNESS_CERT', 'PERMIT', 'PUC', 'OTHER'];
const CURRENT_YEAR = new Date().getFullYear();

// UUID v4 validator — providers and drivers are PostgreSQL UUIDs since Step 5D
const zUUID = z.string().regex(
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  'Invalid UUID format'
);

// POST /vehicles
const createVehicleSchema = z.object({
  vehicleType: z.enum(ALL_VEHICLE_TYPES, { required_error: 'Vehicle type is required' }),
  make:  z.string().trim().min(1).max(50),
  model: z.string().trim().min(1).max(50),
  year:  z.coerce.number().int().min(1990).max(CURRENT_YEAR),
  registrationNumber: z
    .string({ required_error: 'Registration number is required' })
    .trim()
    .toUpperCase()
    .min(4).max(20),
  capacity: z.object({
    weightTons:    z.coerce.number().min(0.5).max(40),
    volumeCubicFt: z.coerce.number().min(0).optional(),
  }),
}).strict();

// PATCH /vehicles/:id
const updateVehicleSchema = z.object({
  make:  z.string().trim().min(1).max(50).optional(),
  model: z.string().trim().min(1).max(50).optional(),
  year:  z.coerce.number().int().min(1990).max(CURRENT_YEAR).optional(),
  capacity: z.object({
    weightTons:    z.coerce.number().min(0.5).max(40).optional(),
    volumeCubicFt: z.coerce.number().min(0).optional(),
  }).optional(),
}).strict();

// PATCH /vehicles/:id/status
const updateVehicleStatusSchema = z.object({
  status: z.enum(ALL_VEHICLE_STATUSES, { required_error: 'Status is required' }),
}).strict();

// POST /vehicles/:id/documents
const uploadVehicleDocSchema = z.object({
  docType:    z.enum(VEHICLE_DOC_TYPES, { required_error: 'Document type is required' }),
  expiryDate: z.string()
    .refine((v) => !isNaN(Date.parse(v)), 'Invalid date format')
    .optional(),
}).strict();

// GET /vehicles query
const listVehiclesQuerySchema = zPaginationQuery.extend({
  vehicleType: z.enum(ALL_VEHICLE_TYPES).optional(),
  status:      z.enum(ALL_VEHICLE_STATUSES).optional(),
  providerId:  zUUID.optional(),
  search:      z.string().trim().max(100).optional(),
});

module.exports = {
  createVehicleSchema,
  updateVehicleSchema,
  updateVehicleStatusSchema,
  uploadVehicleDocSchema,
  listVehiclesQuerySchema,
};
