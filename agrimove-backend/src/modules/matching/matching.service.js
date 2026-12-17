'use strict';

/**
 * Matching Service — Multi-Factor Intelligent Vehicle Recommendation
 * PostgreSQL implementation (DEF-009 fix)
 *
 * Vehicle and driver data now read from PostgreSQL via VehicleRepo / DriverRepo.
 *
 * Phase 4 — real distance:
 *   Vehicles have no currentLocation column; the vehicle's position is derived
 *   in this priority:
 *     1. DRIVER_GPS        — the assigned driver's latest GPS fix (drivers table)
 *     2. PROVIDER_GPS      — latest GPS fix of any AVAILABLE driver of the same provider
 *     3. PROVIDER_BASE     — centroid of the provider's registered address city
 *     4. DEFAULT           — DEFAULT_DISTANCE_KM when nothing is known
 *   The chosen source is returned as `distanceSource` on every result row so
 *   the API response is transparent about how distance was computed.
 */

const VehicleRepo = require('../../db/repositories/vehicle.repository');
const DriverRepo  = require('../../db/repositories/driver.repository');

const { capacityScore }      = require('./scoring/capacityScore');
const { distanceScore, haversineKm } = require('./scoring/distanceScore');
const { costScore, estimateCost }    = require('./scoring/costScore');
const { ratingScore }        = require('./scoring/ratingScore');
const { reliabilityScore }   = require('./scoring/reliabilityScore');
const { perishabilityScore } = require('./scoring/perishabilityScore');
const { deadlineScore }      = require('./scoring/deadlineScore');
const DynamicPricing = require('../../services/dynamicPricingService');

const {
  WEIGHTS_BY_PERISHABILITY,
  MIN_CAPACITY_RATIO,
  DEADLINE_FEASIBILITY_FACTOR,
  DEFAULT_SPEED_KMH,
  DEFAULT_DISTANCE_KM,
  CITY_CENTROIDS,
  MAX_CANDIDATES,
} = require('./matching.config');

// ─── Deadline feasibility check ────────────────────────────────────────────────

const isDeadlineFeasible = (distanceKm, request) => {
  const travelHours = distanceKm / DEFAULT_SPEED_KMH;
  const pickupMs    = new Date(request.requestedPickupTime).getTime();
  const deadlineMs  = new Date(request.deliveryDeadline).getTime();
  const windowHours = (deadlineMs - pickupMs) / 3600000;
  return travelHours <= windowHours * DEADLINE_FEASIBILITY_FACTOR;
};

// ─── Score a single candidate ──────────────────────────────────────────────────

const scoreCandidate = (vehicle, provider, request, distanceKm, allDistances, allCosts, pricingMultiplier) => {
  const perishability = request.perishabilityLevel || 'MEDIUM';
  const weights       = WEIGHTS_BY_PERISHABILITY[perishability] || WEIGHTS_BY_PERISHABILITY.MEDIUM;

  const travelHours = distanceKm / DEFAULT_SPEED_KMH;
  // Dynamic market price (Phase 5): base rate-table cost times the adaptive multiplier.
  const baseCost   = estimateCost(vehicle.vehicleType, distanceKm, request.quantityTonnes);
  const estCost    = Math.round(baseCost * pricingMultiplier);

  const requiresRefrigeration = request.cropInfo ? request.cropInfo.requiresRefrigeration : false;

  const minDist = Math.min(...allDistances);
  const maxDist = Math.max(...allDistances);
  const minCost = Math.min(...allCosts);
  const maxCost = Math.max(...allCosts);

  const breakdown = {
    capacity:     capacityScore(vehicle.capacity.weightTons, request.quantityTonnes),
    cost:         costScore(estCost, request.budgetMax, minCost, maxCost),
    rating:       ratingScore(provider.rating?.average, provider.rating?.count),
    reliability:  reliabilityScore(provider.completedOnTime ?? null, provider.totalTrips ?? null),
    perishability:perishabilityScore(vehicle.vehicleType, perishability, requiresRefrigeration),
    deadline:     deadlineScore(travelHours, request.requestedPickupTime, request.deliveryDeadline),
    distance:     distanceScore(distanceKm, minDist, maxDist),
  };

  const overallScore =
    breakdown.capacity      * weights.capacity      +
    breakdown.cost          * weights.cost          +
    breakdown.rating        * weights.rating        +
    breakdown.reliability   * weights.reliability   +
    breakdown.perishability * weights.perishability +
    breakdown.deadline      * weights.deadline      +
    breakdown.distance      * weights.distance;

  return {
    overallScore:        Math.round(overallScore * 10) / 10,
    scoreBreakdown:      breakdown,
    estimatedCost:       estCost,
    estimatedCostBase:   baseCost,
    estimatedDistanceKm: Math.round(distanceKm),
    estimatedTravelHours:Math.round(travelHours * 10) / 10,
  };
};

