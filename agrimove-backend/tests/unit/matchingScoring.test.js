'use strict';

/**
 * Unit Tests — Matching Scoring Functions (Phase 4)
 *
 * Pure-function tests — no database required:
 *   capacityScore, costScore/estimateCost, distanceScore/haversineKm,
 *   deadlineScore, perishabilityScore, reliabilityScore, ratingScore.
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const { capacityScore }          = require('../../src/modules/matching/scoring/capacityScore');
const { costScore, estimateCost } = require('../../src/modules/matching/scoring/costScore');
const { distanceScore, haversineKm } = require('../../src/modules/matching/scoring/distanceScore');
const { deadlineScore }          = require('../../src/modules/matching/scoring/deadlineScore');
const { perishabilityScore }     = require('../../src/modules/matching/scoring/perishabilityScore');
const { reliabilityScore }       = require('../../src/modules/matching/scoring/reliabilityScore');
const { ratingScore }            = require('../../src/modules/matching/scoring/ratingScore');

// ─── haversineKm ─────────────────────────────────────────────────────────────

describe('haversineKm', () => {
  it('returns 0 for identical coordinates', () => {
    expect(haversineKm(18.52, 73.85, 18.52, 73.85)).toBeCloseTo(0, 5);
  });

  it('computes Pune → Mumbai as roughly 100–140 km', () => {
    // Pune (18.5204, 73.8567) → Mumbai (19.0760, 72.8777)
    const km = haversineKm(18.5204, 73.8567, 19.0760, 72.8777);
    expect(km).toBeGreaterThan(100);
    expect(km).toBeLessThan(140);
  });

  it('is symmetric', () => {
    const a = haversineKm(18.52, 73.85, 19.07, 72.87);
    const b = haversineKm(19.07, 72.87, 18.52, 73.85);
    expect(a).toBeCloseTo(b, 6);
  });
});

// ─── capacityScore ────────────────────────────────────────────────────────────

describe('capacityScore', () => {
  it('returns 100 in the optimal 1.0–1.4 ratio band', () => {
    expect(capacityScore(10, 10)).toBe(100);   // exactly 1.0
    expect(capacityScore(14, 10)).toBe(100);   // exactly 1.4
    expect(capacityScore(12, 10)).toBe(100);   // inside band
  });

  it('decays linearly for slight over-capacity (1.4–2.0)', () => {
    const s = capacityScore(17, 10);            // ratio 1.7 → midpoint of band
    expect(s).toBeGreaterThanOrEqual(85 - 1);
    expect(s).toBeLessThanOrEqual(85 + 1);
  });

  it('scores large over-capacity lower but never below 30', () => {
    const s = capacityScore(40, 10);             // ratio 4.0
    expect(s).toBe(30);
  });

  it('scores under-capacity proportionally', () => {
    // ratio 0.9, MIN_CAPACITY_RATIO 0.8 → (0.9-0.8)/(0.2) * 85 ≈ 42.5 → 43
    const s = capacityScore(9, 10);
    expect(s).toBeGreaterThan(0);
    expect(s).toBeLessThan(85);
  });

  it('returns 0 for a non-positive requested load', () => {
    expect(capacityScore(10, 0)).toBe(0);
  });
});

// ─── costScore / estimateCost ─────────────────────────────────────────────────

describe('costScore', () => {
  it('returns 0 when the estimate exceeds the farmer budget', () => {
    expect(costScore(5000, 4000, 1000, 6000)).toBe(0);
  });

  it('returns 100 for the cheapest candidate in the set', () => {
    expect(costScore(1000, null, 1000, 6000)).toBe(100);
  });

  it('returns 0 for the most expensive candidate in the set', () => {
    expect(costScore(6000, null, 1000, 6000)).toBe(0);
  });

  it('returns 100 when all candidates cost the same', () => {
    expect(costScore(3000, null, 3000, 3000)).toBe(100);
  });

  it('scales linearly between cheapest and priciest', () => {
    const s = costScore(3500, null, 1000, 6000);
    expect(s).toBe(50);
  });
});

describe('estimateCost', () => {
  it('multiplies base rate × distance × load', () => {
    const { VEHICLE_BASE_RATES } = require('../../src/constants/vehicleTypes.constants');
    const rate = VEHICLE_BASE_RATES.TRUCK || 10;
    expect(estimateCost('TRUCK', 100, 10)).toBe(rate * 100 * 10);
  });

  it('falls back to rate 10 for an unknown vehicle type', () => {
    expect(estimateCost('HOVERCRAFT', 100, 10)).toBe(10 * 100 * 10);
  });
});

// ─── distanceScore ───────────────────────────────────────────────────────────

describe('distanceScore', () => {
  it('returns 100 for the closest candidate', () => {
    expect(distanceScore(5, 5, 120)).toBe(100);
  });

  it('returns 0 for the farthest candidate', () => {
    expect(distanceScore(120, 5, 120)).toBe(0);
  });

  it('returns 100 when all candidates are equidistant', () => {
    expect(distanceScore(50, 50, 50)).toBe(100);
  });

  it('differentiates candidates between the extremes', () => {
    // Near vehicle should strictly outscore the far vehicle
    const near = distanceScore(5, 5, 120);
    const far  = distanceScore(120, 5, 120);
    expect(near).toBeGreaterThan(far);
  });
});

// ─── deadlineScore ────────────────────────────────────────────────────────────

describe('deadlineScore', () => {
  const pickup   = new Date('2026-01-01T08:00:00Z');
  const deadline = new Date('2026-01-01T20:00:00Z'); // 12h window

  it('scores 100 when travel time is negligible against the window', () => {
    expect(deadlineScore(0.01, pickup, deadline)).toBe(100);
  });

  it('scales down as travel time consumes the window', () => {
    // 6h travel in a 12h window → remaining 6/12 = 0.5 → 50
    expect(deadlineScore(6, pickup, deadline)).toBe(50);
  });

  it('scores 0 when travel time consumes the whole window', () => {
    expect(deadlineScore(12, pickup, deadline)).toBe(0);
  });

  it('scores 0 for a zero or negative delivery window', () => {
    const badDeadline = new Date('2026-01-01T07:00:00Z'); // before pickup
    expect(deadlineScore(1, pickup, badDeadline)).toBe(0);
  });
});

// ─── perishabilityScore ──────────────────────────────────────────────────────

describe('perishabilityScore', () => {
  it('returns 100 for a reefer truck when refrigeration is required', () => {
    expect(perishabilityScore('REFRIGERATED_TRUCK', 'CRITICAL', true)).toBe(100);
  });

  it('returns 10 for a non-reefer when refrigeration is required', () => {
    expect(perishabilityScore('TRUCK', 'CRITICAL', true)).toBe(10);
  });

  it('scores a plain truck 100 for LOW perishability', () => {
    expect(perishabilityScore('TRUCK', 'LOW', false)).toBe(100);
  });

  it('scores a reefer truck 100 for CRITICAL perishability even without a hard requirement', () => {
    expect(perishabilityScore('REFRIGERATED_TRUCK', 'CRITICAL', false)).toBe(100);
  });

  it('returns the neutral 50 for an unknown vehicle type', () => {
    expect(perishabilityScore('HOVERCRAFT', 'LOW', false)).toBe(50);
  });
});

// ─── reliabilityScore ────────────────────────────────────────────────────────

describe('reliabilityScore', () => {
  it('returns neutral 60 when the on-time ratio is unknown (null)', () => {
    expect(reliabilityScore(null, 40)).toBe(60);
  });

  it('returns neutral 60 when the provider has no trip history', () => {
    expect(reliabilityScore(0, 0)).toBe(60);
  });

  it('returns 100 for a perfect on-time record', () => {
    expect(reliabilityScore(40, 40)).toBe(100);
  });

  it('returns 0 for a fully late record', () => {
    expect(reliabilityScore(0, 40)).toBe(0);
  });

  it('returns 50 for a half-on-time record', () => {
    expect(reliabilityScore(20, 40)).toBe(50);
  });

  it('clamps ratios above 1 to 100', () => {
    expect(reliabilityScore(50, 40)).toBe(100);
  });
});

// ─── ratingScore ─────────────────────────────────────────────────────────────

describe('ratingScore', () => {
  it('returns neutral 60 for a provider with no ratings yet', () => {
    expect(ratingScore(0, 0)).toBe(60);
  });

  it('maps a 4.5-star average to 90', () => {
    expect(ratingScore(4.5, 10)).toBe(90);
  });

  it('maps a perfect 5-star average to 100', () => {
    expect(ratingScore(5, 25)).toBe(100);
  });

  it('clamps malformed averages above 5 to 100', () => {
    expect(ratingScore(9, 3)).toBe(100);
  });
});
