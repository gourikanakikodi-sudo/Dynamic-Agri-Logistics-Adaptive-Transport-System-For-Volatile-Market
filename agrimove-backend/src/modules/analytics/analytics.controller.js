'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const ApiResponse = require('../../utils/ApiResponse');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');
const svc = require('./analytics.service');

const getPlatformSummary = asyncHandler(async (req, res) => {
  const summary = await svc.getPlatformSummary(req.query, req.user);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Platform analytics fetched.', { summary })
  );
});

module.exports = { getPlatformSummary };
