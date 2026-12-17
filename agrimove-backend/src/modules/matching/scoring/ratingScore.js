'use strict';

/**
 * Rating Score — 0 to 100
 * Maps a 0–5 star rating to 0–100.
 * A new provider with 0 ratings gets a neutral 60 (benefit of the doubt).
 *
 * @param {number} avgRating   - Provider's average star rating (0–5)
 * @param {number} ratingCount - Number of ratings received
 * @returns {number} score 0–100
 */
const ratingScore = (avgRating, ratingCount) => {
  if (!ratingCount || ratingCount === 0) { return 60; } // Neutral for new providers
  const clamped = Math.min(5, Math.max(0, avgRating || 0));
  return Math.round((clamped / 5) * 100);
};

module.exports = { ratingScore };
