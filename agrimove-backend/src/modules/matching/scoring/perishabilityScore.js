'use strict';

/**
 * Perishability Score — 0 to 100
 *
 * Measures how well the vehicle type is suited for the crop's perishability.
 * Refrigerated trucks score highest for CRITICAL perishability.
 * Open trucks are fine for LOW perishability grains.
 *
 * @param {string} vehicleType       - e.g. 'TRUCK', 'REFRIGERATED_TRUCK'
 * @param {string} perishabilityLevel- 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
 * @param {boolean} requiresRefrigeration
 * @returns {number} score 0–100
 */
const perishabilityScore = (vehicleType, perishabilityLevel, requiresRefrigeration) => {
  const isRefrigerated = vehicleType === 'REFRIGERATED_TRUCK';

  // Hard requirement: if crop requires refrigeration, only refrigerated truck gets full score
  if (requiresRefrigeration) {
    return isRefrigerated ? 100 : 10;
  }

  const SUITABILITY = {
    LOW: {
      TRUCK: 100, MINI_TRUCK: 100, PICKUP_VAN: 100, TEMPO: 100,
      CONTAINER_TRUCK: 100, REFRIGERATED_TRUCK: 80,
    },
    MEDIUM: {
      TRUCK: 90, MINI_TRUCK: 90, PICKUP_VAN: 85, TEMPO: 80,
      CONTAINER_TRUCK: 90, REFRIGERATED_TRUCK: 85,
    },
    HIGH: {
      TRUCK: 70, MINI_TRUCK: 75, PICKUP_VAN: 80, TEMPO: 65,
      CONTAINER_TRUCK: 75, REFRIGERATED_TRUCK: 100,
    },
    CRITICAL: {
      TRUCK: 30, MINI_TRUCK: 40, PICKUP_VAN: 45, TEMPO: 25,
      CONTAINER_TRUCK: 35, REFRIGERATED_TRUCK: 100,
    },
  };

  return (SUITABILITY[perishabilityLevel] || {})[vehicleType] || 50;
};

module.exports = { perishabilityScore };
