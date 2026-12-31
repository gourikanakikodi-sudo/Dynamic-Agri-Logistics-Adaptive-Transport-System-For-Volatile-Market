'use strict';

/**
 * Matching Controller — PostgreSQL implementation (Step 5G)
 *
 * Reads and writes TransportRequest via TRRepo (PostgreSQL).
 * Reads Crop via CropRepo (PostgreSQL).
 * matching.service still uses Vehicle/Driver Mongoose models (intact — not yet migrated).
 */

const matchingService = require('./matching.service');
const TRRepo    = require('../../db/repositories/transport_request.repository');
const CropRepo  = require('../../db/repositories/crop.repository');
const ApiError  = require('../../utils/ApiError');
const ApiResponse  = require('../../utils/ApiResponse');
const asyncHandler = require('../../utils/asyncHandler');
const { HTTP_STATUS }   = require('../../constants/httpStatus.constants');
const { REQUEST_STATUS } = require('../../constants/requestStatus.constants');
const { ADMIN_ROLES }   = require('../../constants/roles.constants');

const getRecommendations = asyncHandler(async (req, res) => {
  const { requestId } = req.params;
  const mode = (req.query.mode || 'MULTIFACTOR').toUpperCase();

  if (!['MULTIFACTOR', 'NEAREST', 'CHEAPEST'].includes(mode)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'mode must be MULTIFACTOR, NEAREST, or CHEAPEST.');
  }

  // Read from PostgreSQL
  const request = await TRRepo.findById(requestId);
  if (!request) { throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Transport request not found.'); }

  // Ownership check
  if (!ADMIN_ROLES.includes(req.user.role) &&
      String(request.requesterId) !== String(req.user._id)) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied.');
  }

  if (![REQUEST_STATUS.OPEN, REQUEST_STATUS.MATCHED].includes(request.status)) {
    throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY,
      `Matching can only be run on OPEN or MATCHED requests. Current status: ${request.status}.`);
  }

  // Fetch crop info from PostgreSQL for matching engine
  const cropInfo = await CropRepo.findById(request.cropId);
  const enrichedRequest = {
    ...request,
    // matching.service expects pickupLocation.coordinates as [lng, lat]
    pickupLocation: {
      ...request.pickupLocation,
      coordinates: request.pickupLocation.coordinates || null,
    },
    cropInfo,
  };

  const recommendations = await matchingService.matchVehicles(enrichedRequest, mode);

  // Persist or clear MULTIFACTOR results atomically while the request remains matchable.
  if (mode === 'MULTIFACTOR') {
    const updated = await TRRepo.updateMatchingResults(
      requestId,
      recommendations.map((r) => ({
        vehicleId:      r.vehicleId?.toString ? r.vehicleId.toString() : r.vehicleId,
        providerId:     r.providerId?.toString ? r.providerId.toString() : r.providerId,
        overallScore:   r.overallScore,
        rank:           r.rank,
        scoreBreakdown: r.scoreBreakdown || {},
        estimatedCost:  r.estimatedCost,
        reason:         r.reason,
      }))
    );
    if (!updated) {
      throw new ApiError(HTTP_STATUS.CONFLICT, 'Request changed during matching. Retry after refreshing.');
    }
  }
  res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK,
    `Matching completed (${mode} mode). ${recommendations.length} vehicle(s) found.`,
    { mode, requestId, totalCandidates: recommendations.length, recommendations }
  ));
});

module.exports = { getRecommendations };
