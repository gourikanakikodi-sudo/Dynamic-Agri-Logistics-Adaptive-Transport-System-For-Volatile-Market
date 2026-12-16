'use strict';

/**
 * Reliability Score — 0 to 100
 * On-time delivery ratio: completedOnTime / totalTrips.
 *
 * The logistics_providers table stores total_trips but NOT an on-time count,
 * so callers pass completedOnTime = null when the ratio is unknown.
 * Unknown reliability is scored neutrally (60) rather than punitively (0) —
 * otherwise every provider with trip history would be scored as fully unreliable.
 *
 * @param {number|null} completedOnTime - Trips completed on time (null = unknown)
 * @param {number}      totalTrips      - Total trips by this provider
 * @returns {number} score 0–100
 */
const reliabilityScore = (completedOnTime, totalTrips) => {
  // Unknown on-time ratio → neutral score
  if (completedOnTime === null || completedOnTime === undefined) { return 60; }
  if (!totalTrips || totalTrips === 0) { return 60; } // No history → neutral
  const ratio = completedOnTime / totalTrips;
  if (ratio <= 0) { return 0; }
  if (ratio >= 1) { return 100; }
  return Math.round(ratio * 100);
};

module.exports = { reliabilityScore };
