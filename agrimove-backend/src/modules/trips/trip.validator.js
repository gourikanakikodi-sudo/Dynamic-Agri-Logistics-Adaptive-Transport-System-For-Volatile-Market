'use strict';

const { z } = require('zod');
const { zPaginationQuery } = require('../../utils/zodSchemas');
const { ALL_TRIP_STATUSES } = require('../../constants/tripStatus.constants');

// Driver IDs are PostgreSQL UUIDs since Step 5D
const zUUID = z.string().regex(
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  'Invalid UUID format'
);

const createTripSchema = z.object({
  driverId: zUUID.optional(),
}).strict();

const updateTripStatusSchema = z.object({
  status: z.enum(ALL_TRIP_STATUSES),
  notes:  z.string().trim().max(500).optional(),
}).strict();

const listTripsQuerySchema = zPaginationQuery.extend({
  status: z.enum(ALL_TRIP_STATUSES).optional(),
});

const confirmDeliverySchema = z.object({
  notes:    z.string().trim().max(500).optional(),
  proofUrl: z.string().url('Must be a valid URL').optional(),
}).strict();

// ─── Phase 6: disruption reporting & adaptive reassignment ────────────────────

const reportDisruptionSchema = z.object({
  type: z.enum(
    ['BREAKDOWN', 'VEHICLE_UNAVAILABLE', 'DELAY', 'DRIVER_CANCELLED'],
    {
      required_error: 'Disruption type is required',
      invalid_type_error: 'type must be one of: BREAKDOWN, VEHICLE_UNAVAILABLE, DELAY, DRIVER_CANCELLED',
    }
  ),
  reason:       z.string().trim().max(300).optional(),
  delayMinutes:  z.coerce.number().int().min(1).max(10000).optional(),
  autoReassign:  z.boolean().optional(),
}).strict();

module.exports = {
  createTripSchema,
  updateTripStatusSchema,
  listTripsQuerySchema,
  confirmDeliverySchema,
  reportDisruptionSchema,
};
