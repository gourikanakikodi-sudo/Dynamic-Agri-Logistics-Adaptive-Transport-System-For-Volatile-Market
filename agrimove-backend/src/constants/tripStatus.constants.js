'use strict';

const TRIP_STATUS = Object.freeze({
  ASSIGNED:        'ASSIGNED',         // Created, awaiting driver acceptance
  ACCEPTED:        'ACCEPTED',         // Driver accepted the trip
  IN_PROGRESS:     'IN_PROGRESS',      // Trip underway
  DELIVERED:       'DELIVERED',        // Goods delivered
  CANCELLED:       'CANCELLED',        // Trip cancelled
});

const TRIP_VALID_TRANSITIONS = Object.freeze({
  [TRIP_STATUS.ASSIGNED]:    [TRIP_STATUS.ACCEPTED, TRIP_STATUS.CANCELLED],
  [TRIP_STATUS.ACCEPTED]:    [TRIP_STATUS.IN_PROGRESS, TRIP_STATUS.CANCELLED],
  [TRIP_STATUS.IN_PROGRESS]: [TRIP_STATUS.DELIVERED, TRIP_STATUS.CANCELLED],
  [TRIP_STATUS.DELIVERED]:   [],
  [TRIP_STATUS.CANCELLED]:   [],
});

const ALL_TRIP_STATUSES = Object.freeze(Object.values(TRIP_STATUS));

module.exports = { TRIP_STATUS, TRIP_VALID_TRANSITIONS, ALL_TRIP_STATUSES };
