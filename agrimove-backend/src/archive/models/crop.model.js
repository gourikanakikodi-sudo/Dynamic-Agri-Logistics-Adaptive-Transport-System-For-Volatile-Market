'use strict';

const mongoose = require('mongoose');
const { ALL_CROP_CATEGORIES, ALL_PERISHABILITY_LEVELS } = require('../../constants/cropCategories.constants');
const { ALL_VEHICLE_TYPES } = require('../../constants/vehicleTypes.constants');

const cropSchema = new mongoose.Schema(
  {
    name: {
      type:      String,
      required:  [true, 'Crop name is required'],
      trim:      true,
      maxlength: [100, 'Name must not exceed 100 characters'],
      unique:    true,
    },
    category: {
      type:     String,
      required: [true, 'Category is required'],
      enum:     { values: ALL_CROP_CATEGORIES, message: 'Invalid category: {VALUE}' },
    },
    perishabilityLevel: {
      type:     String,
      required: [true, 'Perishability level is required'],
      enum:     { values: ALL_PERISHABILITY_LEVELS, message: 'Invalid perishability: {VALUE}' },
    },
    // Approximate shelf life in hours at ambient temperature — used by matching engine
    shelfLifeHours: {
      type: Number,
      min:  [1, 'Shelf life must be at least 1 hour'],
    },
    requiresRefrigeration: { type: Boolean, default: false },
    // Preferred vehicle types for this crop (optional guidance for matching)
    preferredVehicleTypes: {
      type:    [{ type: String, enum: ALL_VEHICLE_TYPES }],
      default: [],
    },
    description: { type: String, trim: true, maxlength: 500 },
    isActive:    { type: Boolean, default: true, index: true },
  },
  { timestamps: true, versionKey: false }
);

cropSchema.index({ category: 1 });
cropSchema.index({ perishabilityLevel: 1 });

const Crop = mongoose.model('Crop', cropSchema);
module.exports = Crop;
