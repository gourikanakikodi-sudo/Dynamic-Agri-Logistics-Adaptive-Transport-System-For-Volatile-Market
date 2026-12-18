'use strict';

const { z } = require('zod');
const { zPaginationQuery } = require('../../utils/zodSchemas');
const { ALL_TRIP_STATUSES } = require('../../constants/tripStatus.constants');
const { WORKFLOW_STAGES } = require('../../constants/tripWorkflow.constants');

// Driver IDs are PostgreSQL UUIDs since Step 5D
const zUUID = z.string().regex(
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  'Invalid UUID format'
);

const createTripSchema = z.object({
  driverId: zUUID.optional(),
}).strict();

const updateTripStatusSchema = z.object({
  status:        z.enum(ALL_TRIP_STATUSES),
  workflowStage: z.enum(WORKFLOW_STAGES).optional(),
  notes:         z.string().trim().max(500).optional(),
}).strict();

const listTripsQuerySchema = zPaginationQuery.extend({
  status: z.enum(ALL_TRIP_STATUSES).optional(),
});

const confirmDeliverySchema = z.object({
  notes:    z.string().trim().max(500).optional(),
  proofUrl: z.string().url('Must be a valid URL').optional(),
}).strict();

module.exports = {
  createTripSchema,
  updateTripStatusSchema,
  listTripsQuerySchema,
  confirmDeliverySchema,
  WORKFLOW_STAGES,
};
