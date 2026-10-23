'use strict';

const { z } = require('zod');
const { zObjectId, zPaginationQuery } = require('../../utils/zodSchemas');
const {
  ALL_TRACKING_EVENT_TYPES,
} = require('../../constants/trackingStatus.constants');

// ─── Shared sub-schemas ───────────────────────────────────────────────────────

const zLatitude  = z.coerce.number().min(-90,  'Latitude must be ≥ -90').max(90,  'Latitude must be ≤ 90');
const zLongitude = z.coerce.number().min(-180, 'Longitude must be ≥ -180').max(180, 'Longitude must be ≤ 180');

const zLocation = z.object({
  latitude:  zLatitude,
  longitude: zLongitude,
  address:   z.string().trim().max(300).optional(),
}).strict().optional();

// ─── POST /tracking ───────────────────────────────────────────────────────────
const createTrackingEventSchema = z.object({
  tripId:    zObjectId,
  eventType: z.enum(ALL_TRACKING_EVENT_TYPES, {
    required_error:     'eventType is required',
    invalid_type_error: `eventType must be one of: ${ALL_TRACKING_EVENT_TYPES.join(', ')}`,
  }),
  location:   zLocation,
  notes:      z.string().trim().max(500, 'Notes must not exceed 500 characters').optional(),
  occurredAt: z
    .string()
    .refine((v) => !isNaN(Date.parse(v)), 'Invalid date — provide an ISO 8601 string')
    .optional(),
}).strict();

// ─── PATCH /tracking/:id ─────────────────────────────────────────────────────
// Only mutable fields: notes and location (eventType is immutable after creation)
const updateTrackingEventSchema = z.object({
  location: zLocation,
  notes:    z.string().trim().max(500).optional(),
}).strict();

// ─── GET /tracking (list query) ───────────────────────────────────────────────
const listTrackingQuerySchema = zPaginationQuery.extend({
  tripId:     zObjectId.optional(),
  farmerId:   zObjectId.optional(),
  providerId: zObjectId.optional(),
  eventType:  z.enum(ALL_TRACKING_EVENT_TYPES).optional(),
});

module.exports = {
  createTrackingEventSchema,
  updateTrackingEventSchema,
  listTrackingQuerySchema,
};
