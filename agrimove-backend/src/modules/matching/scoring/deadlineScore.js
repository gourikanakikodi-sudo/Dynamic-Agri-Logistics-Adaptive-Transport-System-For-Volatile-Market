'use strict';

/**
 * Deadline Score — 0 to 100
 *
 * Measures how comfortably the estimated delivery fits within the deadline.
 *  margin = (deadline - estimatedArrival) / deadlineWindow
 *  deadline window = deadline - requestedPickupTime
 *
 * Generous margin → 100
 * Tight but feasible → 50–80
 * Barely feasible → 10–50
 *
 * @param {number} estimatedTravelHours  - Calculated travel time
 * @param {Date}   requestedPickupTime
 * @param {Date}   deliveryDeadline
 * @returns {number} score 0–100
 */
const deadlineScore = (estimatedTravelHours, requestedPickupTime, deliveryDeadline) => {
  const pickupMs   = new Date(requestedPickupTime).getTime();
  const deadlineMs = new Date(deliveryDeadline).getTime();
  const windowMs   = deadlineMs - pickupMs;

  if (windowMs <= 0) { return 0; }

  const travelMs    = estimatedTravelHours * 60 * 60 * 1000;
  const remainingMs = windowMs - travelMs;

  if (remainingMs <= 0) { return 0; }

  // Ratio of remaining time to full window (0 = no margin, 1 = arrived instantly)
  const marginRatio = Math.min(1, remainingMs / windowMs);
  return Math.round(marginRatio * 100);
};

module.exports = { deadlineScore };
