'use strict';

/**
 * Unit Tests — Dynamic Pricing Engine (Phase 5)
 *
 * Pure-function coverage of computeMultipliers and the fare wrapper:
 *   - neutral context → multiplier exactly 1.0
 *   - zero demand → demand/supply factor floors at its own clamp
 *   - zero supply → no division error, factor clamped
 *   - high fuel index raises, low fuel index discounts
 *   - seasonal month factors apply and are bounded
 *   - perishability surcharges stack with an urgent deadline bump
 *   - total cap: product above 2.0 clamps to 2.0 (clamped flag true)
 *   - total floor: product below 0.8 clamps to 0.8
 *   - breakdown always carries every factor and the raw inputs
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const DynamicPricing = require('../../src/services/dynamicPricingService');
const pricingService = require('../../src/services/pricingService');

const neutralCtx = {
  openRequests: 10,
  availableVehicles: 10,      // ratio 1 → neutral
  fuelIndex: 1,
  month: 6,
  perishabilityLevel: 'LOW',
  deadlineHoursRemaining: Number.POSITIVE_INFINITY,
};

describe('computeMultipliers — neutral baseline', () => {
  it('returns exactly 1.0 for a balanced market with default rules', () => {
    const r = DynamicPricing.computeMultipliers(neutralCtx);
    expect(r.totalMultiplier).toBe(1);
    expect(r.clamped).toBe(false);
    expect(r.multipliers).toEqual({
      demandSupply: 1,
      fuelIndex: 1,
      seasonal: 1,
      perishabilityUrgency: 1,
    });
  });

  it('exposes the raw inputs alongside every factor', () => {
    const r = DynamicPricing.computeMultipliers(neutralCtx);
    expect(r.inputs.openRequests).toBe(10);
    expect(r.inputs.availableVehicles).toBe(10);
    expect(r.inputs.demandSupplyRatio).toBe(1);
    expect(r.inputs.fuelIndex).toBe(1);
    expect(r.inputs.month).toBe(6);
    expect(r.inputs.perishabilityLevel).toBe('LOW');
    expect(r.inputs.deadlineUrgent).toBe(false);
    expect(Object.keys(r.multipliers).sort()).toEqual(
      ['demandSupply', 'fuelIndex', 'perishabilityUrgency', 'seasonal'].sort()
    );
  });
});

describe('computeMultipliers — demand/supply edge cases', () => {
  it('zero demand floors the demand/supply factor but never divides by zero', () => {
    const r = DynamicPricing.computeMultipliers({ ...neutralCtx, openRequests: 0 });
    expect(Number.isFinite(r.totalMultiplier)).toBe(true);
    expect(r.multipliers.demandSupply).toBe(0.9); // per-factor min clamp
    expect(r.inputs.demandSupplyRatio).toBe(0);
  });

  it('zero available vehicles saturates the factor at its max clamp', () => {
    const r = DynamicPricing.computeMultipliers({
      ...neutralCtx,
      openRequests: 5,
      availableVehicles: 0,
    });
    expect(r.multipliers.demandSupply).toBe(1.5); // per-factor max clamp
    expect(Number.isFinite(r.inputs.demandSupplyRatio)).toBe(true);
  });

  it('demand surplus raises the factor proportionally to elasticity', () => {
    // ratio 2 → 1 + 0.4*(2-1) = 1.4
    const r = DynamicPricing.computeMultipliers({
      ...neutralCtx,
      openRequests: 20,
      availableVehicles: 10,
    });
    expect(r.multipliers.demandSupply).toBe(1.4);
  });
});

describe('computeMultipliers — fuel index', () => {
  it('a fuel price spike raises the fuel factor', () => {
    const r = DynamicPricing.computeMultipliers({ ...neutralCtx, fuelIndex: 1.5 });
    // 1 + 0.3*(0.5) = 1.15
    expect(r.multipliers.fuelIndex).toBe(1.15);
  });

  it('a fuel price drop discounts the fare', () => {
    const r = DynamicPricing.computeMultipliers({ ...neutralCtx, fuelIndex: 0.6 });
    // 1 + 0.3*(-0.4) = 0.88 → clamped to factor floor 0.9
    expect(r.multipliers.fuelIndex).toBe(0.9);
  });

  it('a missing fuel index is treated as the neutral baseline', () => {
    const r = DynamicPricing.computeMultipliers({ ...neutralCtx, fuelIndex: NaN });
    expect(r.multipliers.fuelIndex).toBe(1);
  });
});

describe('computeMultipliers — seasonal factors', () => {
  const seasonalRules = {
    ...DynamicPricing.DEFAULT_RULES,
    seasonal: { months: [1, 1, 1.2, 1.2, 1, 1, 1, 1, 1, 1, 1, 1] }, // Mar/Apr harvest peak
  };

  it('applies the configured harvest factor for the current month', () => {
    const r = DynamicPricing.computeMultipliers({ ...neutralCtx, month: 3, rules: seasonalRules });
    expect(r.multipliers.seasonal).toBe(1.2);
  });

  it('neutral months stay at 1.0', () => {
    const r = DynamicPricing.computeMultipliers({ ...neutralCtx, month: 7, rules: seasonalRules });
    expect(r.multipliers.seasonal).toBe(1);
  });
});

describe('computeMultipliers — perishability urgency', () => {
  it('CRITICAL produce carries the largest surcharge', () => {
    const r = DynamicPricing.computeMultipliers({ ...neutralCtx, perishabilityLevel: 'CRITICAL' });
    expect(r.multipliers.perishabilityUrgency).toBe(1.2);
  });

  it('HIGH produce carries the mid surcharge', () => {
    const r = DynamicPricing.computeMultipliers({ ...neutralCtx, perishabilityLevel: 'HIGH' });
    expect(r.multipliers.perishabilityUrgency).toBe(1.12);
  });

  it('LOW produce carries no surcharge', () => {
    const r = DynamicPricing.computeMultipliers({ ...neutralCtx, perishabilityLevel: 'LOW' });
    expect(r.multipliers.perishabilityUrgency).toBe(1);
  });

  it('an imminent deadline adds the urgency bump on top of the surcharge', () => {
    const r = DynamicPricing.computeMultipliers({
      ...neutralCtx,
      perishabilityLevel: 'CRITICAL',
      deadlineHoursRemaining: 5, // inside the 24h threshold
    });
    // 1.20 × (1 + 0.08) = 1.296 → 1.296
    expect(r.multipliers.perishabilityUrgency).toBeCloseTo(1.296, 3);
    expect(r.inputs.deadlineUrgent).toBe(true);
  });

  it('a distant deadline applies no urgency bump', () => {
    const r = DynamicPricing.computeMultipliers({
      ...neutralCtx,
      perishabilityLevel: 'CRITICAL',
      deadlineHoursRemaining: 72,
    });
    expect(r.multipliers.perishabilityUrgency).toBe(1.2);
    expect(r.inputs.deadlineUrgent).toBe(false);
  });
});

describe('computeMultipliers — total clamps', () => {
  it('clamps a runaway surge product to the 2.0 ceiling and flags it', () => {
    const r = DynamicPricing.computeMultipliers({
      openRequests: 500,             // ratio saturates demandSupply at 1.5
      availableVehicles: 1,
      fuelIndex: 5,                  // fuel saturates at 1.4
      month: 3,
      perishabilityLevel: 'CRITICAL',
      deadlineHoursRemaining: 1,     // urgency ~1.296
      rules: {
        ...DynamicPricing.DEFAULT_RULES,
        seasonal: { months: [1, 1, 1.3, 1, 1, 1, 1, 1, 1, 1, 1, 1] },
      },
    });
    expect(r.unclampedTotal).toBeGreaterThan(2);
    expect(r.totalMultiplier).toBe(2);
    expect(r.clamped).toBe(true);
  });

  it('clamps a collapsing product to the 0.8 floor and flags it', () => {
    // Production per-factor floors are 0.9, which alone bottom the product at
    // 0.9 × 0.9 = 0.81 — above the total floor, so the clamp would never fire.
    // Inject an admin-style rules override that widens ONLY the demand and
    // fuel per-factor floors to 0.8 while keeping the production total floor
    // (totals.minMultiplier = 0.8) unchanged. With zero demand (ratio 0 →
    // 1 + 0.4·(−1) = 0.6 → factor floor 0.8) and fuel index 0
    // (1 + 0.3·(−1) = 0.70 → factor floor 0.8), seasonal and LOW
    // perishability stay exactly 1.0, so the unclamped product is 0.8 × 0.8
    // = 0.64 — genuinely below the total floor.
    const r = DynamicPricing.computeMultipliers({
      openRequests: 0,
      availableVehicles: 50,
      fuelIndex: 0,
      month: 6,
      perishabilityLevel: 'LOW',
      deadlineHoursRemaining: Number.POSITIVE_INFINITY,
      rules: {
        ...DynamicPricing.DEFAULT_RULES,
        demandSupply: { ...DynamicPricing.DEFAULT_RULES.demandSupply, minMultiplier: 0.8 },
        fuel:          { ...DynamicPricing.DEFAULT_RULES.fuel,          minMultiplier: 0.8 },
      },
    });

    // Individual multipliers computed as intended before the total clamp
    expect(r.multipliers.demandSupply).toBe(0.8);
    expect(r.multipliers.fuelIndex).toBe(0.8);
    expect(r.multipliers.seasonal).toBe(1);
    expect(r.multipliers.perishabilityUrgency).toBe(1);
    expect(r.inputs.demandSupplyRatio).toBe(0);

    // The product collapses below the production total floor of 0.8 …
    expect(r.unclampedTotal).toBe(0.64);
    // … and the engine raises it to exactly 0.8 and flags the clamp
    expect(r.totalMultiplier).toBe(0.8);
    expect(r.clamped).toBe(true);
  });

  it('honours admin-configured total bounds', () => {
    const r = DynamicPricing.computeMultipliers({
      ...neutralCtx,
      rules: {
        ...DynamicPricing.DEFAULT_RULES,
        totals: { minMultiplier: 0.95, maxMultiplier: 1.05 },
      },
    });
    expect(r.totalMultiplier).toBe(1);
  });
});

describe('mergeWithDefaults', () => {
  it('fills every missing section from defaults', () => {
    const merged = DynamicPricing.mergeWithDefaults({ demandSupply: { elasticity: 0.9 } });
    expect(merged.demandSupply.elasticity).toBe(0.9);
    expect(merged.demandSupply.minMultiplier).toBe(0.9);
    expect(merged.seasonal.months).toHaveLength(12);
    expect(merged.totals.minMultiplier).toBe(0.8);
  });

  it('rejects malformed month tables by falling back to neutral defaults', () => {
    const merged = DynamicPricing.mergeWithDefaults({ seasonal: { months: [1, 2] } });
    expect(merged.seasonal.months).toEqual(DynamicPricing.DEFAULT_RULES.seasonal.months);
  });
});

describe('calculateDynamicFare — wrapper over pricingService', () => {
  const request = {
    pickupLocation: { city: 'Pune', coordinates: [73.8567, 18.5204] },
    destination:     { coordinates: [72.8777, 19.0760] },
    perishabilityLevel: 'CRITICAL',
    deliveryDeadline: new Date(Date.now() + 6 * 3600 * 1000).toISOString(), // urgent
  };

  it('extends the base fare with a full multiplier breakdown', async () => {
    const fare = await DynamicPricing.calculateDynamicFare({
      distanceKm: 120,
      vehicleType: 'TRUCK',
      quantityTonnes: 10,
      request,
      rules: DynamicPricing.DEFAULT_RULES,
    });

    const base = pricingService.calculateFare(120, 'TRUCK', 10);
    expect(fare.baseFare).toBe(base.baseFare);
    expect(fare.ratePerKmPerTonne).toBe(base.ratePerKmPerTonne);
    expect(fare.dynamicPricing.multipliers.perishabilityUrgency).toBeGreaterThan(1);
    expect(fare.dynamicPricing.totalMultiplier).toBeGreaterThan(1);
    expect(fare.dynamicPricing.adjustedFare).toBe(
      Number((base.totalFare * fare.dynamicPricing.totalMultiplier).toFixed(2))
    );
  });

  it('derives distance from the request coordinates when not supplied', async () => {
    const fare = await DynamicPricing.calculateDynamicFare({
      vehicleType: 'TRUCK',
      quantityTonnes: 5,
      request,
      rules: DynamicPricing.DEFAULT_RULES,
    });
    expect(fare.distanceKm).toBeGreaterThan(100); // Pune → Mumbai ≈ 120 km
    expect(fare.distanceKm).toBeLessThan(140);
  });

  it('falls back to a distance-only base when no vehicle type is known', async () => {
    const fare = await DynamicPricing.calculateDynamicFare({
      distanceKm: 80,
      vehicleType: null,
      quantityTonnes: 4,
      request,
      rules: DynamicPricing.DEFAULT_RULES,
    });
    expect(fare.vehicleType).toBeNull();
    expect(fare.distanceCharge).toBe(80 * 12 * 4);
    expect(fare.dynamicPricing.adjustedFare).toBeGreaterThan(0);
  });

  it('keeps validation errors from the underlying fare calculator', async () => {
    await expect(DynamicPricing.calculateDynamicFare({
      distanceKm: -5,
      vehicleType: 'TRUCK',
      quantityTonnes: 2,
      request,
      rules: DynamicPricing.DEFAULT_RULES,
    })).rejects.toThrow(/Distance must be greater than zero/);
  });
});
