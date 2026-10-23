'use strict';

/**
 * Vehicle Status Constants & Transition Matrix
 *
 * Controls the operational lifecycle of every vehicle in the fleet.
 * The vehicle service enforces VALID_TRANSITIONS before every status update.
 */
const VEHICLE_STATUS = Object.freeze({
  AVAILABLE:   'AVAILABLE',   // Ready to be assigned to a shipment
  ASSIGNED:    'ASSIGNED',    // Assigned to a driver for a pending shipment
  IN_SERVICE:  'IN_SERVICE',  // Currently executing a delivery
  MAINTENANCE: 'MAINTENANCE', // Under repair — not assignable
  INACTIVE:    'INACTIVE',    // Decommissioned / retired
});

/**
 * Valid state transitions map.
 * Key   = current status
 * Value = array of statuses the vehicle can legally move to
 */
const VEHICLE_VALID_TRANSITIONS = Object.freeze({
  [VEHICLE_STATUS.AVAILABLE]:   [VEHICLE_STATUS.ASSIGNED, VEHICLE_STATUS.MAINTENANCE, VEHICLE_STATUS.INACTIVE],
  [VEHICLE_STATUS.ASSIGNED]:    [VEHICLE_STATUS.IN_SERVICE, VEHICLE_STATUS.AVAILABLE],
  [VEHICLE_STATUS.IN_SERVICE]:  [VEHICLE_STATUS.AVAILABLE, VEHICLE_STATUS.MAINTENANCE],
  [VEHICLE_STATUS.MAINTENANCE]: [VEHICLE_STATUS.AVAILABLE, VEHICLE_STATUS.INACTIVE],
  [VEHICLE_STATUS.INACTIVE]:    [VEHICLE_STATUS.AVAILABLE],
});

const ALL_VEHICLE_STATUSES = Object.freeze(Object.values(VEHICLE_STATUS));

module.exports = { VEHICLE_STATUS, VEHICLE_VALID_TRANSITIONS, ALL_VEHICLE_STATUSES };
