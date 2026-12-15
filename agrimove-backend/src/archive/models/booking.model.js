'use strict';

const mongoose = require('mongoose');
const { ALL_BOOKING_STATUSES, BOOKING_STATUS } = require('../../constants/bookingStatus.constants');

const bookingSchema = new mongoose.Schema(
  {
    requestId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'TransportRequest',
      required: true,
      unique:   true, // One booking per transport request
    },
    farmerId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: true,
    },
    vehicleId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'Vehicle',
      required: true,
    },
    providerId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'LogisticsProvider',
      required: true,
    },
    // Denormalized matching score for research analysis
    matchingScore:   { type: Number },
    scoreBreakdown:  { type: mongoose.Schema.Types.Mixed, default: {} },
    matchingMode:    { type: String, enum: ['MULTIFACTOR', 'NEAREST', 'CHEAPEST', 'MANUAL'], default: 'MULTIFACTOR' },

    estimatedCost:       { type: Number },
    agreedCost:          { type: Number },

    status: {
      type:    String,
      enum:    { values: ALL_BOOKING_STATUSES, message: 'Invalid status: {VALUE}' },
      default: BOOKING_STATUS.PENDING,
      index:   true,
    },

    // Timestamps for lifecycle events
    confirmedAt:  { type: Date },
    rejectedAt:   { type: Date },
    cancelledAt:  { type: Date },
    completedAt:  { type: Date },

    rejectionReason:    { type: String, trim: true, maxlength: 300 },
    cancellationReason: { type: String, trim: true, maxlength: 300 },

    // Set after trip is created
    tripId: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', default: null },
  },
  { timestamps: true, versionKey: false }
);

bookingSchema.index({ farmerId: 1, status: 1 });
bookingSchema.index({ providerId: 1, status: 1 });
bookingSchema.index({ vehicleId: 1, status: 1 });

const Booking = mongoose.model('Booking', bookingSchema);
module.exports = Booking;
