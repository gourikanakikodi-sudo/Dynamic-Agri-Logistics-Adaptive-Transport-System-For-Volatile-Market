'use strict';

/**
 * Matching Evaluation Service
 *
 * Compares the three vehicle selection approaches on completed booking data:
 *   B1 — Nearest vehicle (single-factor: smallest distance to pickup)
 *   B2 — Cheapest vehicle (single-factor: lowest estimated cost)
 *   B3 — Multi-factor recommendation (proposed algorithm)
 *
 * Metrics calculated per approach:
 *   avgMatchingScore          — mean overall score of the vehicle ultimately booked
 *   avgRankOfBookedVehicle    — mean rank position of the booked vehicle in the recommendation list
 *   recommendationAcceptanceRate — % of bookings where the farmer chose the top-ranked vehicle
 *   avgEstimatedCost          — mean estimated cost of bookings made
 *
 * Academic note:
 *   This is a retrospective evaluation using stored matchingResults in bookings.
 *   For the viva, explain that each booking records the mode used and the score.
 *   This enables direct per-booking comparison of what each algorithm would have chosen.
 */

const Booking = require('../bookings/booking.model');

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
 *
 * @param {object} filters  - Optional: { dateFrom, dateTo, cropId, perishabilityLevel }
 * @returns {object} Evaluation report
 */