// ─── Reason generator ─────────────────────────────────────────────────────────

const generateReason = (scoreBreakdown, perishability, overallScore) => {
  const highlights = [];
  if (scoreBreakdown.capacity     >= 90) {highlights.push('excellent capacity fit');}
  if (scoreBreakdown.distance     >= 80) {highlights.push('close to pickup location');}
  if (scoreBreakdown.reliability  >= 80) {highlights.push('high vendor reliability');}
  if (scoreBreakdown.deadline     >= 80) {highlights.push('strong deadline margin');}
  if (scoreBreakdown.cost         >= 80) {highlights.push('competitive pricing');}
  if (scoreBreakdown.perishability >= 85) {highlights.push('well-suited for this crop type');}

  const perishNote = ['HIGH', 'CRITICAL'].includes(perishability)
    ? 'Reliability and deadline suitability were prioritised given the perishable nature of the crop. '
    : '';

  const highlightText = highlights.length > 0
    ? `Strengths: ${highlights.join(', ')}.`
    : 'Acceptable match for this transport request.';

  return `${perishNote}${highlightText} Overall score: ${overallScore}/100.`;
};

// ─── Main matching function ────────────────────────────────────────────────────

/**
 * Match and rank available vehicles for a transport request.
 * Reads Vehicle and Driver data from PostgreSQL.
 *
 * @param {object} request - TransportRequest (with pickupLocation.coordinates and cropInfo)
 * @param {string} mode    - 'MULTIFACTOR' | 'NEAREST' | 'CHEAPEST'
 * @returns {Array}
 */
