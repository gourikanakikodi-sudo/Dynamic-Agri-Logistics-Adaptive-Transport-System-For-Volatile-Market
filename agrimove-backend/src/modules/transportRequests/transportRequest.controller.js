
'use strict';

const svc = require('./transportRequest.service');
const asyncHandler = require('../../utils/asyncHandler');
const ApiResponse = require('../../utils/ApiResponse');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');
const { resolveLocation: resolveLocationService } = require('../../services/locationService');
const ApiError = require('../../utils/ApiError');

const ctx = (req) => ({
  _id: req.user._id,
  email: req.user.email,
  role: req.user.role,
  _ipAddress: req.ip
});

// Create transport request
const createRequest = asyncHandler(async (req, res) => {
  const request = await svc.createRequest(
    req.user._id,
    req.body,
    ctx(req)
  );

  res.status(HTTP_STATUS.CREATED).json(
    new ApiResponse(
      HTTP_STATUS.CREATED,
      'Transport request created.',
      { request }
    )
  );
});

// Calculate transport fare quote
const getTransportQuote = asyncHandler(async (req, res) => {
  const quote = await svc.getTransportQuote(req.body);

  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(
      HTTP_STATUS.OK,
      'Transport fare calculated successfully.',
      { quote }
    )
  );
});

const resolveLocation = asyncHandler(async (req, res) => {
  let location;
  try {
    location = await resolveLocationService({ address: req.body.address });
  } catch (error) {
    throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY, error.message);
  }
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Location coordinates resolved.', { location })
  );
});

// Submit transport request
const submitRequest = asyncHandler(async (req, res) => {
  const request = await svc.submitRequest(
    req.params.id,
    req.user._id
  );

  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(
      HTTP_STATUS.OK,
      'Request submitted for matching.',
      { request }
    )
  );
});

// List transport requests
const listRequests = asyncHandler(async (req, res) => {
  const result = await svc.listRequests(req.query, req.user);

  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(
      HTTP_STATUS.OK,
      'Requests fetched.',
      result
    )
  );
});

// Get transport request by ID
const getRequestById = asyncHandler(async (req, res) => {
  const request = await svc.getRequestById(
    req.params.id,
    req.user
  );

  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(
      HTTP_STATUS.OK,
      'Request fetched.',
      { request }
    )
  );
});

// Update transport request
const updateRequest = asyncHandler(async (req, res) => {
  const request = await svc.updateRequest(
    req.params.id,
    req.body,
    req.user._id
  );

  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(
      HTTP_STATUS.OK,
      'Request updated.',
      { request }
    )
  );
});

// Cancel transport request
const cancelRequest = asyncHandler(async (req, res) => {
  const request = await svc.cancelRequest(
    req.params.id,
    req.user._id,
    req.body?.reason
  );

  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(
      HTTP_STATUS.OK,
      'Request cancelled.',
      { request }
    )
  );
});

const rejectRequestForProvider = asyncHandler(async (req, res) => {
  const decision = await svc.rejectRequestForProvider(
    req.params.id,
    ctx(req),
    req.body.reason
  );
  res.status(HTTP_STATUS.CREATED).json(
    new ApiResponse(HTTP_STATUS.CREATED, 'Request declined for this provider.', { decision })
  );
});

const listProviderRejections = asyncHandler(async (req, res) => {
  const rejections = await svc.listProviderRejections(ctx(req));
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Provider rejection history fetched.', { rejections })
  );
});

module.exports = {
  createRequest,
  getTransportQuote,
  resolveLocation,
  submitRequest,
  listRequests,
  getRequestById,
  updateRequest,
  cancelRequest,
  rejectRequestForProvider,
  listProviderRejections,
};