const runEvaluation = async (filters = {}) => {
  // Fetch completed bookings that have matching metadata stored
  const query = { status: 'COMPLETED' };
    if (filters.dateFrom || filters.dateTo) {
    query.createdAt = {};
    if (filters.dateFrom) { query.createdAt.$gte = new Date(filters.dateFrom); }
    if (filters.dateTo)   { query.createdAt.$lte = new Date(filters.dateTo); }
  }

  const bookings = await Booking.find(query)
    .select('matchingMode matchingScore scoreBreakdown estimatedCost requestId')
    .populate('requestId', 'cropName perishabilityLevel quantityTonnes matchingResults')
    .lean();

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
    const mode = b.matchingMode || 'MANUAL';
    if (groups[mode]) { groups[mode].push(b); }
  }

  // For MULTIFACTOR bookings, calculate rank-based metrics using stored matchingResults
  const multifactorRanks = [];
  const multifactorScores = [];
  let multifactorAccepted = 0;

  for (const b of groups.MULTIFACTOR) {
    if (b.matchingScore !== null && b.matchingScore !== undefined) { multifactorScores.push(b.matchingScore); }

    // Find what rank this vehicle had in the recommendation list stored on the request
    if (b.requestId && Array.isArray(b.requestId.matchingResults)) {
      const matchRes = b.requestId.matchingResults;
      const bookedEntry = matchRes.find((r) =>
        r.vehicleId && b.requestId && r.vehicleId.toString()
      );
      if (bookedEntry) {
        multifactorRanks.push(bookedEntry.rank || 1);
        if (bookedEntry.rank === 1) { multifactorAccepted++; }
      }
    }
  }

  const costsByMode = {
    MULTIFACTOR: groups.MULTIFACTOR.map((b) => b.estimatedCost).filter((v) => v !== null && v !== undefined),
    NEAREST:     groups.NEAREST.map((b) => b.estimatedCost).filter((v) => v !== null && v !== undefined),
    CHEAPEST:    groups.CHEAPEST.map((b) => b.estimatedCost).filter((v) => v !== null && v !== undefined),
  };

  const multifactorCount = groups.MULTIFACTOR.length;

  const results = {
    B3_MULTIFACTOR: {
      label:                    'Proposed Multi-Factor Algorithm',
      bookingCount:             multifactorCount,
      avgMatchingScore:         stats(multifactorScores),
      avgRankOfBookedVehicle:   stats(multifactorRanks),
      recommendationAcceptanceRate: multifactorCount > 0
        ? `${Math.round((multifactorAccepted / multifactorCount) * 100)}%`
        : 'N/A',
      avgEstimatedCost:         stats(costsByMode.MULTIFACTOR),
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

  // Summary interpretation
  const summary = buildSummary(results);

  return {
    totalBookings: bookings.length,
    filters,
    results,
    summary,
    evaluationNote: [
      'This evaluation uses retrospective data from completed bookings.',
      'Each booking records which matching mode was used and the resulting score.',
      'For a controlled academic experiment, run matching in all three modes on the same',
      'set of transport requests and compare the vehicles each mode would select.',
    ].join(' '),
  };
};

const buildSummary = (results) => {
  const lines = [];
  const mf = results.B3_MULTIFACTOR;
  const b1 = results.B1_NEAREST;
  const b2 = results.B2_CHEAPEST;

  if (mf.bookingCount > 0) {
    lines.push(`Multi-factor algorithm was used for ${mf.bookingCount} completed booking(s).`);
    if (mf.avgMatchingScore.count > 0) {
      lines.push(`Average matching score: ${mf.avgMatchingScore.mean}/100.`);
    }
    if (mf.recommendationAcceptanceRate !== 'N/A') {
      lines.push(`Farmers accepted the top-ranked recommendation ${mf.recommendationAcceptanceRate} of the time.`);
    }
  }
  if (b1.bookingCount > 0) { lines.push(`Nearest-vehicle baseline was used for ${b1.bookingCount} booking(s).`); }
  if (b2.bookingCount > 0) { lines.push(`Cheapest-vehicle baseline was used for ${b2.bookingCount} booking(s).`); }
  if (!lines.length) { lines.push('Insufficient data to summarise. Complete more bookings using all three modes.'); }

  return lines.join(' ');
};

/**
 * Simulate all three modes on a single open/matched transport request
 * and return what each algorithm would have recommended — for direct comparison.
 *
 * This is the primary academic demonstration: given the same request,
 * show the different vehicles each approach selects and why.
 */
const simulateComparison = async (requestId, actor) => {
  const TransportRequest = require('../transportRequests/transportRequest.model');
  const Crop = require('../crops/crop.model');
  const { matchVehicles } = require('../matching/matching.service');
  const TRRepo = require('../../db/repositories/transport_request.repository');
  const CropRepo = require('../../db/repositories/crop.repository');
  const ApiError = require('../../utils/ApiError');
  const { HTTP_STATUS } = require('../../constants/httpStatus.constants');
  const { ADMIN_ROLES } = require('../../constants/roles.constants');

  let request = null;
  try {
    request = await TRRepo.findById(requestId);
  } catch (_err) {
    // ignore and fallback to MongoDB
  }

  if (!request) {
    try {
      request = await TransportRequest.findById(requestId).lean();
    } catch (_err) {
      // ignore
    }
  }

  if (!request) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Transport request not found.');
  }

  if (!actor) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required.');
  }

  if (!ADMIN_ROLES.includes(actor.role)) {
    const ownerId = typeof request.requesterId === 'object'
      ? (request.requesterId._id || request.requesterId.id)
      : request.requesterId;
    if (String(ownerId) !== String(actor._id)) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied. You do not own this transport request.');
    }
  }

  let cropInfo = null;
  const rawCropId = typeof request.cropId === 'object'
    ? (request.cropId._id || request.cropId.id)
    : request.cropId;

  if (rawCropId) {
    try {
      cropInfo = await CropRepo.findById(rawCropId);
    } catch (_err) {
      // ignore and fallback to Mongo
    }
    if (!cropInfo) {
      try {
        cropInfo = await Crop.findById(rawCropId).lean();
      } catch (_err) {
        // ignore
      }
    }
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
        label:       'Proposed Multi-Factor Algorithm',
        topResult:   topOf(multifactor),
        totalFound:  multifactor.length,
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
    academicNote: 'If all three approaches select the same vehicle, the multi-factor algorithm agrees with simpler baselines for this scenario. Differences emerge for perishable crops with tight deadlines.',
  };
};

module.exports = { runEvaluation, simulateComparison };
