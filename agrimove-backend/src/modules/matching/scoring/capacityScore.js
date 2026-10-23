'use strict';

/**
 * Capacity Score — 0 to 100
 *
 * Optimal: vehicle capacity is 100%–140% of required load.
 * Penalty: over-capacity (wasteful), but never below MIN_CAPACITY_RATIO (hard constraint).
 *
 * @param {number} vehicleCapacityTonnes
 * @param {number} requestedTonnes
 * @returns {number} score 0–100
 */
const capacityScore = (vehicleCapacityTonnes, requestedTonnes) => {
  if (requestedTonnes <= 0) { return 0; }
  const ratio = vehicleCapacityTonnes / requestedTonnes;

  // Optimal range: 1.0 – 1.4
  if (ratio >= 1.0 && ratio <= 1.4) { return 100; }

  // Slight over-capacity: 1.4 – 2.0 → linear decay 100 → 70
  if (ratio > 1.4 && ratio <= 2.0) {
    return Math.round(100 - ((ratio - 1.4) / 0.6) * 30);
  }

  // Large over-capacity: > 2.0 → decay 70 → 40
  if (ratio > 2.0 && ratio <= 3.0) {
    return Math.round(70 - ((ratio - 2.0) / 1.0) * 30);
  }

  if (ratio > 3.0) { return 30; }

  // Below 1.0 but above MIN_CAPACITY_RATIO: linear 0 → 85
  const { MIN_CAPACITY_RATIO } = require('../matching.config');
  return Math.max(0, Math.round(((ratio - MIN_CAPACITY_RATIO) / (1.0 - MIN_CAPACITY_RATIO)) * 85));
};

module.exports = { capacityScore };
