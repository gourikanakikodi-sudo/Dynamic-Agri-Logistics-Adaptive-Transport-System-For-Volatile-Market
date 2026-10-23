'use strict';

/**
 * Vehicle Type Constants
 * Used by: Vehicle model enum, quotation engine, shipment matching.
 */
const VEHICLE_TYPES = Object.freeze({
  TRUCK:              'TRUCK',
  MINI_TRUCK:         'MINI_TRUCK',
  PICKUP_VAN:         'PICKUP_VAN',
  TEMPO:              'TEMPO',
  CONTAINER_TRUCK:    'CONTAINER_TRUCK',
  REFRIGERATED_TRUCK: 'REFRIGERATED_TRUCK',
});

const ALL_VEHICLE_TYPES = Object.freeze(Object.values(VEHICLE_TYPES));

/**
 * Base rate per km per tonne for each vehicle type (₹).
 * Used by the quotation engine to calculate estimated transport cost.
 * These are configurable defaults — overridden by provider rate cards in V2.
 */
const VEHICLE_BASE_RATES = Object.freeze({
  [VEHICLE_TYPES.TRUCK]:              12,
  [VEHICLE_TYPES.MINI_TRUCK]:          9,
  [VEHICLE_TYPES.PICKUP_VAN]:          8,
  [VEHICLE_TYPES.TEMPO]:               7,
  [VEHICLE_TYPES.CONTAINER_TRUCK]:    15,
  [VEHICLE_TYPES.REFRIGERATED_TRUCK]: 18,
});

module.exports = { VEHICLE_TYPES, ALL_VEHICLE_TYPES, VEHICLE_BASE_RATES };
