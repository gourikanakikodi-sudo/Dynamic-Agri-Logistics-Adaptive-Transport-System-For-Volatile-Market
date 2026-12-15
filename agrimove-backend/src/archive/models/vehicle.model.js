'use strict';

/**
 * Vehicle Model
 *
 * Fleet registry for every logistics provider.
 * Documents and photos are embedded — bounded arrays, always read with vehicle.
 * assignedDriverId is a ref updated by the assignment service.
 */

const mongoose = require('mongoose');
const { ALL_VEHICLE_TYPES } = require('../../constants/vehicleTypes.constants');
const { ALL_VEHICLE_STATUSES } = require('../../constants/vehicleStatus.constants');

const vehicleDocSchema = new mongoose.Schema(
  {
    docType:    {
      type: String,
      enum: ['INSURANCE', 'FITNESS_CERT', 'PERMIT', 'PUC', 'OTHER'],
      required: true,
    },
    url:        { type: String, required: true },
    publicId:   { type: String, required: true },
    expiryDate: { type: Date },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const vehiclePhotoSchema = new mongoose.Schema(
  {
    url:      { type: String, required: true },
    publicId: { type: String, required: true },
  },
  { _id: true }
);

const vehicleSchema = new mongoose.Schema(
  {
    providerId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'LogisticsProvider',
      required: [true, 'Provider ID is required'],
      index:    true,
    },
    vehicleType: {
      type:     String,
      required: [true, 'Vehicle type is required'],
      enum:     { values: ALL_VEHICLE_TYPES, message: 'Invalid vehicle type: {VALUE}' },
    },
    make:  { type: String, required: [true, 'Make is required'], trim: true, maxlength: 50 },
    model: { type: String, required: [true, 'Model is required'], trim: true, maxlength: 50 },
    year:  {
      type:     Number,
      required: [true, 'Manufacturing year is required'],
      min:      [1990, 'Year must be 1990 or later'],
      // Custom validator so the current year is evaluated at validation time
      // not at schema load time (avoiding the static max: [new Date().getFullYear()] bug)
      validate: {
        validator: function (v) {
          return Number.isInteger(v) && v <= new Date().getFullYear();
        },
        message: (props) => `${props.value} is in the future. Manufacturing year cannot exceed ${new Date().getFullYear()}.`,
      },
    },
    registrationNumber: {
      type:      String,
      required:  [true, 'Registration number is required'],
      trim:      true,
      uppercase: true,
      unique:    true,
      maxlength: 20,
    },
    capacity: {
      weightTons:    { type: Number, required: true, min: 0.5, max: 40 },
      volumeCubicFt: { type: Number, min: 0 },
    },
    status: {
      type:    String,
      enum:    { values: ALL_VEHICLE_STATUSES, message: 'Invalid status: {VALUE}' },
      default: 'AVAILABLE',
      index:   true,
    },
    assignedDriverId: {
      type:    mongoose.Schema.Types.ObjectId,
      ref:     'Driver',
      default: null,
    },
    photos:    { type: [vehiclePhotoSchema], default: [] },
    documents: { type: [vehicleDocSchema],  default: [] },
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);

vehicleSchema.index({ providerId: 1, status: 1 });
vehicleSchema.index({ isDeleted: 1 });

const softDeleteFilter = function (next) {
  if (!this.getFilter().isDeleted) { this.where({ isDeleted: { $ne: true } }); }
  next();
};
vehicleSchema.pre('find', softDeleteFilter);
vehicleSchema.pre('findOne', softDeleteFilter);
vehicleSchema.pre('findOneAndUpdate', softDeleteFilter);
vehicleSchema.pre('countDocuments', softDeleteFilter);

const Vehicle = mongoose.model('Vehicle', vehicleSchema);
module.exports = Vehicle;
