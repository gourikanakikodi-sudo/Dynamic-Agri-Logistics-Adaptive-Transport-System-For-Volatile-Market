'use strict';

const mongoose = require('mongoose');
const { ALL_TRIP_STATUSES, TRIP_STATUS } = require('../../constants/tripStatus.constants');

const tripSchema = new mongoose.Schema(
  {
    bookingId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'Booking',
      required: true,
      unique:   true,
    },
    requestId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'TransportRequest',
      required: true,
    },
    vehicleId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'Vehicle',
      required: true,
    },
    driverId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'Driver',
    },
    providerId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'LogisticsProvider',
      required: true,
    },
    farmerId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: true,
    },

    status: {
      type:    String,
      enum:    { values: ALL_TRIP_STATUSES, message: 'Invalid status: {VALUE}' },
      default: TRIP_STATUS.ASSIGNED,
      index:   true,
    },

    // Timestamps for lifecycle events
    acceptedAt:   { type: Date },
    startedAt:    { type: Date },
    deliveredAt:  { type: Date },
    cancelledAt:  { type: Date },

    cancellationReason: { type: String, trim: true, maxlength: 300 },

    // Delivery confirmation
    deliveryNotes:    { type: String, trim: true, maxlength: 500 },
    proofDocumentUrl: { type: String },

    // Formal delivery confirmation — filled by the farmer/receiver after driver marks DELIVERED
    deliveryConfirmation: {
      confirmedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      confirmedAt:   { type: Date },
      notes:         { type: String, trim: true, maxlength: 500 },
      proofUrl:      { type: String },
      isConfirmed:   { type: Boolean, default: false },
    },
  },
  { timestamps: true, versionKey: false }
);

tripSchema.index({ providerId: 1, status: 1 });
tripSchema.index({ farmerId: 1, status: 1 });
// NOTE: bookingId has unique:true which already creates an index.
// Do NOT add tripSchema.index({ bookingId: 1 }) — it would be a duplicate.

const Trip = mongoose.model('Trip', tripSchema);
module.exports = Trip;
