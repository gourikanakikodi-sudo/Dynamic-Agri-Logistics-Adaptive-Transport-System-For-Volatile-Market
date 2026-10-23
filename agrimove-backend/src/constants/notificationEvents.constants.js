'use strict';

/**
 * Notification Event Type Constants
 *
 * Every in-app and email notification has an eventType from this list.
 * Used by: Notification model enum, NotificationService.send(),
 * frontend notificationsSlice for filtering and display.
 *
 * Convention: <DOMAIN>_<ACTION> — always uppercase, underscore-separated.
 */
const NOTIFICATION_EVENTS = Object.freeze({
  // ─── Shipment Events ────────────────────────────────────────────────────────
  SHIPMENT_CREATED:               'SHIPMENT_CREATED',
  SHIPMENT_CANCELLED:             'SHIPMENT_CANCELLED',
  SHIPMENT_STATUS_CHANGED:        'SHIPMENT_STATUS_CHANGED',
  SHIPMENT_DELAYED:               'SHIPMENT_DELAYED',

  // ─── Quotation Events ───────────────────────────────────────────────────────
  QUOTATION_RECEIVED:             'QUOTATION_RECEIVED',
  QUOTATION_ACCEPTED:             'QUOTATION_ACCEPTED',
  QUOTATION_REJECTED:             'QUOTATION_REJECTED',

  // ─── Booking Events ─────────────────────────────────────────────────────────
  BOOKING_CONFIRMED:              'BOOKING_CONFIRMED',

  // ─── Assignment Events ──────────────────────────────────────────────────────
  DRIVER_ASSIGNED:                'DRIVER_ASSIGNED',
  VEHICLE_ASSIGNED:               'VEHICLE_ASSIGNED',
  PICKUP_SCHEDULED:               'PICKUP_SCHEDULED',

  // ─── Delivery Events ────────────────────────────────────────────────────────
  PICKUP_COMPLETED:               'PICKUP_COMPLETED',
  SHIPMENT_IN_TRANSIT:            'SHIPMENT_IN_TRANSIT',
  SHIPMENT_DELIVERED:             'SHIPMENT_DELIVERED',
  DELIVERY_CONFIRMED:             'DELIVERY_CONFIRMED',

  // ─── Financial Events ───────────────────────────────────────────────────────
  INVOICE_GENERATED:              'INVOICE_GENERATED',

  // ─── Account Events ─────────────────────────────────────────────────────────
  PROVIDER_VERIFIED:              'PROVIDER_VERIFIED',
  PROVIDER_SUSPENDED:             'PROVIDER_SUSPENDED',
  DRIVER_PROFILE_APPROVED:        'DRIVER_PROFILE_APPROVED',
  ACCOUNT_DEACTIVATED:            'ACCOUNT_DEACTIVATED',

  // ─── System Events ──────────────────────────────────────────────────────────
  SYSTEM_ANNOUNCEMENT:            'SYSTEM_ANNOUNCEMENT',
});

// Events that always trigger an email (in addition to in-app notification)
const EMAIL_TRIGGER_EVENTS = Object.freeze([
  NOTIFICATION_EVENTS.BOOKING_CONFIRMED,
  NOTIFICATION_EVENTS.SHIPMENT_DELIVERED,
  NOTIFICATION_EVENTS.INVOICE_GENERATED,
  NOTIFICATION_EVENTS.PROVIDER_VERIFIED,
  NOTIFICATION_EVENTS.PROVIDER_SUSPENDED,
  NOTIFICATION_EVENTS.SYSTEM_ANNOUNCEMENT,
  NOTIFICATION_EVENTS.ACCOUNT_DEACTIVATED,
]);

const ALL_NOTIFICATION_EVENTS = Object.freeze(Object.values(NOTIFICATION_EVENTS));

module.exports = { NOTIFICATION_EVENTS, EMAIL_TRIGGER_EVENTS, ALL_NOTIFICATION_EVENTS };
