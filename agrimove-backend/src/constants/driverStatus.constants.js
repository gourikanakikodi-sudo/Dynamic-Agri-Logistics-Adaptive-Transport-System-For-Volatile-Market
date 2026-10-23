'use strict';

/**
 * Driver Availability Status Constants
 * Controls what shipment assignments are possible for a driver.
 */
const DRIVER_AVAILABILITY = Object.freeze({
  AVAILABLE: 'AVAILABLE', // Ready to be assigned to a trip
  ON_TRIP:   'ON_TRIP',   // Currently executing a delivery
  OFF_DUTY:  'OFF_DUTY',  // Not working (end of day, weekend)
  ON_LEAVE:  'ON_LEAVE',  // Formal leave — not assignable
});

const ALL_DRIVER_AVAILABILITIES = Object.freeze(Object.values(DRIVER_AVAILABILITY));

/**
 * Driver license categories supported.
 */
const LICENSE_TYPES = Object.freeze({
  LMV:     'LMV',     // Light Motor Vehicle
  HMV:     'HMV',     // Heavy Motor Vehicle
  HTV:     'HTV',     // Heavy Transport Vehicle
  LMV_HMV: 'LMV_HMV', // Both LMV and HMV
});

const ALL_LICENSE_TYPES = Object.freeze(Object.values(LICENSE_TYPES));

/**
 * Driver verification status (reviewed by logistics provider / admin).
 */
const DRIVER_VERIFICATION_STATUS = Object.freeze({
  PENDING:  'PENDING',
  VERIFIED: 'VERIFIED',
  REJECTED: 'REJECTED',
});

const ALL_DRIVER_VERIFICATION_STATUSES = Object.freeze(
  Object.values(DRIVER_VERIFICATION_STATUS)
);

module.exports = {
  DRIVER_AVAILABILITY,
  ALL_DRIVER_AVAILABILITIES,
  LICENSE_TYPES,
  ALL_LICENSE_TYPES,
  DRIVER_VERIFICATION_STATUS,
  ALL_DRIVER_VERIFICATION_STATUSES,
};
