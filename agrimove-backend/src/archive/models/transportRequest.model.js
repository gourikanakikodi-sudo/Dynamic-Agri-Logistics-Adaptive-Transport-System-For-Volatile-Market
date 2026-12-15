'use strict';

const mongoose = require('mongoose');
const { ALL_VEHICLE_TYPES } = require('../../constants/vehicleTypes.constants');
const { ALL_REQUEST_STATUSES, REQUEST_STATUS } = require('../../constants/requestStatus.constants');

// Reusable location sub-schema
const locationSchema = new mongoose.Schema(
  {
    address:     { type: String, required: true, trim: true },
    city:        { type: String, trim: true },
    state:       { type: String, trim: true },
    coordinates: { type: mongoose.Schema.Types.Mixed }, // [lng, lat] — optional GeoJSON
  },
  { _id: false }
);

// Embedded matching result per candidate vehicle — stored for research evaluation
const matchResultSchema = new mongoose.Schema(
  {
    vehicleId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle' },
    providerId:  { type: mongoose.Schema.Types.ObjectId, ref: 'LogisticsProvider' },
    overallScore:     { type: Number },
    rank:             { type: Number },
    scoreBreakdown: {
      capacity:         { type: Number },
      cost:             { type: Number },
      rating:           { type: Number },
      reliability:      { type: Number },
      perishability:    { type: Number },
      deadline:         { type: Number },
      distance:         { type: Number },
    },
    estimatedCost:    { type: Number },
    reason:           { type: String },
  },
  { _id: false }
);

const transportRequestSchema = new mongoose.Schema(
  {
    requesterId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: true,
      index:    true,
    },
    cropId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'Crop',
      required: [true, 'Crop is required'],
    },
    // Denormalized for display without extra joins
    cropName:           { type: String, trim: true },
    cropCategory:       { type: String, trim: true },
    perishabilityLevel: { type: String, trim: true },

    quantityTonnes: { type: Number, required: true, min: 0.1 },
    unit:           { type: String, enum: ['TONNE', 'KG', 'QUINTAL'], default: 'TONNE' },

    pickupLocation: { type: locationSchema, required: true },
    destination:    { type: locationSchema, required: true },

    requestedPickupTime: { type: Date, required: true },
    deliveryDeadline:    { type: Date, required: true },

    preferredVehicleType: { type: String, enum: ALL_VEHICLE_TYPES },
    budgetMax:            { type: Number, min: 0 },
    specialRequirements:  { type: String, trim: true, maxlength: 500 },
    notes:                { type: String, trim: true, maxlength: 1000 },

    status: {
      type:    String,
      enum:    { values: ALL_REQUEST_STATUSES, message: 'Invalid status: {VALUE}' },
      default: REQUEST_STATUS.DRAFT,
      index:   true,
    },

    // Populated after matching engine runs
    matchingResults: { type: [matchResultSchema], default: [] },

    // Set when a booking is created from this request
    bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', default: null },

    cancellationReason: { type: String, trim: true, maxlength: 300 },
  },
  { timestamps: true, versionKey: false }
);

transportRequestSchema.index({ requesterId: 1, status: 1 });
transportRequestSchema.index({ status: 1, deliveryDeadline: 1 });

const TransportRequest = mongoose.model('TransportRequest', transportRequestSchema);
module.exports = TransportRequest;
