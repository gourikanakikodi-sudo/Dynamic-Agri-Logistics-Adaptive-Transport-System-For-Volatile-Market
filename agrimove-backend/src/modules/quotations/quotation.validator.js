'use strict';

const { z } = require('zod');
const { zObjectId, zPaginationQuery } = require('../../utils/zodSchemas');
const { ALL_QUOTATION_STATUSES, QUOTATION_STATUS } = require('../../constants/quotationStatus.constants');

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** ISO date string that can be parsed by Date constructor. */
const zIsoDate = z
  .string()
  .refine((v) => !isNaN(Date.parse(v)), 'Invalid date — provide an ISO 8601 string');

// ─── Base body shape (used by create; .partial() used for update) ─────────────
const quotationBodyShape = z.object({
  transportRequestId: zObjectId,

  proposedPrice: z.coerce
    .number({ required_error: 'proposedPrice is required', invalid_type_error: 'proposedPrice must be a number' })
    .positive('proposedPrice must be greater than zero'),

  currency: z.string().trim().length(3).toUpperCase()
    .refine((c) => c === 'INR', 'Only INR currency is supported')
    .optional(),

  vehicleId: zObjectId.optional(),

  estimatedPickupDate: zIsoDate.optional(),

  estimatedDeliveryDate: zIsoDate.optional(),

  notes: z.string().trim().max(1000, 'Notes must not exceed 1000 characters').optional(),
}).strict();

// ─── POST /quotations ─────────────────────────────────────────────────────────
const createQuotationSchema = quotationBodyShape.refine(
  (d) => {
    if (d.estimatedPickupDate && d.estimatedDeliveryDate) {
      return new Date(d.estimatedDeliveryDate) > new Date(d.estimatedPickupDate);
    }
    return true;
  },
  {
    message: 'estimatedDeliveryDate must be after estimatedPickupDate',
    path:    ['estimatedDeliveryDate'],
  }
);

// ─── PATCH /quotations/:id ────────────────────────────────────────────────────
const updateQuotationSchema = quotationBodyShape
  .omit({ transportRequestId: true }) // transportRequestId is immutable after creation
  .partial()
  .refine(
    (d) => {
      if (d.estimatedPickupDate && d.estimatedDeliveryDate) {
        return new Date(d.estimatedDeliveryDate) > new Date(d.estimatedPickupDate);
      }
      return true;
    },
    {
      message: 'estimatedDeliveryDate must be after estimatedPickupDate',
      path:    ['estimatedDeliveryDate'],
    }
  );

// ─── PATCH /quotations/:id/status ────────────────────────────────────────────
// Shipper actions: ACCEPTED, REJECTED
// Provider action: WITHDRAWN
const updateQuotationStatusSchema = z.object({
  status: z.enum(
    [QUOTATION_STATUS.ACCEPTED, QUOTATION_STATUS.REJECTED, QUOTATION_STATUS.WITHDRAWN],
    {
      required_error: 'status is required',
      invalid_type_error: 'status must be one of: ACCEPTED, REJECTED, WITHDRAWN',
    }
  ),
  reason: z.string().trim().max(300, 'Reason must not exceed 300 characters').optional(),
}).strict();

// ─── GET /quotations (list) ───────────────────────────────────────────────────
const listQuotationsQuerySchema = zPaginationQuery.extend({
  status:             z.enum(ALL_QUOTATION_STATUSES).optional(),
  transportRequestId: zObjectId.optional(),
  providerId:         zObjectId.optional(),
});

module.exports = {
  createQuotationSchema,
  updateQuotationSchema,
  updateQuotationStatusSchema,
  listQuotationsQuerySchema,
};
