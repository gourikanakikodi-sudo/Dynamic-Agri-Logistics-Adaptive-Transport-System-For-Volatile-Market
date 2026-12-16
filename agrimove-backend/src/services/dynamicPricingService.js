'use strict';

/**
 * DynamicPricingService — Adaptive fares for volatile agricultural markets.
 *
 * Extends pricingService.calculateFare with four transparent multipliers:
 *
 *   demandSupply    — open transport requests vs AVAILABLE vehicles in the region
 *   fuelIndex       — configurable fuel price index (admin-updatable)
 *   seasonal        — month-of-year harvest factor table
 *   perishability   — urgency surcharge for the crop's perishability level,
 *                     amplified when the delivery deadline is imminent
 *
 * Every fare returns a complete breakdown: the raw inputs, each factor's own
 * multiplier, the unclamped product, the applied clamps, and the final
 * adjusted fare.  The total multiplier is clamped to [0.8, 2.0] by default so
 * farmers never face runaway surge pricing and providers never see a collapse
 * below cost.
 *
 * Pure multiplier math (computeMultipliers) is separated from data gathering
 * (calculateDynamicFare) so unit tests need no database.
 */

const pricingService = require('./pricingService');
const PricingConfigRepo = require('../db/repositories/pricingConfig.repository');
const { pgPool } = require('../config/postgres');
const { haversineKm } = require('../modules/matching/scoring/distanceScore');

// ─── Default rule set (persisted into pricing_config on first read) ──────────

const DEFAULT_RULES = Object.freeze({
  demandSupply: {
    elasticity:   0.4,   // multiplier moves 0.4 per unit of demand/supply imbalance
    minMultiplier: 0.9,
    maxMultiplier: 1.5,
  },
  fuel: {
    index: parseFloat(process.env.FUEL_PRICE_INDEX || '1'), // 1.0 = baseline
    elasticity:   0.3,
    minMultiplier: 0.9,
    maxMultiplier: 1.4,
  },
  seasonal: {
    // 1-based month → factor. Defaults are neutral; admins raise harvest months.
    months: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  },
  perishabilityUrgency: {
    surchargeByLevel: { LOW: 1.0, MEDIUM: 1.05, HIGH: 1.12, CRITICAL: 1.20 },
    urgentHoursThreshold: 24, // deadline closer than this → extra urgency bump
    urgentBump: 0.08,
    maxMultiplier: 1.35,
  },
  totals: {
    minMultiplier: 0.8,
    maxMultiplier: 2.0,
  },
});

// ─── Pure multiplier computation ──────────────────────────────────────────────

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Compute every pricing multiplier from an already-gathered context.
 * Pure function — no database access, fully deterministic, unit-testable.
 *
 * @param {object} ctx
 * @param {number} ctx.openRequests       — OPEN transport requests in region
 * @param {number} ctx.availableVehicles  — AVAILABLE vehicles serving region
 * @param {number} ctx.fuelIndex          — current fuel price index (1 = baseline)
 * @param {number} ctx.month              — 1..12
 * @param {string} ctx.perishabilityLevel— LOW | MEDIUM | HIGH | CRITICAL
 * @param {number} ctx.deadlineHoursRemaining — hours until deliveryDeadline (may be negative)
 * @param {object} [ctx.rules]            — override rule set (defaults otherwise)
 * @returns {{ multipliers, inputs, unclampedTotal, totalMultiplier, clamped }}
 */
