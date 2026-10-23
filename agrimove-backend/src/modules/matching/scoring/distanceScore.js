'use strict';

/**
 * Distance Score — 0 to 100
 *
 * Shorter distance from vehicle's current location to farmer's pickup = higher score.
 * Normalised against the set of candidate distances.
 *
 * Also exports the haversine distance calculator used by other scoring functions.
 *
 * @param {number} distanceKm       - This vehicle's distance to pickup
 * @param {number} minDistanceKm    - Shortest distance in the candidate set
 * @param {number} maxDistanceKm    - Longest distance in the candidate set
 * @returns {number} score 0–100
 */
const distanceScore = (distanceKm, minDistanceKm, maxDistanceKm) => {
  if (maxDistanceKm <= minDistanceKm) { return 100; }
  const range = maxDistanceKm - minDistanceKm;
  return Math.max(0, Math.round(((maxDistanceKm - distanceKm) / range) * 100));
};

/**
 * Haversine formula — great-circle distance between two coordinates.
 * Returns distance in km.
 *
 * @param {number} lat1
 * @param {number} lon1
 * @param {number} lat2
 * @param {number} lon2
 * @returns {number} distance in km
 */
const haversineKm = (lat1, lon1, lat2, lon2) => {
  const R   = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
    Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

module.exports = { distanceScore, haversineKm };
