'use strict';

/**
 * Audit Log Event Type Constants
 *
 * Naming convention: <DOMAIN>_<ACTION> — UPPER_SNAKE_CASE.
 * Every service that creates an audit record must use one of these constants.
 * Never use raw strings for audit event types.
 */
const AUDIT_EVENTS = Object.freeze({
  // ── Auth ────────────────────────────────────────────────────────────────────
  USER_REGISTERED:              'USER_REGISTERED',
  USER_LOGIN:                   'USER_LOGIN',
  USER_LOGOUT:                  'USER_LOGOUT',
  PASSWORD_CHANGED:             'PASSWORD_CHANGED',
  PASSWORD_RESET_REQUESTED:     'PASSWORD_RESET_REQUESTED',

  // ── User management ─────────────────────────────────────────────────────────
  USER_PROFILE_UPDATED:         'USER_PROFILE_UPDATED',
  USER_STATUS_CHANGED:          'USER_STATUS_CHANGED',
  USER_DELETED:                 'USER_DELETED',

  // ── Logistics Provider ───────────────────────────────────────────────────────
  PROVIDER_REGISTERED:          'PROVIDER_REGISTERED',
  PROVIDER_UPDATED:             'PROVIDER_UPDATED',
  PROVIDER_VERIFIED:            'PROVIDER_VERIFIED',
  PROVIDER_REJECTED:            'PROVIDER_REJECTED',
  PROVIDER_SUSPENDED:           'PROVIDER_SUSPENDED',
  PROVIDER_DOCUMENT_UPLOADED:   'PROVIDER_DOCUMENT_UPLOADED',
  PROVIDER_DOCUMENT_DELETED:    'PROVIDER_DOCUMENT_DELETED',

  // ── Driver ───────────────────────────────────────────────────────────────────
  DRIVER_CREATED:               'DRIVER_CREATED',
  DRIVER_UPDATED:               'DRIVER_UPDATED',
  DRIVER_REMOVED:               'DRIVER_REMOVED',
  DRIVER_STATUS_CHANGED:        'DRIVER_STATUS_CHANGED',
  DRIVER_LOCATION_UPDATED:      'DRIVER_LOCATION_UPDATED',
  DRIVER_LICENSE_UPLOADED:      'DRIVER_LICENSE_UPLOADED',

  // ── Vehicle ──────────────────────────────────────────────────────────────────
  VEHICLE_CREATED:              'VEHICLE_CREATED',
  VEHICLE_UPDATED:              'VEHICLE_UPDATED',
  VEHICLE_REMOVED:              'VEHICLE_REMOVED',
  VEHICLE_STATUS_CHANGED:       'VEHICLE_STATUS_CHANGED',
  VEHICLE_DOCUMENT_UPLOADED:    'VEHICLE_DOCUMENT_UPLOADED',
  VEHICLE_DOCUMENT_DELETED:     'VEHICLE_DOCUMENT_DELETED',

  // ── Driver ↔ Vehicle Assignment ──────────────────────────────────────────────
  DRIVER_VEHICLE_ASSIGNED:      'DRIVER_VEHICLE_ASSIGNED',
  DRIVER_VEHICLE_UNASSIGNED:    'DRIVER_VEHICLE_UNASSIGNED',

  // ── Shipments (Sprint 5) ─────────────────────────────────────────────────────
  SHIPMENT_CREATED:             'SHIPMENT_CREATED',
  SHIPMENT_UPDATED:             'SHIPMENT_UPDATED',
  SHIPMENT_STATUS_CHANGED:      'SHIPMENT_STATUS_CHANGED',
  SHIPMENT_CANCELLED:           'SHIPMENT_CANCELLED',

  // ── Bookings / Trips (Sprint 5) ─────────────────────────────────────────────
  TRIP_CREATED:                 'TRIP_CREATED',
  TRIP_STATUS_CHANGED:          'TRIP_STATUS_CHANGED',
  BOOKING_COMPLETED:            'BOOKING_COMPLETED',
  BOOKING_REJECTED:             'BOOKING_REJECTED',
  BOOKING_CANCELLED:            'BOOKING_CANCELLED',

  // ── Quotations (Sprint 5) ────────────────────────────────────────────────────
  QUOTATION_CREATED:            'QUOTATION_CREATED',
  QUOTATION_ACCEPTED:           'QUOTATION_ACCEPTED',
  QUOTATION_REJECTED:           'QUOTATION_REJECTED',

  // ── Tracking (Phase 2) ───────────────────────────────────────────────────────
  TRACKING_EVENT_CREATED:       'TRACKING_EVENT_CREATED',
  TRACKING_EVENT_UPDATED:       'TRACKING_EVENT_UPDATED',

  // ── Bookings (Sprint 5) ──────────────────────────────────────────────────────
  BOOKING_CONFIRMED:            'BOOKING_CONFIRMED',

  // ── Financial (Sprint 6) ─────────────────────────────────────────────────────
  INVOICE_GENERATED:            'INVOICE_GENERATED',
  INVOICE_UPDATED:              'INVOICE_UPDATED',
  INVOICE_STATUS_CHANGED:       'INVOICE_STATUS_CHANGED',

  // ── POD ──────────────────────────────────────────────────────────────────────
  POD_UPLOADED:                 'POD_UPLOADED',

  // ── Admin ────────────────────────────────────────────────────────────────────
  ADMIN_ACTION:                 'ADMIN_ACTION',

  // ── Adaptive pricing (Phase 5) ───────────────────────────────────────────────
  PRICING_RULES_UPDATED:        'PRICING_RULES_UPDATED',
  FUEL_INDEX_UPDATED:           'FUEL_INDEX_UPDATED',

  // ── Adaptive re-matching (Phase 6) ──────────────────────────────────────────
  TRIP_DISRUPTION_REPORTED:     'TRIP_DISRUPTION_REPORTED',
  TRIP_REASSIGNED:              'TRIP_REASSIGNED',
  TRIP_REASSIGNMENT_FAILED:     'TRIP_REASSIGNMENT_FAILED',
});

const ALL_AUDIT_EVENTS = Object.freeze(Object.values(AUDIT_EVENTS));

module.exports = { AUDIT_EVENTS, ALL_AUDIT_EVENTS };