const computeMultipliers = (ctx) => {
  const rules = ctx.rules || DEFAULT_RULES;

  // ── Demand/supply ─────────────────────────────────────────────────────────
  // ratio = openRequests / max(availableVehicles, 1).  ratio 1 → neutral.
  // Zero demand (ratio 0) and zero supply are handled by the per-factor clamp,
  // so a region with no vehicles can never produce a division error.
  const supply    = Math.max(ctx.availableVehicles || 0, 1);
  const ratio     = (ctx.openRequests || 0) / supply;
  const ds        = rules.demandSupply;
  const demandSupply = clamp(
    1 + ds.elasticity * (ratio - 1),
    ds.minMultiplier,
    ds.maxMultiplier
  );

  // ── Fuel index ────────────────────────────────────────────────────────────
  const fuelIndex = Number.isFinite(ctx.fuelIndex) ? ctx.fuelIndex : 1;
  const f         = rules.fuel;
  const fuel = clamp(
    1 + f.elasticity * (fuelIndex - 1),
    f.minMultiplier,
    f.maxMultiplier
  );

  // ── Seasonal / peak-harvest ───────────────────────────────────────────────
  const month      = clamp(Math.round(ctx.month || new Date().getMonth() + 1), 1, 12);
  const months     = (rules.seasonal && Array.isArray(rules.seasonal.months))
    ? rules.seasonal.months
    : DEFAULT_RULES.seasonal.months;
  const seasonal   = clamp(Number(months[month - 1]) || 1, 0.9, 1.3);

  // ── Perishability urgency ─────────────────────────────────────────────────
  const pu          = rules.perishabilityUrgency;
  const level       = ctx.perishabilityLevel || 'LOW';
  const surcharge   = (pu.surchargeByLevel && pu.surchargeByLevel[level] !== undefined)
    ? pu.surchargeByLevel[level]
    : 1.0;
  const hoursLeft   = Number.isFinite(ctx.deadlineHoursRemaining)
    ? ctx.deadlineHoursRemaining
    : Number.POSITIVE_INFINITY;
  const urgent      = hoursLeft <= (pu.urgentHoursThreshold || 24);
  const perishability = clamp(
    surcharge * (urgent ? 1 + (pu.urgentBump || 0) : 1),
    1.0,
    pu.maxMultiplier || 1.35
  );

  const multipliers = {
    demandSupply:  Number(demandSupply.toFixed(4)),
    fuelIndex:     Number(fuel.toFixed(4)),
    seasonal:      Number(seasonal.toFixed(4)),
    perishabilityUrgency: Number(perishability.toFixed(4)),
  };

  const unclampedTotal =
    multipliers.demandSupply *
    multipliers.fuelIndex *
    multipliers.seasonal *
    multipliers.perishabilityUrgency;

  const t    = rules.totals;
  const total = clamp(unclampedTotal, t.minMultiplier, t.maxMultiplier);

  return {
    multipliers,
    inputs: {
      openRequests:      ctx.openRequests || 0,
      availableVehicles: ctx.availableVehicles || 0,
      demandSupplyRatio: Number(ratio.toFixed(4)),
      fuelIndex,
      month,
      perishabilityLevel: level,
      deadlineHoursRemaining: Number.isFinite(hoursLeft) ? Number(hoursLeft.toFixed(2)) : null,
      deadlineUrgent: urgent,
    },
    unclampedTotal: Number(unclampedTotal.toFixed(4)),
    totalMultiplier: Number(total.toFixed(4)),
    clamped: Number(total.toFixed(4)) !== Number(unclampedTotal.toFixed(4)),
  };
};

// ─── Region statistics (PostgreSQL) ──────────────────────────────────────────

/**
 * Count OPEN requests and AVAILABLE vehicles for a region.
 * Region is matched against the request's pickup city/state and the provider's
 * registered city / service zones.  With no region given, counts are global.
 */
const gatherRegionStats = async (region) => {
  const regionParam = region ? String(region).trim() : null;

  const [openRes, vehicleRes] = await Promise.all([
    pgPool.query(
      `SELECT COUNT(*)::int AS c FROM transport_requests
       WHERE status = 'OPEN'
         AND ($1::text IS NULL OR pickup_city ILIKE $1 OR pickup_state ILIKE $1)`,
      [regionParam]
    ),
    pgPool.query(
      `SELECT COUNT(*)::int AS c FROM vehicles v
       JOIN logistics_providers lp ON lp.id = v.provider_id
       WHERE v.status = 'AVAILABLE'
         AND v.is_deleted = FALSE
         AND ($1::text IS NULL OR lp.address_city ILIKE $1 OR lp.service_zones @> ARRAY[$1])`,
      [regionParam]
    ),
  ]);

  return {
    openRequests:     openRes.rows[0].c,
    availableVehicles: vehicleRes.rows[0].c,
  };
};

// ─── Configuration passthrough (admin module consumes these) ─────────────────

const getRules = async () => {
  const { rules } = await PricingConfigRepo.getRules(DEFAULT_RULES);
  return mergeWithDefaults(rules);
};

const updateRules = async (patch, updatedBy) => {
  const current = await getRules();
  const next = mergeWithDefaults({ ...current, ...patch });
  await PricingConfigRepo.saveRules(next, updatedBy);
  return next;
};

/** Deep-merges a stored/patched rule set onto defaults so missing keys never break pricing. */
const mergeWithDefaults = (partial) => {
  const p = partial || {};
  return {
    demandSupply:        { ...DEFAULT_RULES.demandSupply, ...(p.demandSupply || {}) },
    fuel:                { ...DEFAULT_RULES.fuel, ...(p.fuel || {}) },
    seasonal: {
      months: Array.isArray(p.seasonal && p.seasonal.months) && p.seasonal.months.length === 12
        ? p.seasonal.months.map((m) => Number(m) || 1)
        : [...DEFAULT_RULES.seasonal.months],
    },
    perishabilityUrgency: { ...DEFAULT_RULES.perishabilityUrgency, ...(p.perishabilityUrgency || {}) },
    totals:              { ...DEFAULT_RULES.totals, ...(p.totals || {}) },
  };
};

