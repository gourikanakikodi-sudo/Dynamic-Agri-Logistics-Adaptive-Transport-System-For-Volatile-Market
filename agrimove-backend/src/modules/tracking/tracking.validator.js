'use strict';

const { z } = require('zod');
const { zPaginationQuery } = require('../../utils/zodSchemas');
const {
  ALL_TRACKING_EVENT_TYPES,
} = require('../../constants/trackingStatus.constants');

// ─── Shared sub-schemas ───────────────────────────────────────────────────────

const zLatitude  = z.coerce.number().min(-90,  'Latitude must be ≥ -90').max(90,  'Latitude must be ≤ 90');
const zLongitude = z.coerce.number().min(-180, 'Longitude must be ≥ -180').max(180, 'Longitude must be ≤ 180');
const zUUID = z.string().regex(
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  'Invalid UUID format'
);

const zLocation = z.object({
  latitude:  zLatitude.optional(),
  longitude: zLongitude.optional(),
  address:   z.string().trim().max(300).optional(),
}).strict().refine(
  (location) =>
    (location.latitude === undefined) === (location.longitude === undefined) ||
    (location.latitude !== undefined && location.longitude !== undefined),
  'Latitude and longitude must be provided together'
).refine(
  (location) =>
    location.latitude !== undefined ||
    location.longitude !== undefined ||
    Boolean(location.address),
  'Location must include coordinates or an address'
).optional();

// ─── POST /tracking ───────────────────────────────────────────────────────────
const createTrackingEventSchema = z.object({
  tripId:    zUUID,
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
  tripId:     zUUID.optional(),
  farmerId:   zUUID.optional(),
  providerId: zUUID.optional(),
  eventType:  z.enum(ALL_TRACKING_EVENT_TYPES).optional(),
});

module.exports = {
  createTrackingEventSchema,
  updateTrackingEventSchema,
  listTrackingQuerySchema,
};
