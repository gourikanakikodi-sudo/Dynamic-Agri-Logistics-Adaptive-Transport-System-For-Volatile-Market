'use strict';

const evalService  = require('./evaluation.service');
const asyncHandler = require('../../utils/asyncHandler');
const ApiResponse  = require('../../utils/ApiResponse');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');

// GET /api/v1/evaluation/report?dateFrom=&dateTo=&perishabilityLevel=
const getReport = asyncHandler(async (req, res) => {
  const { dateFrom, dateTo } = req.query;
  const report = await evalService.runEvaluation({ dateFrom, dateTo });
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Evaluation report generated.', report)
  );
});

// GET /api/v1/evaluation/compare/:requestId
const compareForRequest = asyncHandler(async (req, res) => {
  const result = await evalService.simulateComparison(req.params.requestId, req.user);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Algorithm comparison completed.', result)
  );
});

module.exports = { getReport, compareForRequest };