const getFuelIndex = async () => (await getRules()).fuel.index;
const updateFuelIndex = async (index, updatedBy) => {
  const current = await getRules();
  const next = mergeWithDefaults({ ...current, fuel: { ...current.fuel, index } });
  await PricingConfigRepo.saveRules(next, updatedBy);
  return next;
};

// ─── Fare computation ─────────────────────────────────────────────────────────

/**
 * Build the pricing context (multipliers) for a transport request.
 * Used directly by the matching engine (cost estimates) and by the fare path.
 *
 * @param {object} request — transport request (region, perishability, deadline)
 */
const buildPricingContext = async (request) => {
  const rules = await getRules();
  const region = request.pickupLocation?.city || request.pickupLocation?.state || null;
  const stats = await gatherRegionStats(region);

  const deadline = request.deliveryDeadline ? new Date(request.deliveryDeadline) : null;
  const hoursRemaining = deadline
    ? (deadline.getTime() - Date.now()) / 3600000
    : Number.POSITIVE_INFINITY;

  return computeMultipliers({
    ...stats,
    fuelIndex: rules.fuel.index,
    month: new Date().getMonth() + 1,
    perishabilityLevel: request.perishabilityLevel || 'LOW',
    deadlineHoursRemaining: hoursRemaining,
    rules,
  });
};

/**
 * Full dynamic fare: pricingService.calculateFare extended by the multiplier set.
 *
 * @param {object} args
 * @param {number|null} [args.distanceKm]    — route distance (pickup→destination haversine when omitted)
 * @param {string|null} [args.vehicleType]   — optional vehicle type for the rate table
 * @param {number} args.quantityTonnes
 * @param {object} args.request              — transport request (region/perishability/deadline/coords)
 * @param {object} [args.rules]              — rule override (tests)
 */
const calculateDynamicFare = async ({
  distanceKm = null,
  vehicleType = null,
  quantityTonnes,
  request,
  rules,
}) => {
  const effectiveRules = rules ? mergeWithDefaults(rules) : await getRules();

  // Derive distance from the request's own coordinates when the caller didn't supply one
  let dist = distanceKm;
  if ((dist === null || dist === undefined) && request) {
    const p = request.pickupLocation?.coordinates;
    const d = request.destination?.coordinates;
    if (Array.isArray(p) && p.length === 2 && Array.isArray(d) && d.length === 2) {
      dist = haversineKm(p[1], p[0], d[1], d[0]);
    }
  }

  // Base fare: use the rate table when a vehicle type is known, else a
  // distance-only fallback so quotations still price distance-driven requests.
  let base;
  if (vehicleType && dist) {
    base = pricingService.calculateFare(dist, vehicleType, quantityTonnes || 1);
  } else {
    const perKm = dist ? dist * 12 * (quantityTonnes || 1) : 0; // TRUCK baseline rate
    base = {
      distanceKm: dist ? Number(dist.toFixed(2)) : null,
      vehicleType: vehicleType || null,
      quantityTonnes: quantityTonnes || 1,
      baseFare: pricingService.calculateFare(1, 'TRUCK', 1).baseFare, // constant BASE_FARE
      ratePerKmPerTonne: 12,
      distanceCharge: Number(perKm.toFixed(2)),
      totalFare: Number((pricingService.calculateFare(1, 'TRUCK', 1).baseFare + perKm).toFixed(2)),
      currency: 'INR',
    };
  }

  // Multiplier context. When a caller injects rules (unit tests), no DB reads
  // happen: region stats fall back to a neutral 1:1 demand/supply ratio.
  const useInjectedRules = Boolean(rules);
  const stats = useInjectedRules
    ? { openRequests: 1, availableVehicles: 1 } // ratio 1 → neutral demand/supply
    : await gatherRegionStats(
        request?.pickupLocation?.city || request?.pickupLocation?.state || null
      );

  const deadline = request?.deliveryDeadline ? new Date(request.deliveryDeadline) : null;
  const pricingCtx = computeMultipliers({
    ...stats,
    fuelIndex: effectiveRules.fuel.index,
    month: new Date().getMonth() + 1,
    perishabilityLevel: request?.perishabilityLevel || 'LOW',
    deadlineHoursRemaining: deadline ? (deadline.getTime() - Date.now()) / 3600000 : Number.POSITIVE_INFINITY,
    rules: effectiveRules,
  });

  const adjustedFare = Number((base.totalFare * pricingCtx.totalMultiplier).toFixed(2));

  return {
    ...base,
    dynamicPricing: {
      ...pricingCtx,
      adjustedFare,
      rulesVersion: 'dynamic_pricing_rules',
    },
  };
};

module.exports = {
  DEFAULT_RULES,
  computeMultipliers,
  gatherRegionStats,
  buildPricingContext,
  calculateDynamicFare,
  getRules,
  updateRules,
  getFuelIndex,
  updateFuelIndex,
  mergeWithDefaults,
};
