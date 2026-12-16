'use strict';

/**
 * Pricing Controller — HTTP layer only. Business logic lives in
 * pricing.service.js / services/dynamicPricingService.js.
 */

const svc             = require('./pricing.service');
const asyncHandler    = require('../../utils/asyncHandler');
const ApiResponse     = require('../../utils/ApiResponse');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');

const ctx = (req) => ({
  _id:        req.user._id,
  email:      req.user.email,
  role:       req.user.role,
  _ipAddress: req.ip,
});

// GET /admin/pricing/rules
const getRules = asyncHandler(async (req, res) => {
  const result = await svc.getRules();
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Pricing rules fetched successfully.', result)
  );
});

// PUT /admin/pricing/rules
const updateRules = asyncHandler(async (req, res) => {
  const result = await svc.updateRules(req.body, ctx(req));
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Pricing rules updated successfully.', result)
  );
});

// PATCH /admin/pricing/fuel-index
const updateFuelIndex = asyncHandler(async (req, res) => {
  const result = await svc.updateFuelIndex(req.body.fuelPriceIndex, ctx(req));
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Fuel price index updated successfully.', result)
  );
});

// GET /admin/pricing/simulate
const simulateMultiplier = asyncHandler(async (req, res) => {
  const result = await svc.simulateMultiplier(req.query);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Multiplier preview computed successfully.', result)
  );
});

module.exports = {
  getRules,
  updateRules,
  updateFuelIndex,
  simulateMultiplier,
};
