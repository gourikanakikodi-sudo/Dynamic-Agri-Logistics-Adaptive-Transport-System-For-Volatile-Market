'use strict';

/**
 * Tracking Event Status Constants
 *
 * A TrackingEvent captures a discrete moment in a trip's lifecycle:
 *
 *   EN_ROUTE    → Driver is on the way to pickup location.
 *   PICKED_UP   → Cargo has been collected from the origin.
 *   IN_TRANSIT  → Cargo is moving toward destination.
 *   NEAR_DEST   → Driver approaching the delivery location.
 *   DELIVERED   → Cargo has arrived and is being/has been handed over.
 *   EXCEPTION   → Unexpected event (delay, route deviation, incident).
 *
 * These statuses describe the event being recorded, NOT the trip status.
 * They map loosely to the Trip lifecycle (ASSIGNED→ACCEPTED→IN_PROGRESS→DELIVERED)
 * but are more granular and meant for customer-facing tracking updates.
 */

const TRACKING_EVENT_TYPE = Object.freeze({
  EN_ROUTE:  'EN_ROUTE',
  PICKED_UP: 'PICKED_UP',
  IN_TRANSIT:'IN_TRANSIT',
  NEAR_DEST: 'NEAR_DEST',
  DELIVERED: 'DELIVERED',
  EXCEPTION: 'EXCEPTION',
});

/**
 * Valid transitions between tracking event types.
 * Each event type may follow the ones listed.
 * EXCEPTION can occur from any state.
 */
const TRACKING_VALID_TRANSITIONS = Object.freeze({
  [TRACKING_EVENT_TYPE.EN_ROUTE]:   [TRACKING_EVENT_TYPE.PICKED_UP, TRACKING_EVENT_TYPE.EXCEPTION],
  [TRACKING_EVENT_TYPE.PICKED_UP]:  [TRACKING_EVENT_TYPE.IN_TRANSIT, TRACKING_EVENT_TYPE.EXCEPTION],
  [TRACKING_EVENT_TYPE.IN_TRANSIT]: [TRACKING_EVENT_TYPE.IN_TRANSIT, TRACKING_EVENT_TYPE.NEAR_DEST, TRACKING_EVENT_TYPE.DELIVERED, TRACKING_EVENT_TYPE.EXCEPTION],
  [TRACKING_EVENT_TYPE.NEAR_DEST]:  [TRACKING_EVENT_TYPE.DELIVERED, TRACKING_EVENT_TYPE.EXCEPTION],
  [TRACKING_EVENT_TYPE.DELIVERED]:  [],  // terminal
  [TRACKING_EVENT_TYPE.EXCEPTION]:  [TRACKING_EVENT_TYPE.EN_ROUTE, TRACKING_EVENT_TYPE.PICKED_UP, TRACKING_EVENT_TYPE.IN_TRANSIT, TRACKING_EVENT_TYPE.NEAR_DEST, TRACKING_EVENT_TYPE.DELIVERED, TRACKING_EVENT_TYPE.EXCEPTION],
});

const ALL_TRACKING_EVENT_TYPES = Object.freeze(Object.values(TRACKING_EVENT_TYPE));

module.exports = { TRACKING_EVENT_TYPE, TRACKING_VALID_TRANSITIONS, ALL_TRACKING_EVENT_TYPES };
