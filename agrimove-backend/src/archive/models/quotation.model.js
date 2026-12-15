'use strict';

const mongoose = require('mongoose');
const {
  ALL_QUOTATION_STATUSES,
  QUOTATION_STATUS,
} = require('../../constants/quotationStatus.constants');

/**
 * Quotation Model
 *
 * A Quotation is an offer submitted by a verified LogisticsProvider
 * in response to an OPEN TransportRequest.
 *
 * Relationships:
 *   transportRequestId → TransportRequest._id
 *   providerId         → LogisticsProvider._id
 */
const quotationSchema = new mongoose.Schema(
  {
    // ── Relationships ─────────────────────────────────────────────────────────
    transportRequestId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'TransportRequest',
      required: [true, 'Transport request ID is required'],
      index:    true,
    },
    providerId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'LogisticsProvider',
      required: [true, 'Provider ID is required'],
      index:    true,
    },

    // ── Pricing & timing ─────────────────────────────────────────────────────
    proposedPrice: {
      type:     Number,
      required: [true, 'Proposed price is required'],
      min:      [0.01, 'Proposed price must be greater than zero'],
    },

    estimatedPickupDate: {
      type: Date,
    },

    estimatedDeliveryDate: {
      type: Date,
    },

    // ── Supplementary text ────────────────────────────────────────────────────
    notes: {
      type:      String,
      trim:      true,
      maxlength: [1000, 'Notes must not exceed 1000 characters'],
      default:   '',
    },

    // ── Status ────────────────────────────────────────────────────────────────
    status: {
      type:    String,
      enum:    { values: ALL_QUOTATION_STATUSES, message: 'Invalid status: {VALUE}' },
      default: QUOTATION_STATUS.PENDING,
      index:   true,
    },
  },
  {
    timestamps: true,   // createdAt, updatedAt
    versionKey: false,
  }
);

// ── Compound indexes ─────────────────────────────────────────────────────────
// Supports: "find all quotations for a given request" (most common query)
quotationSchema.index({ transportRequestId: 1, status: 1 });

// Supports: "find all quotations submitted by a given provider"
quotationSchema.index({ providerId: 1, status: 1 });

// Unique constraint: one ACTIVE (non-terminal) quotation per provider per request.
// Enforced in the service layer (not a DB unique index) because terminal statuses
// must allow a provider to re-quote after withdrawal.

const Quotation = mongoose.model('Quotation', quotationSchema);
module.exports = Quotation;
