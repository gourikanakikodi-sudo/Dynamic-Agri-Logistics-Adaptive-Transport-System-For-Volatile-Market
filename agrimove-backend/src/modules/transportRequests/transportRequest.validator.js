'use strict';

const { z } = require('zod');
const { zPaginationQuery } = require('../../utils/zodSchemas');
const { ALL_VEHICLE_TYPES } = require('../../constants/vehicleTypes.constants');
const { ALL_REQUEST_STATUSES } = require('../../constants/requestStatus.constants');

// UUID v4 validator — crops and users are PostgreSQL UUIDs since Steps 5C/5D
const zUUID = z.string().regex(
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  'Invalid UUID format'
);

const zCoord = z.object({
  address:     z.string().trim().min(1).max(300),
  city:        z.string().trim().min(1).max(100).optional(),
  state:       z.string().trim().min(1).max(100).optional(),
  coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]).optional(),
});

const requestBodyShape = z.object({
  cropId:              zUUID,
  quantityTonnes:      z.coerce.number().min(0.1).max(1000),
  unit:                z.enum(['TONNE', 'KG', 'QUINTAL']).default('TONNE'),
  pickupLocation:      zCoord,
  destination:         zCoord,
  requestedPickupTime: z.string().refine((v) => !isNaN(Date.parse(v)), 'Invalid date'),
  deliveryDeadline:    z.string().refine((v) => !isNaN(Date.parse(v)), 'Invalid date'),
  preferredVehicleType:z.enum(ALL_VEHICLE_TYPES).optional(),
  budgetMax:           z.coerce.number().min(0).optional(),
  specialRequirements: z.string().trim().max(500).optional(),
  notes:               z.string().trim().max(1000).optional(),
}).strict();

// Create requires the deadline > pickup cross-field check
const createRequestSchema = requestBodyShape.refine(
  (d) => new Date(d.deliveryDeadline) > new Date(d.requestedPickupTime),
  { message: 'Delivery deadline must be after pickup time', path: ['deliveryDeadline'] }
);

// Update makes all fields optional — .partial() must be called on the base shape, not a ZodEffects
const updateRequestSchema = requestBodyShape.partial();

const listRequestsQuerySchema = zPaginationQuery.extend({
  status:    z.enum(ALL_REQUEST_STATUSES).optional(),
  requesterId: zUUID.optional(),
  cropId:    zUUID.optional(),
});

const cancelRequestSchema = z.object({
  reason: z.string().trim().max(300).optional(),
}).strict();

module.exports = {
  createRequestSchema,
  updateRequestSchema,
  listRequestsQuerySchema,
  cancelRequestSchema,
};