const matchVehicles = async (request, mode = 'MULTIFACTOR') => {
  const pickupCoords = request.pickupLocation?.coordinates;

  // ── Adaptive pricing context (Phase 5) ──────────────────────────────────────
  // One multiplier set per request: demand/supply in the pickup region, the
  // admin-configured fuel index, the seasonal harvest factor, and the crop's
  // perishability urgency. Every cost figure below is dynamic-adjusted and the
  // pre-multiplier base cost is preserved as estimatedCostBase.
  const pricingCtx        = await DynamicPricing.buildPricingContext(request);
  const pricingMultiplier = pricingCtx.totalMultiplier;
  const dynCost = (vehicleType, distanceKm, tonnes) =>
    Math.round(estimateCost(vehicleType, distanceKm, tonnes) * pricingMultiplier);

  // ── Fetch AVAILABLE vehicles from PostgreSQL (with provider data) ──────────
  // VehicleRepo.list() returns vehicles with providerId populated (company_name etc.)
  // MAX_CANDIDATES caps the query to avoid runaway scans.
  const { data: vehicles } = await VehicleRepo.list({
    status: 'AVAILABLE',
    page:   1,
    limit:  MAX_CANDIDATES,
    sort:   'created_at',
    order:  'asc',
  });

  // ── Fetch AVAILABLE drivers from PostgreSQL (for provider-has-driver check) ─
  const { data: availableDrivers } = await DriverRepo.list({
    availability: 'AVAILABLE',
    page:  1,
    limit: 1000,  // generous cap — we only need provider IDs
  });

  // Build a Set of provider IDs that have at least one available driver
  const providerIdsWithDriver = new Set(
    availableDrivers
      .map((d) => {
        const pid = typeof d.providerId === 'object'
          ? (d.providerId._id || d.providerId.id)
          : d.providerId;
        return pid ? String(pid) : null;
      })
      .filter(Boolean)
  );

  // ── Bulk-resolve real GPS locations for all candidate vehicles ────────────
  // DriverRepo.bulkGetVehicleLocations returns Map<vehicleId, {lat,lng}> using:
  //   1. the vehicle's assigned driver GPS, then
  //   2. the most recent AVAILABLE-driver GPS of the same provider.
  const vehicleIdList   = vehicles.map((v) => v._id || v.id);
  const providerIdList  = vehicles.map((v) => {
    const p = (typeof v.providerId === 'object' && v.providerId !== null) ? v.providerId : null;
    return p ? (p._id || p.id) : null;
  });
  const vehicleLocations = await DriverRepo.bulkGetVehicleLocations(vehicleIdList, providerIdList);

  /**
   * Resolve the distance between a vehicle and the request's pickup point.
   * Returns { km, source } where source documents which fallback tier was used.
   */
  const resolveDistance = (vehicle, provider) => {
    const vid = vehicle._id || vehicle.id;

    // Tier 1 & 2: real driver GPS (assigned driver, else provider's best AVAILABLE driver)
    const gps = vehicleLocations.get(vid);
    if (pickupCoords && gps) {
      return {
        km:     haversineKm(gps.lat, gps.lng, pickupCoords[1], pickupCoords[0]),
        source: 'DRIVER_GPS',
      };
    }

    // Defensive: honour a vehicle-level GPS if one is ever attached
    if (pickupCoords && vehicle.currentLocation?.coordinates?.length === 2) {
      const [vLng, vLat] = vehicle.currentLocation.coordinates;
      return {
        km:     haversineKm(vLat, vLng, pickupCoords[1], pickupCoords[0]),
        source: 'VEHICLE_GPS',
      };
    }

    // Tier 3: provider's registered base city centroid
    if (pickupCoords) {
      const cityKey   = String(provider?.addressCity || '').trim().toLowerCase();
      const centroid  = CITY_CENTROIDS[cityKey];
      if (centroid) {
        return {
          km:     haversineKm(centroid.lat, centroid.lng, pickupCoords[1], pickupCoords[0]),
          source: 'PROVIDER_BASE',
        };
      }
    }

    // Tier 4: nothing known — flat default distance
    return { km: DEFAULT_DISTANCE_KM, source: 'DEFAULT' };
  };

  const candidates = [];

  for (const vehicle of vehicles) {
    // Resolve provider — VehicleRepo.list() populates providerId as an object
    const provider = typeof vehicle.providerId === 'object' && vehicle.providerId !== null
      ? vehicle.providerId
      : null;

    if (!provider) {continue;}

    const providerIdStr = String(provider._id || provider.id);

    // Provider-level hard constraints
    if (provider.verificationStatus !== 'VERIFIED' || !provider.isActive) {continue;}
    if (!providerIdsWithDriver.has(providerIdStr)) {continue;}

    // Capacity hard constraint
    if (vehicle.capacity.weightTons < request.quantityTonnes * MIN_CAPACITY_RATIO) {continue;}

    // Vehicle type preference
    if (request.preferredVehicleType && vehicle.vehicleType !== request.preferredVehicleType) {continue;}

    // Refrigeration hard constraint
    if (request.cropInfo?.requiresRefrigeration && vehicle.vehicleType !== 'REFRIGERATED_TRUCK') {continue;}

    // Real distance — driver GPS → provider AVAILABLE-driver GPS → provider base city → default
    const { km: distanceKm, source: distanceSource } = resolveDistance(vehicle, provider);

    // Deadline feasibility hard constraint
    if (!isDeadlineFeasible(distanceKm, request)) {continue;}

    candidates.push({ vehicle, provider, distanceKm, distanceSource });
  }

  if (candidates.length === 0) {return [];}

  // ── NEAREST baseline ────────────────────────────────────────────────────────
  if (mode === 'NEAREST') {
    const sorted = [...candidates].sort((a, b) => a.distanceKm - b.distanceKm);
    return sorted.slice(0, 1).map((c, i) => ({
      rank:                i + 1,
      vehicleId:           c.vehicle._id,
      vehicleType:         c.vehicle.vehicleType,
      registrationNumber:  c.vehicle.registrationNumber,
      capacity:            c.vehicle.capacity,
      providerId:          c.provider._id || c.provider.id,
      companyName:         c.provider.companyName,
      estimatedDistanceKm: Math.round(c.distanceKm),
      distanceSource:       c.distanceSource,
      estimatedCostBase:   estimateCost(c.vehicle.vehicleType, c.distanceKm, request.quantityTonnes),
      estimatedCost:       dynCost(c.vehicle.vehicleType, c.distanceKm, request.quantityTonnes),
      dynamicMultiplier:   pricingMultiplier,
      mode:                'NEAREST',
      reason:              `Selected as nearest available vehicle (${Math.round(c.distanceKm)} km from pickup).`,
    }));
  }

  // ── CHEAPEST baseline ───────────────────────────────────────────────────────
  if (mode === 'CHEAPEST') {
    const withCost = candidates.map((c) => ({
      ...c,
      estCost: dynCost(c.vehicle.vehicleType, c.distanceKm, request.quantityTonnes),
      estCostBase: estimateCost(c.vehicle.vehicleType, c.distanceKm, request.quantityTonnes),
    }));
    const sorted = [...withCost].sort((a, b) => a.estCost - b.estCost);
    return sorted.slice(0, 1).map((c, i) => ({
      rank:                i + 1,
      vehicleId:           c.vehicle._id,
      vehicleType:         c.vehicle.vehicleType,
      registrationNumber:  c.vehicle.registrationNumber,
      capacity:            c.vehicle.capacity,
      providerId:          c.provider._id || c.provider.id,
      companyName:         c.provider.companyName,
      estimatedDistanceKm: Math.round(c.distanceKm),
      distanceSource:       c.distanceSource,
      estimatedCostBase:   c.estCostBase,
      estimatedCost:       c.estCost,
      dynamicMultiplier:   pricingMultiplier,
      mode:                'CHEAPEST',
      reason:              `Selected as cheapest available vehicle (estimated ₹${c.estCost}).`,
    }));
  }

  // ── MULTIFACTOR scoring ─────────────────────────────────────────────────────
  const allDistances = candidates.map((c) => c.distanceKm);
  const allCosts     = candidates.map((c) =>
    dynCost(c.vehicle.vehicleType, c.distanceKm, request.quantityTonnes)
  );

  const scored = candidates.map((c) => {
    const result = scoreCandidate(c.vehicle, c.provider, request, c.distanceKm, allDistances, allCosts, pricingMultiplier);
    return { ...c, ...result };
  });

  scored.sort((a, b) => b.overallScore - a.overallScore);

  return scored.map((c, i) => ({
    rank:                i + 1,
    vehicleId:           c.vehicle._id,
    vehicleType:         c.vehicle.vehicleType,
    registrationNumber:  c.vehicle.registrationNumber,
    capacity:            c.vehicle.capacity,
    providerId:          c.provider._id || c.provider.id,
    companyName:         c.provider.companyName,
    overallScore:        c.overallScore,
    scoreBreakdown:      c.scoreBreakdown,
    estimatedCostBase:   c.estimatedCostBase,
    estimatedCost:       c.estimatedCost,
    dynamicMultiplier:   pricingMultiplier,
    estimatedDistanceKm: c.estimatedDistanceKm,
    distanceSource:      c.distanceSource,
    estimatedTravelHours:c.estimatedTravelHours,
    mode:                'MULTIFACTOR',
    reason:              generateReason(c.scoreBreakdown, request.perishabilityLevel, c.overallScore),
    weightsUsed:         WEIGHTS_BY_PERISHABILITY[request.perishabilityLevel || 'MEDIUM'],
  }));
};

module.exports = { matchVehicles };
