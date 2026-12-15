'use strict';

/**
 * Matching Evaluation Service
 *
 * Compares the three vehicle selection approaches on completed booking data:
 *   B1 — Nearest vehicle (single-factor: smallest distance to pickup)
 *   B2 — Cheapest vehicle (single-factor: lowest estimated cost)
 *   B3 — Multi-factor recommendation (proposed algorithm)
 *
 * Both runEvaluation and simulateComparison now use PostgreSQL exclusively
 * via the existing pg repositories. The legacy Mongoose model fallbacks have
 * been removed — all data lives in PostgreSQL.
 */

const { pgPool } = require('../../config/postgres');
const ApiError = require('../../utils/ApiError');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');
const { ADMIN_ROLES } = require('../../constants/roles.constants');

/**
 * Calculate summary statistics for an array of numbers.
 */
const stats = (arr) => {
  if (!arr.length) { return { count: 0, mean: 0, min: 0, max: 0 }; }
  const mean = arr.reduce((s, v) => s + v, 0) / arr.length;
  return {
    count: arr.length,
    mean:  Math.round(mean * 100) / 100,
    min:   Math.min(...arr),
    max:   Math.max(...arr),
  };
};

/**
 * Run the evaluation and return a comparison report.
 * Queries PostgreSQL bookings directly — no Mongoose.
 *
 * @param {object} filters  - Optional: { dateFrom, dateTo }
 * @returns {object} Evaluation report
 */
const runEvaluation = async (filters = {}) => {
  const params  = [];
  const clauses = ['b.status = $1'];
  params.push('COMPLETED');
  let pi = 2;

  if (filters.dateFrom) {
    clauses.push(`b.created_at >= $${pi++}`);
    params.push(new Date(filters.dateFrom));
  }
  if (filters.dateTo) {
    clauses.push(`b.created_at <= $${pi++}`);
    params.push(new Date(filters.dateTo));
  }

  const where = clauses.join(' AND ');

  const { rows: bookings } = await pgPool.query(
    `SELECT
       b.id,
       b.matching_mode,
       b.matching_score,
       b.score_breakdown,
       b.estimated_cost,
       r.crop_name,
       r.perishability_level,
       r.quantity_tonnes
     FROM bookings b
     LEFT JOIN transport_requests r ON r.id = b.request_id
     WHERE ${where}`,
    params
  );

  if (!bookings.length) {
    return {
      message: 'No completed bookings found for the specified filters. Evaluation requires completed booking data.',
      totalBookings: 0,
      results: {},
    };
  }

  // Group by matching mode
  const groups = { MULTIFACTOR: [], NEAREST: [], CHEAPEST: [], MANUAL: [] };
  for (const b of bookings) {
    const mode = b.matching_mode || 'MANUAL';
    if (groups[mode]) { groups[mode].push(b); }
  }

  const multifactorScores = groups.MULTIFACTOR
    .map((b) => (b.matching_score !== null ? parseFloat(b.matching_score) : null))
    .filter((v) => v !== null);

  const costsByMode = {
    MULTIFACTOR: groups.MULTIFACTOR.map((b) => parseFloat(b.estimated_cost)).filter(Boolean),
    NEAREST:     groups.NEAREST.map((b) => parseFloat(b.estimated_cost)).filter(Boolean),
    CHEAPEST:    groups.CHEAPEST.map((b) => parseFloat(b.estimated_cost)).filter(Boolean),
  };

  const multifactorCount = groups.MULTIFACTOR.length;

  const results = {
    B3_MULTIFACTOR: {
      label:            'Proposed Multi-Factor Algorithm',
      bookingCount:     multifactorCount,
      avgMatchingScore: stats(multifactorScores),
      avgEstimatedCost: stats(costsByMode.MULTIFACTOR),
    },
    B1_NEAREST: {
      label:            'Baseline 1 — Nearest Vehicle',
      bookingCount:     groups.NEAREST.length,
      avgEstimatedCost: stats(costsByMode.NEAREST),
      note:             'Nearest-vehicle bookings do not store multi-factor scores.',
    },
    B2_CHEAPEST: {
      label:            'Baseline 2 — Cheapest Vehicle',
      bookingCount:     groups.CHEAPEST.length,
      avgEstimatedCost: stats(costsByMode.CHEAPEST),
      note:             'Cheapest-vehicle bookings do not store multi-factor scores.',
    },
  };

  return {
    totalBookings: bookings.length,
    results,
    academicNote:  'Retrospective evaluation over completed bookings stored in PostgreSQL.',
  };
};

/**
 * Simulate a comparison for a single transport request using all three
 * matching modes. Returns what each algorithm would have ranked first.
 *
 * Uses PostgreSQL exclusively — no Mongoose fallback.
 *
 * @param {string} requestId
 * @param {object} actor      - Authenticated user { id, role }
 */
const simulateComparison = async (requestId, actor) => {
  const { matchVehicles } = require('../matching/matching.service');
  const TRRepo   = require('../../db/repositories/transport_request.repository');
  const CropRepo = require('../../db/repositories/crop.repository');

  const request = await TRRepo.findById(requestId);
  if (!request) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Transport request not found.');
  }

  if (!actor) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required.');
  }

  if (!ADMIN_ROLES.includes(actor.role)) {
    const ownerId = request.requesterId || request.farmerId;
    if (String(ownerId) !== String(actor.id || actor._id)) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied. You do not own this transport request.');
    }
  }

  let cropInfo = null;
  if (request.cropId) {
    cropInfo = await CropRepo.findById(request.cropId);
  }

  const enriched = { ...request, cropInfo };

  const [multifactor, nearest, cheapest] = await Promise.all([
    matchVehicles(enriched, 'MULTIFACTOR'),
    matchVehicles(enriched, 'NEAREST'),
    matchVehicles(enriched, 'CHEAPEST'),
  ]);

  const topOf = (arr) => arr[0] || null;

  return {
    requestId,
    cropName:           request.cropName,
    perishabilityLevel: request.perishabilityLevel,
    quantityTonnes:     request.quantityTonnes,
    deliveryDeadline:   request.deliveryDeadline,
    comparison: {
      B3_MULTIFACTOR: {
        label:      'Proposed Multi-Factor Algorithm',
        topResult:  topOf(multifactor),
        totalFound: multifactor.length,
      },
      B1_NEAREST: {
        label:      'Baseline 1 — Nearest Vehicle',
        topResult:  topOf(nearest),
        totalFound: nearest.length,
      },
      B2_CHEAPEST: {
        label:      'Baseline 2 — Cheapest Vehicle',
        topResult:  topOf(cheapest),
        totalFound: cheapest.length,
      },
    },
    sameVehicleSelected: topOf(multifactor) && topOf(nearest) && topOf(cheapest)
      ? (topOf(multifactor).vehicleId?.toString() === topOf(nearest).vehicleId?.toString() &&
         topOf(multifactor).vehicleId?.toString() === topOf(cheapest).vehicleId?.toString())
      : false,
    academicNote: 'If all three approaches select the same vehicle, the multi-factor algorithm agrees with simpler baselines for this scenario.',
  };
};

module.exports = { runEvaluation, simulateComparison };
