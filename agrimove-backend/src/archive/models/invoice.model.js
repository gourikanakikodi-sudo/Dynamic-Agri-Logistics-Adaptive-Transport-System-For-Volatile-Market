'use strict';

const mongoose = require('mongoose');
const { ALL_INVOICE_STATUSES, INVOICE_STATUS } = require('../../constants/invoiceStatus.constants');

// ─── Line item sub-schema ─────────────────────────────────────────────────────
const lineItemSchema = new mongoose.Schema(
  {
    description: { type: String, required: true, trim: true, maxlength: 200 },
    quantity:    { type: Number, required: true, min: 0 },
    unitPrice:   { type: Number, required: true, min: 0 },
    total:       { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

// ─── Main invoice schema ──────────────────────────────────────────────────────
const invoiceSchema = new mongoose.Schema(
  {
    // ── Relationships ─────────────────────────────────────────────────────────
    tripId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'Trip',
      required: [true, 'Trip ID is required'],
      unique:   true,           // One invoice per trip
      index:    true,
    },
    bookingId: {
      type:  mongoose.Schema.Types.ObjectId,
      ref:   'Booking',
    },
    requestId: {
      type:  mongoose.Schema.Types.ObjectId,
      ref:   'TransportRequest',
    },
    farmerId: {
      type:  mongoose.Schema.Types.ObjectId,
      ref:   'User',
      required: [true, 'Farmer ID is required'],
      index: true,
    },
    providerId: {
      type:  mongoose.Schema.Types.ObjectId,
      ref:   'LogisticsProvider',
      required: [true, 'Provider ID is required'],
      index: true,
    },

    // ── Invoice numbering ─────────────────────────────────────────────────────
    invoiceNumber: {
      type:     String,
      required: [true, 'Invoice number is required'],
      unique:   true,
      trim:     true,
    },

    // ── Financials ────────────────────────────────────────────────────────────
    lineItems:   { type: [lineItemSchema], default: [] },
    subtotal:    { type: Number, required: true, min: 0 },
    taxRate:     { type: Number, default: 0, min: 0, max: 100 }, // percent
    taxAmount:   { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    currency:    { type: String, default: 'INR', uppercase: true, trim: true, maxlength: 3 },

    // ── Status ────────────────────────────────────────────────────────────────
    status: {
      type:    String,
      enum:    { values: ALL_INVOICE_STATUSES, message: 'Invalid status: {VALUE}' },
      default: INVOICE_STATUS.DRAFT,
      index:   true,
    },

    // ── Dates ─────────────────────────────────────────────────────────────────
    issuedAt:  { type: Date },
    dueDate:   { type: Date },
    paidAt:    { type: Date },

    // ── Dispute / resolution ──────────────────────────────────────────────────
    disputeReason: { type: String, trim: true, maxlength: 500 },

    // ── Notes ─────────────────────────────────────────────────────────────────
    notes: { type: String, trim: true, maxlength: 1000, default: '' },

    // ── Proof of delivery ─────────────────────────────────────────────────────
    podUrl:      { type: String, trim: true },
    podUploadedAt: { type: Date },
  },
  {
    timestamps:  true,
    versionKey:  false,
  }
);

invoiceSchema.index({ farmerId: 1, status: 1 });
invoiceSchema.index({ providerId: 1, status: 1 });
invoiceSchema.index({ status: 1, dueDate: 1 });

const Invoice = mongoose.model('Invoice', invoiceSchema);
module.exports = Invoice;
