'use strict';

/**
 * TrackingEvent Model
 *
 * Records discrete tracking events for a trip.
 * Each document = one event in time (append-only log).
 *
 * Relationships:
 *   tripId      → Trip._id   (required — primary key for tracking)
 *   bookingId   → Booking._id (denormalized for convenient lookup)
 *   requestId   → TransportRequest._id (denormalized)
 *   farmerId    → User._id  (denormalized — owner, for RBAC)
 *   providerId  → LogisticsProvider._id (denormalized)
 *   recordedBy  → User._id  (who submitted this event)
 *
 * Location is optional — not every event has GPS.
 * The embedded locationSchema uses { _id: false } per project convention.
 */

const mongoose = require('mongoose');
const {
  ALL_TRACKING_EVENT_TYPES,
  TRACKING_EVENT_TYPE,
} = require('../../constants/trackingStatus.constants');

// ─── Location sub-schema ──────────────────────────────────────────────────────
const locationSchema = new mongoose.Schema(
  {
    latitude:  { type: Number, min: -90,  max: 90  },
    longitude: { type: Number, min: -180, max: 180 },
    address:   { type: String, trim: true, maxlength: 300 },
  },
  { _id: false }
);

// ─── Main schema ──────────────────────────────────────────────────────────────
const trackingEventSchema = new mongoose.Schema(
  {
    // ── Trip / chain references ─────────────────────────────────────────────
    tripId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'Trip',
      required: [true, 'Trip ID is required'],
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

    // ── Ownership (denormalized for RBAC queries) ───────────────────────────
    farmerId: {
      type:  mongoose.Schema.Types.ObjectId,
      ref:   'User',
      index: true,
    },
    providerId: {
      type:  mongoose.Schema.Types.ObjectId,
      ref:   'LogisticsProvider',
      index: true,
    },

    // ── Event metadata ──────────────────────────────────────────────────────
    eventType: {
      type:     String,
      required: [true, 'Event type is required'],
      enum:     {
        values:  ALL_TRACKING_EVENT_TYPES,
        message: 'Invalid tracking event type: {VALUE}',
      },
      index: true,
    },

    location: {
      type: locationSchema,
    },

    notes: {
      type:      String,
      trim:      true,
      maxlength: [500, 'Notes must not exceed 500 characters'],
      default:   '',
    },

    // ── Who submitted this event ────────────────────────────────────────────
    recordedBy: {
      type:  mongoose.Schema.Types.ObjectId,
      ref:   'User',
      required: [true, 'recordedBy is required'],
    },

    // ── When this event physically occurred (optional; default = now) ───────
    occurredAt: {
      type:    Date,
      default: Date.now,
    },
  },
  {
    timestamps:  true,   // createdAt, updatedAt
    versionKey:  false,
  }
);

// ── Compound indexes ─────────────────────────────────────────────────────────
trackingEventSchema.index({ tripId: 1, createdAt: -1 });     // chronological events per trip
trackingEventSchema.index({ farmerId: 1, createdAt: -1 });   // farmer's tracking history
trackingEventSchema.index({ providerId: 1, createdAt: -1 }); // provider's tracking history

const TrackingEvent = mongoose.model('TrackingEvent', trackingEventSchema);
module.exports = TrackingEvent;
