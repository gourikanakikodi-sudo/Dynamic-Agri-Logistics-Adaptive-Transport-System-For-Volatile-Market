'use strict';

const mongoose = require('mongoose');

/**
 * Review Model
 *
 * A Review is submitted by a Farmer/Buyer after a trip is DELIVERED.
 * One review per trip per reviewer.
 *
 * Target can be:
 *   LOGISTICS_PROVIDER — review of the company
 *   DRIVER             — review of the assigned driver
 */

const REVIEW_TARGET_TYPES = Object.freeze(['LOGISTICS_PROVIDER', 'DRIVER']);

const reviewSchema = new mongoose.Schema(
  {
    // ── Trip context ─────────────────────────────────────────────────────────
    tripId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'Trip',
      required: [true, 'Trip ID is required'],
      index:    true,
    },

    // ── Reviewer ─────────────────────────────────────────────────────────────
    reviewerId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: [true, 'Reviewer ID is required'],
      index:    true,
    },

    // ── Target ───────────────────────────────────────────────────────────────
    targetType: {
      type:     String,
      enum:     { values: REVIEW_TARGET_TYPES, message: 'Invalid target type: {VALUE}' },
      required: [true, 'Target type is required'],
    },
    targetId: {
      type:     mongoose.Schema.Types.ObjectId,
      required: [true, 'Target ID is required'],
      index:    true,
    },

    // ── Review content ───────────────────────────────────────────────────────
    rating: {
      type:     Number,
      required: [true, 'Rating is required'],
      min:      [1, 'Rating must be at least 1'],
      max:      [5, 'Rating must not exceed 5'],
    },
    comment: {
      type:      String,
      trim:      true,
      maxlength: [1000, 'Comment must not exceed 1000 characters'],
      default:   '',
    },

    // ── Moderation ───────────────────────────────────────────────────────────
    isHidden: {
      type:    Boolean,
      default: false,
      index:   true,
    },
  },
  {
    timestamps:  true,
    versionKey:  false,
  }
);

// One review per reviewer per trip per target
reviewSchema.index({ tripId: 1, reviewerId: 1, targetType: 1 }, { unique: true });
reviewSchema.index({ targetId: 1, targetType: 1, isHidden: 1 });

const Review = mongoose.model('Review', reviewSchema);
module.exports = Review;
