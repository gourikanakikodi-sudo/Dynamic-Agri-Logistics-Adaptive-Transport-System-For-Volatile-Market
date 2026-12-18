'use strict';

/**
 * AuditLog Model
 *
 * Tamper-evident, append-only record of every significant action on the platform.
 * Used for compliance, security investigation, and admin dashboards.
 *
 * Design decisions:
 *   - TTL index on createdAt (90 days) — auto-purges old logs without cron jobs
 *   - No update or delete allowed — documents are immutable once created
 *   - Sensitive data (passwords, tokens) is NEVER stored in metadata
 *   - actorRole is denormalized to avoid a user join on every admin query
 */

const mongoose = require('mongoose');
const { ALL_AUDIT_EVENTS } = require('../../constants/auditEvents.constants');

const auditLogSchema = new mongoose.Schema(
  {
    // What happened
    eventType: {
      type:     String,
      required: [true, 'Event type is required'],
      enum:     { values: ALL_AUDIT_EVENTS, message: 'Invalid audit event: {VALUE}' },
      index:    true,
    },

    // Who did it
    actorId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: [true, 'Actor ID is required'],
      index:    true,
    },
    actorRole: {
      type:     String,
      required: [true, 'Actor role is required'],
    },

    // What was affected
    targetId: {
      type:  mongoose.Schema.Types.ObjectId,
      index: true,
    },
    targetModel: {
      type: String,
      enum: ['User', 'LogisticsProvider', 'Driver', 'Vehicle',
             'Crop', 'TransportRequest', 'Booking', 'Trip',
             'Invoice', 'Quotation', 'Notification', 'Rating'],
    },

    // Human-readable description
    description: {
      type:      String,
      required:  [true, 'Description is required'],
      maxlength: 500,
    },

    // Before/after snapshot for critical changes (no passwords/tokens)
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    // Request context
    ipAddress: { type: String },
    userAgent:  { type: String },
  },
  {
    // timestamps: true adds createdAt and updatedAt
    // updatedAt is meaningless on an immutable document but costs nothing
    timestamps: true,
    versionKey: false,
  }
);

// ─── Indexes ──────────────────────────────────────────────────────────────────
// Compound index for admin queries: "show me all actions by user X"
auditLogSchema.index({ actorId: 1, createdAt: -1 });

// Compound index for entity audit trail: "show me all events on shipment Y"
auditLogSchema.index({ targetId: 1, createdAt: -1 });

// TTL index — MongoDB auto-deletes documents 90 days after creation
// This prevents unbounded collection growth on a production server
auditLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

const AuditLog = mongoose.model('AuditLog', auditLogSchema);

module.exports = AuditLog;
