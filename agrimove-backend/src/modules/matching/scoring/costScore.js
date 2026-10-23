'use strict';

/**
 * Cost Score — 0 to 100
 *
 * Estimates trip cost using base rates (₹/km/tonne) from vehicleTypes.constants.
 * If farmer has set a budget, scores relative to it.
 * If no budget, score is relative to the cheapest candidate.
 *
 * @param {number} estimatedCost   - Calculated trip cost in ₹
 * @param {number|null} budgetMax  - Farmer's maximum budget (or null)
 * @param {number} minCostInSet    - Cheapest estimated cost among all candidates
 * @param {number} maxCostInSet    - Most expensive estimated cost among all candidates
 * @returns {number} score 0–100
 */
const costScore = (estimatedCost, budgetMax, minCostInSet, maxCostInSet) => {
  // If farmer has a budget and this vehicle exceeds it, score is 0
  if (budgetMax !== null && budgetMax !== undefined && estimatedCost > budgetMax) {
    return 0;
  }

  if (maxCostInSet <= minCostInSet) { return 100; } // All same cost

  // Linear normalisation: cheapest = 100, most expensive = 0
  const range = maxCostInSet - minCostInSet;
  return Math.max(0, Math.round(((maxCostInSet - estimatedCost) / range) * 100));
};

/**
 * Estimate trip cost using base rate and haversine distance.
 *
 * @param {string} vehicleType
 * @param {number} distanceKm
 * @param {number} loadTonnes
 * @returns {number} estimated cost in ₹
 */
const estimateCost = (vehicleType, distanceKm, loadTonnes) => {
  const { VEHICLE_BASE_RATES } = require('../../../constants/vehicleTypes.constants');
  const rate = VEHICLE_BASE_RATES[vehicleType] || 10;
  return Math.round(rate * distanceKm * loadTonnes);
};

module.exports = { costScore, estimateCost };
