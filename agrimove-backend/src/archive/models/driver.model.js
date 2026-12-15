'use strict';

/**
 * Driver Model
 *
 * Professional profile for every driver registered under a logistics provider.
 *
 * GeoJSON design for currentLocation:
 *   Same pattern as user.model.js address.coordinates.
 *   currentLocation is NOT defined in the main schema body.
 *   It is added as a Mixed path after schema creation so Mongoose never
 *   auto-initialises it. A pre-save hook strips invalid/empty values.
 *   The 2dsphere index is sparse: true.
 *
 *   Valid stored form:
 *   { type: 'Point', coordinates: [longitude, latitude], updatedAt: Date }
 */

const mongoose = require('mongoose');
const {
  ALL_DRIVER_AVAILABILITIES,
  ALL_DRIVER_VERIFICATION_STATUSES,
  ALL_LICENSE_TYPES,
} = require('../../constants/driverStatus.constants');

// ─── License Document Sub-Schema ──────────────────────────────────────────────
const licenseDocSchema = new mongoose.Schema(
  {
    url:      { type: String, default: '' },
    publicId: { type: String, default: '' },
  },
  { _id: false }
);

// ─── Rating Sub-Schema ─────────────────────────────────────────────────────────
const ratingSchema = new mongoose.Schema(
  {
    average: { type: Number, default: 0, min: 0, max: 5 },
    count:   { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

// ─── Main Driver Schema ───────────────────────────────────────────────────────
const driverSchema = new mongoose.Schema(
  {
    // Links
    userId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: true,
      unique:   true,
    },
    providerId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'LogisticsProvider',
      required: [true, 'Provider ID is required'],
      index:    true,
    },

    // Internal employee ID assigned by provider (optional)
    employeeId: { type: String, trim: true, maxlength: 30, default: '' },

    // Professional credentials
    licenseNumber: {
      type:      String,
      required:  [true, 'License number is required'],
      trim:      true,
      uppercase: true,
      match:     [/^[A-Z]{2}[0-9]{2}[0-9]{11}$/, 'License number format: XX00-XXXXXXXXXXX'],
    },
    licenseType: {
      type:     String,
      required: [true, 'License type is required'],
      enum:     { values: ALL_LICENSE_TYPES, message: 'Invalid license type: {VALUE}' },
    },
    licenseExpiry: {
      type:     Date,
      required: [true, 'License expiry date is required'],
      validate: {
        validator: (d) => d > new Date(),
        message:   'License expiry date must be in the future',
      },
    },
    licenseDoc: { type: licenseDocSchema, default: () => ({}) },

    // Current assignment
    assignedVehicleId: {
      type:    mongoose.Schema.Types.ObjectId,
      ref:     'Vehicle',
      default: null,
    },
    currentShipmentId: {
      type:    mongoose.Schema.Types.ObjectId,
      ref:     'Shipment',
      default: null,
    },

    // Operational state
    availability: {
      type:    String,
      enum:    { values: ALL_DRIVER_AVAILABILITIES, message: 'Invalid availability: {VALUE}' },
      default: 'AVAILABLE',
    },

    // NOTE: currentLocation is NOT defined here.
    // It is added below via driverSchema.add() as Mixed to prevent
    // Mongoose from auto-creating an invalid empty GeoJSON object.
    // See GeoJSON design note at the top of this file.

    // Admin/provider verification
    verificationStatus: {
      type:    String,
      enum:    { values: ALL_DRIVER_VERIFICATION_STATUSES, message: 'Invalid status: {VALUE}' },
      default: 'PENDING',
    },

    // Performance metrics
    totalTrips: { type: Number, default: 0, min: 0 },
    rating:     { type: ratingSchema, default: () => ({}) },

    // Employment
    isActive:  { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date,    default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// ─── currentLocation path — Mixed, no default ────────────────────────────────
// Added after schema creation so Mongoose never auto-initialises this field.
// Only present in the document when valid GPS coordinates have been set.
driverSchema.add({
  currentLocation: { type: mongoose.Schema.Types.Mixed },
});

// ─── Indexes ───────────────────────────────────────────────────────────────────
driverSchema.index({ providerId: 1, availability: 1 });
driverSchema.index({ availability: 1 });
driverSchema.index({ licenseExpiry: 1 });
// sparse: true — MongoDB skips documents where currentLocation is absent.
driverSchema.index({ currentLocation: '2dsphere' }, { sparse: true });
driverSchema.index({ isDeleted: 1 });

// ─── Pre-save Hook: Strip empty/invalid currentLocation ──────────────────────
driverSchema.pre('save', function (next) {
  const loc = this.currentLocation;
  if (loc === undefined) { return next(); } // Already absent — nothing to do

  const isValid =
    loc !== null &&
    loc.type === 'Point' &&
    Array.isArray(loc.coordinates) &&
    loc.coordinates.length === 2 &&
    typeof loc.coordinates[0] === 'number' &&
    typeof loc.coordinates[1] === 'number' &&
    loc.coordinates[0] >= -180 && loc.coordinates[0] <= 180 &&
    loc.coordinates[1] >= -90  && loc.coordinates[1] <= 90;

  if (!isValid) {
    this.set('currentLocation', undefined);
  }

  next();
});

// ─── Soft delete query filter ──────────────────────────────────────────────────
const softDeleteFilter = function (next) {
  if (!this.getFilter().isDeleted) {
    this.where({ isDeleted: { $ne: true } });
  }
  next();
};
driverSchema.pre('find', softDeleteFilter);
driverSchema.pre('findOne', softDeleteFilter);
driverSchema.pre('findOneAndUpdate', softDeleteFilter);
driverSchema.pre('countDocuments', softDeleteFilter);

const Driver = mongoose.model('Driver', driverSchema);
module.exports = Driver;
