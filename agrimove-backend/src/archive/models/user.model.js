'use strict';

/**
 * User Model
 *
 * Central identity document for every platform participant.
 *
 * GeoJSON design:
 *   MongoDB's 2dsphere index requires either a valid, complete GeoJSON object
 *   { type: 'Point', coordinates: [lng, lat] } OR the field to be completely
 *   absent from the document. An empty object {}, null, or partial GeoJSON
 *   causes a "Can't extract geo keys" error at insert/update time.
 *
 *   Solution:
 *     - `coordinates` is NOT included in addressSchema at all.
 *     - It is stored at the path `address.coordinates` via `userSchema.path()`
 *       as a strict Mixed type — Mongoose will not auto-initialise it.
 *     - A pre-save hook strips `address.coordinates` if it is falsy or empty,
 *       ensuring the path is completely absent when not set.
 *     - The 2dsphere index is sparse: true so MongoDB skips absent paths.
 */

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { ALL_ROLES } = require('../../constants/roles.constants');
const config = require('../../config/env');

// ─── Address Sub-Schema ───────────────────────────────────────────────────────
// Do NOT include 'coordinates' here. It is added via userSchema.path() below
// as a Mixed field so Mongoose never auto-creates an empty sub-object.

const addressSchema = new mongoose.Schema(
  {
    street:  { type: String, trim: true, maxlength: 200, default: '' },
    city:    { type: String, trim: true, maxlength: 100, default: '' },
    state:   { type: String, trim: true, maxlength: 100, default: '' },
    pinCode: {
      type:    String,
      trim:    true,
      match:   [/^\d{6}$/, 'PIN code must be exactly 6 digits'],
      default: '',
    },
  },
  { _id: false }
);

// ─── Notification Preferences Sub-Schema ─────────────────────────────────────

const notificationPreferencesSchema = new mongoose.Schema(
  {
    emailOnStatusChange: { type: Boolean, default: true },
    emailOnInvoice:      { type: Boolean, default: true },
    emailOnAnnouncement: { type: Boolean, default: true },
  },
  { _id: false }
);

// ─── Avatar Sub-Schema ────────────────────────────────────────────────────────

const avatarSchema = new mongoose.Schema(
  {
    url:      { type: String, default: '' },
    publicId: { type: String, default: '' },
  },
  { _id: false }
);

// ─── Main User Schema ─────────────────────────────────────────────────────────

