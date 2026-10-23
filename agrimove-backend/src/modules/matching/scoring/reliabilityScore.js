'use strict';

/**
 * Reliability Score — 0 to 100
 * On-time delivery ratio: completedOnTime / totalTrips.
 * Providers with no trip history get a neutral 60.
 *
 * @param {number} completedOnTime - Trips completed on time
 * @param {number} totalTrips      - Total trips by this provider
 * @returns {number} score 0–100
 */
const reliabilityScore = (completedOnTime, totalTrips) => {
  if (!totalTrips || totalTrips === 0) { return 60; }
  return Math.round((completedOnTime / totalTrips) * 100);
};

module.exports = { reliabilityScore };
