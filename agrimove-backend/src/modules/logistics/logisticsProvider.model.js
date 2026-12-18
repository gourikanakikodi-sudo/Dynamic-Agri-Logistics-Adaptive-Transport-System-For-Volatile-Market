'use strict';

/**
 * LogisticsProvider Model
 *
 * Business profile for every provider on the platform.
 * Separate from the User document — User = identity, Provider = operational entity.
 *
 * Design decisions:
 *   - Documents array embedded: bounded size (~5 docs max), always read with profile
 *   - rating is denormalized embedded object: avoids aggregation on every card render
 *   - serviceZones is an array of strings (district/region names)
 *   - Soft delete mirrors User model strategy
 */

const mongoose = require('mongoose');
const {
  ALL_PROVIDER_TYPES,
  ALL_PROVIDER_VERIFICATION_STATUSES,
  ALL_PROVIDER_DOC_TYPES,
} = require('../../constants/providerTypes.constants');

// ─── Business Document Sub-Schema ─────────────────────────────────────────────
const providerDocSchema = new mongoose.Schema(
  {
    docType:    { type: String, enum: ALL_PROVIDER_DOC_TYPES, required: true },
    url:        { type: String, required: true },
    publicId:   { type: String, required: true },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: true } // _id needed so we can delete individual docs by ID
);

// ─── Logo Sub-Schema ───────────────────────────────────────────────────────────
const logoSchema = new mongoose.Schema(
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

// ─── Main Provider Schema ──────────────────────────────────────────────────────
const logisticsProviderSchema = new mongoose.Schema(
  {
    // Link to User account (the account manager / owner)
    userId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: [true, 'User ID is required'],
      unique:   true,
    },

    // Business classification
    providerType: {
      type:     String,
      required: [true, 'Provider type is required'],
      enum:     { values: ALL_PROVIDER_TYPES, message: 'Invalid provider type: {VALUE}' },
    },

    // Company identity
    companyName: {
      type:      String,
      required:  [true, 'Company name is required'],
      trim:      true,
      minlength: [2, 'Company name must be at least 2 characters'],
      maxlength: [150, 'Company name must not exceed 150 characters'],
    },
    ownerName: {
      type:      String,
      required:  [true, 'Owner name is required'],
      trim:      true,
      maxlength: [100, 'Owner name must not exceed 100 characters'],
    },

    // Optional registrations
    registrationNumber: { type: String, trim: true, maxlength: 50, default: '' },
    gstNumber: {
      type:  String,
      trim:  true,
      uppercase: true,
      match: [/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$|^$/, 'Invalid GST number format'],
    },
    panNumber: {
      type:  String,
      trim:  true,
      uppercase: true,
      match: [/^[A-Z]{5}[0-9]{4}[A-Z]{1}$|^$/, 'Invalid PAN number format'],
    },

    // Branding
    logo: { type: logoSchema, default: () => ({}) },

    // Contact
    contactEmail: {
      type:      String,
      required:  [true, 'Contact email is required'],
      trim:      true,
      lowercase: true,
      match:     [/^\S+@\S+\.\S+$/, 'Invalid email format'],
    },
    contactPhone: {
      type:     String,
      required: [true, 'Contact phone is required'],
      trim:     true,
      match:    [/^[6-9]\d{9}$/, 'Invalid phone number'],
    },

    // Address
    address: {
      street:  { type: String, trim: true, default: '' },
      city:    { type: String, trim: true, default: '' },
      state:   { type: String, trim: true, default: '' },
      pinCode: { type: String, trim: true, match: [/^\d{6}$|^$/, 'Invalid PIN code'] },
    },

    // Operational zones
    serviceZones: {
      type:     [String],
      default:  [],
      validate: {
        validator: (arr) => arr.length > 0,
        message:   'At least one service zone is required',
      },
    },

    // Admin verification
    verificationStatus: {
      type:    String,
      enum:    { values: ALL_PROVIDER_VERIFICATION_STATUSES, message: 'Invalid verification status' },
      default: 'PENDING',
    },
    verifiedAt:      { type: Date, default: null },
    verifiedBy:      { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    rejectionReason: { type: String, trim: true, maxlength: 500, default: '' },

    // Business documents (embedded — bounded array)
    documents: { type: [providerDocSchema], default: [] },

    // Aggregated metrics (updated by invoice/review services)
    rating:       { type: ratingSchema, default: () => ({}) },
    totalTrips:   { type: Number, default: 0, min: 0 },
    totalRevenue: { type: Number, default: 0, min: 0 },

    // Operational state
    isActive: { type: Boolean, default: false },

    // Soft delete
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// ─── Indexes ───────────────────────────────────────────────────────────────────
logisticsProviderSchema.index({ verificationStatus: 1 });
logisticsProviderSchema.index({ serviceZones: 1 });
logisticsProviderSchema.index({ isActive: 1, verificationStatus: 1 });
logisticsProviderSchema.index({ 'rating.average': -1 });
logisticsProviderSchema.index({ isDeleted: 1 });

// ─── Soft delete query filter ──────────────────────────────────────────────────
const softDeleteFilter = function (next) {
  if (!this.getFilter().isDeleted) {
    this.where({ isDeleted: { $ne: true } });
  }
  next();
};

logisticsProviderSchema.pre('find', softDeleteFilter);
logisticsProviderSchema.pre('findOne', softDeleteFilter);
logisticsProviderSchema.pre('findOneAndUpdate', softDeleteFilter);
logisticsProviderSchema.pre('countDocuments', softDeleteFilter);

const LogisticsProvider = mongoose.model('LogisticsProvider', logisticsProviderSchema);

module.exports = LogisticsProvider;