const userSchema = new mongoose.Schema(
  {
    // ── Identity ──────────────────────────────────────────────────────────────
    fullName: {
      type:      String,
      required:  [true, 'Full name is required'],
      trim:      true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [100, 'Name must not exceed 100 characters'],
    },
    email: {
      type:      String,
      required:  [true, 'Email is required'],
      unique:    true,
      trim:      true,
      lowercase: true,
      match:     [/^\S+@\S+\.\S+$/, 'Please provide a valid email address'],
    },
    phone: {
      type:     String,
      required: [true, 'Phone number is required'],
      trim:     true,
      unique:   true,
      match:    [/^[6-9]\d{9}$/, 'Please provide a valid 10-digit mobile number'],
    },

    // ── Auth credentials ──────────────────────────────────────────────────────
    password: {
      type:      String,
      required:  [true, 'Password is required'],
      minlength: [8, 'Password must be at least 8 characters'],
      select:    false,
    },
    role: {
      type:     String,
      required: [true, 'Role is required'],
      enum:     { values: ALL_ROLES, message: 'Invalid role: {VALUE}' },
    },

    // ── Profile ───────────────────────────────────────────────────────────────
    avatar:  { type: avatarSchema, default: () => ({}) },
    address: { type: addressSchema, default: () => ({}) },

    // ── Account status ────────────────────────────────────────────────────────
    status: {
      type:    String,
      enum:    ['ACTIVE', 'INACTIVE', 'SUSPENDED', 'PENDING_VERIFICATION'],
      default: 'PENDING_VERIFICATION',
    },

    // ── Email verification ────────────────────────────────────────────────────
    isEmailVerified:            { type: Boolean, default: false },
    emailVerificationOTP:       { type: String, select: false },
    emailVerificationOTPExpiry: { type: Date,   select: false },

    // ── Password reset ────────────────────────────────────────────────────────
    passwordResetOTP:       { type: String, select: false },
    passwordResetOTPExpiry: { type: Date,   select: false },

    // ── OTP brute-force protection ────────────────────────────────────────────
    // Tracks failed OTP attempts across both emailVerification and passwordReset flows.
    // A single lock (otpLockedUntil) covers the whole account — if someone is
    // brute-forcing any OTP on this account, all OTP flows are locked.
    // These fields are never returned in API responses (select: false).
    emailOTPAttempts:    { type: Number, default: 0, select: false },
    passwordOTPAttempts: { type: Number, default: 0, select: false },
    otpLockedUntil:      { type: Date,   default: null, select: false },

    // ── Session management ────────────────────────────────────────────────────
    refreshTokens: { type: [String], default: [], select: false },

    // ── Notification preferences ──────────────────────────────────────────────
    notificationPreferences: {
      type:    notificationPreferencesSchema,
      default: () => ({}),
    },

    // ── FCM device tokens ─────────────────────────────────────────────────────
    // Each entry = one device/browser session.
    // Stored with select:false so they are never accidentally returned by
    // generic user queries. Use $pull/$addToSet to add/remove atomically.
    fcmTokens: {
      type:    [{
        token:     { type: String, required: true, trim: true },
        platform:  {
          type: String,
          enum: ['ANDROID', 'IOS', 'WEB'],
        },
        updatedAt: { type: Date, default: Date.now },
      }],
      default: [],
      select:  false,   // Never returned by default
    },

    // ── Activity tracking ─────────────────────────────────────────────────────
    lastLoginAt: { type: Date },
    loginCount:  { type: Number, default: 0, min: 0 },

    // ── Soft delete ───────────────────────────────────────────────────────────
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date,    default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// ─── GeoJSON coordinates path — Mixed, no default ────────────────────────────
//
// We add `address.coordinates` as a Mixed path AFTER the schema is created.
// This means Mongoose knows the path exists but will NOT auto-create it when
// the `address` default `{}` is applied. The field only appears in the stored
// document when a caller explicitly sets it to a valid GeoJSON Point object.
//
// This is the only reliable way to keep coordinates optional under an embedded
// sub-schema while also having a sparse 2dsphere index on that path.
userSchema.path('address').schema.add({
  coordinates: { type: mongoose.Schema.Types.Mixed },
});

// ─── Indexes ──────────────────────────────────────────────────────────────────
userSchema.index({ role: 1, status: 1 });
userSchema.index({ status: 1 });
userSchema.index({ isDeleted: 1 });
// sparse: true — MongoDB skips documents where address.coordinates is absent.
// This works only if address.coordinates is completely absent (undefined/missing
// key), NOT if it is null or {}.
// The pre-save hook below ensures absence when coordinates are not provided.
userSchema.index({ 'address.coordinates': '2dsphere' }, { sparse: true });

// ─── Pre-save Hook: Strip empty/invalid coordinates ──────────────────────────
//
// Protects against invalid GeoJSON being passed at creation time.
// When called via new User(...).save(), the hook runs synchronously before
// the insert. For Mixed paths, we must use $unset via the internal op map.
// The most reliable approach: if coordinates is present but invalid, we
// remove it from the address object's raw _doc before Mongoose serializes.
userSchema.pre('save', function (next) {
  if (!this.address) { return next(); }

  const coords = this.address.coordinates;
  if (coords === undefined || coords === null) { return next(); }

  const isValid =
    coords.type === 'Point' &&
    Array.isArray(coords.coordinates) &&
    coords.coordinates.length === 2 &&
    typeof coords.coordinates[0] === 'number' &&
    typeof coords.coordinates[1] === 'number' &&
    coords.coordinates[0] >= -180 && coords.coordinates[0] <= 180 &&
    coords.coordinates[1] >= -90  && coords.coordinates[1] <= 90;

  if (!isValid) {
    // Access the internal _doc directly to remove the key before serialisation.
    // This is the only reliable method for Mixed sub-fields in Mongoose 8.x
    // when the invalid value was set at document construction time.
    if (this.address._doc) {
      delete this.address._doc.coordinates;
    }
    // Also remove from the hydrated object
    const addrDoc = this.$__getValue('address');
    if (addrDoc && addrDoc._doc) {
      delete addrDoc._doc.coordinates;
    }
  }

  next();
});

// ─── Pre-save Hook: Password Hashing ─────────────────────────────────────────
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) { return next(); }
  this.password = await bcrypt.hash(this.password, config.bcrypt.saltRounds);
  next();
});

// ─── Instance Methods ─────────────────────────────────────────────────────────

userSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

userSchema.methods.toSafeObject = function () {
  const obj = this.toObject();
  delete obj.password;
  delete obj.refreshTokens;
  delete obj.emailVerificationOTP;
  delete obj.emailVerificationOTPExpiry;
  delete obj.passwordResetOTP;
  delete obj.passwordResetOTPExpiry;
  delete obj.emailOTPAttempts;
  delete obj.passwordOTPAttempts;
  delete obj.otpLockedUntil;
  return obj;
};

// ─── Query Middleware: Auto-exclude soft-deleted documents ────────────────────
const softDeleteFilter = function (next) {
  if (!this.getFilter().isDeleted) {
    this.where({ isDeleted: { $ne: true } });
  }
  next();
};

userSchema.pre('find', softDeleteFilter);
userSchema.pre('findOne', softDeleteFilter);
userSchema.pre('findOneAndUpdate', softDeleteFilter);
userSchema.pre('countDocuments', softDeleteFilter);

const User = mongoose.model('User', userSchema);
module.exports = User;
