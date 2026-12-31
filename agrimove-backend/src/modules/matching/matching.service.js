'use strict';

/**
 * Matching Service — Multi-Factor Intelligent Vehicle Recommendation
 * PostgreSQL implementation (DEF-009 fix)
 *
 * Vehicle and driver data now read from PostgreSQL via VehicleRepo / DriverRepo.
 * Scoring logic and algorithm unchanged.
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

const {
  WEIGHTS_BY_PERISHABILITY,

  DEADLINE_FEASIBILITY_FACTOR,
  DEFAULT_SPEED_KMH,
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

const scoreCandidate = (vehicle, provider, request, distanceKm, allDistances, allCosts) => {
  const perishability = request.perishabilityLevel || 'MEDIUM';
  const weights       = WEIGHTS_BY_PERISHABILITY[perishability] || WEIGHTS_BY_PERISHABILITY.MEDIUM;

  const travelHours = distanceKm / DEFAULT_SPEED_KMH;
  const estCost     = estimateCost(vehicle.vehicleType, distanceKm, request.quantityTonnes);

  const requiresRefrigeration = request.cropInfo ? request.cropInfo.requiresRefrigeration : false;

  const minDist = Math.min(...allDistances);
  const maxDist = Math.max(...allDistances);
  const minCost = Math.min(...allCosts);
  const maxCost = Math.max(...allCosts);

  const breakdown = {
    capacity:     capacityScore(vehicle.capacity.weightTons, request.quantityTonnes),
    cost:         costScore(estCost, request.budgetMax, minCost, maxCost),
    rating:       ratingScore(provider.rating?.average || 0, provider.rating?.count || 0),
    reliability:  reliabilityScore(provider.completedOnTime || 0, provider.totalTrips || 0),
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
    if (vehicle.capacity.weightTons < request.quantityTonnes) {continue;}
    // Preferred type is selected after suitability filtering so alternatives can be used.

    // Refrigeration hard constraint
    if (request.cropInfo?.requiresRefrigeration && vehicle.vehicleType !== 'REFRIGERATED_TRUCK') {continue;}

    // Distance calculation
    // vehicle.currentLocation is not stored on the PG vehicles table (it lives on drivers).
    // Fall back to 50 km default — same behaviour as before for vehicles without GPS.
    let distanceKm = 50;
    if (pickupCoords && vehicle.currentLocation?.coordinates?.length === 2) {
      const [vLng, vLat] = vehicle.currentLocation.coordinates;
      const [pLng, pLat] = pickupCoords;
      distanceKm = haversineKm(vLat, vLng, pLat, pLng);
    }

    // Deadline feasibility hard constraint
    if (!isDeadlineFeasible(distanceKm, request)) {continue;}

    candidates.push({ vehicle, provider, distanceKm });
  }

  const preferredCandidates = request.preferredVehicleType
    ? candidates.filter((candidate) => candidate.vehicle.vehicleType === request.preferredVehicleType)
    : [];
  if (preferredCandidates.length > 0) {
    candidates.splice(0, candidates.length, ...preferredCandidates);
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
      estimatedCost:       estimateCost(c.vehicle.vehicleType, c.distanceKm, request.quantityTonnes),
      mode:                'NEAREST',
      reason:              `Selected as nearest available vehicle (${Math.round(c.distanceKm)} km from pickup).`,
    }));
  }

  // ── CHEAPEST baseline ───────────────────────────────────────────────────────
  if (mode === 'CHEAPEST') {
    const withCost = candidates.map((c) => ({
      ...c,
      estCost: estimateCost(c.vehicle.vehicleType, c.distanceKm, request.quantityTonnes),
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
      estimatedCost:       c.estCost,
      mode:                'CHEAPEST',
      reason:              `Selected as cheapest available vehicle (estimated ₹${c.estCost}).`,
    }));
  }

  // ── MULTIFACTOR scoring ─────────────────────────────────────────────────────
  const allDistances = candidates.map((c) => c.distanceKm);
  const allCosts     = candidates.map((c) =>
    estimateCost(c.vehicle.vehicleType, c.distanceKm, request.quantityTonnes)
  );

  const scored = candidates.map((c) => {
    const result = scoreCandidate(c.vehicle, c.provider, request, c.distanceKm, allDistances, allCosts);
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
    estimatedCost:       c.estimatedCost,
    estimatedDistanceKm: c.estimatedDistanceKm,
    estimatedTravelHours:c.estimatedTravelHours,
    mode:                'MULTIFACTOR',
    reason:              generateReason(c.scoreBreakdown, request.perishabilityLevel, c.overallScore),
    weightsUsed:         WEIGHTS_BY_PERISHABILITY[request.perishabilityLevel || 'MEDIUM'],
  }));
};

module.exports = { matchVehicles };
