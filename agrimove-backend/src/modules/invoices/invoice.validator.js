'use strict';

const { z } = require('zod');
const { zObjectId, zPaginationQuery } = require('../../utils/zodSchemas');
const { ALL_INVOICE_STATUSES, INVOICE_STATUS } = require('../../constants/invoiceStatus.constants');

const zIsoDate = z
  .string()
  .refine((v) => !isNaN(Date.parse(v)), 'Invalid date — provide an ISO 8601 string');

const zLineItem = z.object({
  description: z.string().trim().min(1).max(200),
  quantity:    z.coerce.number().min(0),
  unitPrice:   z.coerce.number().min(0),
}).strict();

// ─── POST /invoices ──────────────────────────────────────────────────────────
const createInvoiceSchema = z.object({
  tripId:    zObjectId,
  lineItems: z.array(zLineItem).min(1, 'At least one line item is required'),
  taxRate:   z.coerce.number().min(0).max(100).optional(),
  dueDate:   zIsoDate.optional(),
  notes:     z.string().trim().max(1000).optional(),
  currency:  z.string().trim().length(3).toUpperCase().optional(),
}).strict();

// ─── PATCH /invoices/:id ────────────────────────────────────────────────────
const updateInvoiceSchema = z.object({
  lineItems: z.array(zLineItem).min(1).optional(),
  taxRate:   z.coerce.number().min(0).max(100).optional(),
  dueDate:   zIsoDate.optional(),
  notes:     z.string().trim().max(1000).optional(),
}).strict();

// ─── PATCH /invoices/:id/status ─────────────────────────────────────────────
const updateInvoiceStatusSchema = z.object({
  status:        z.enum([
    INVOICE_STATUS.ISSUED,
    INVOICE_STATUS.PAID,
    INVOICE_STATUS.OVERDUE,
    INVOICE_STATUS.CANCELLED,
    INVOICE_STATUS.DISPUTED,
  ], { required_error: 'status is required' }),
  disputeReason: z.string().trim().max(500).optional(),
  paidAt:        zIsoDate.optional(),
}).strict();

// ─── POST /invoices/:id/pod ─────────────────────────────────────────────────
const uploadPodSchema = z.object({
  podUrl: z.string().trim().url('Must be a valid URL').min(1),
}).strict();

// ─── GET /invoices ──────────────────────────────────────────────────────────
const listInvoicesQuerySchema = zPaginationQuery.extend({
  status:     z.enum(ALL_INVOICE_STATUSES).optional(),
  farmerId:   zObjectId.optional(),
  providerId: zObjectId.optional(),
  tripId:     zObjectId.optional(),
  bookingId:  zObjectId.optional(),
  requestId:  zObjectId.optional(),
});

module.exports = {
  createInvoiceSchema,
  updateInvoiceSchema,
  updateInvoiceStatusSchema,
  uploadPodSchema,
  listInvoicesQuerySchema,
};
