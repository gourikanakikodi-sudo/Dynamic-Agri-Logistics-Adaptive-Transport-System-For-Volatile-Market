'use strict';

const { z } = require('zod');
const { zPaginationQuery } = require('../../utils/zodSchemas');
const { ALL_BOOKING_STATUSES } = require('../../constants/bookingStatus.constants');

// UUID v4 — transport requests and vehicles are PostgreSQL UUIDs since Step 5G/5E
const zUUID = z.string().regex(
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  'Invalid UUID format'
);

const createBookingSchema = z.object({
  requestId:    zUUID,
  vehicleId:    zUUID,
  matchingMode: z.enum(['MULTIFACTOR', 'NEAREST', 'CHEAPEST', 'MANUAL']).optional(),
}).strict();

const reasonSchema = z.object({
  reason: z.string().trim().max(300).optional(),
}).strict();

const listBookingsQuerySchema = zPaginationQuery.extend({
  status: z.enum(ALL_BOOKING_STATUSES).optional(),
});

module.exports = { createBookingSchema, reasonSchema, listBookingsQuerySchema };
