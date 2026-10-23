'use strict';

/**
 * Logistics Provider Controller — Sprint 4
 * HTTP layer only. All business logic lives in logisticsProvider.service.js.
 */

const providerService = require('./logisticsProvider.service');
const asyncHandler = require('../../utils/asyncHandler');
const ApiResponse = require('../../utils/ApiResponse');
const ApiError = require('../../utils/ApiError');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');

const withContext = (user, req) => ({
  _id:       user._id,
  email:     user.email,
  role:      user.role,
  _ipAddress: req.ip,
  _userAgent: req.headers['user-agent'],
});

// POST /api/v1/logistics-providers
const createProvider = asyncHandler(async (req, res) => {
  const provider = await providerService.createProvider(
    req.user._id, req.body, withContext(req.user, req)
  );
  res.status(HTTP_STATUS.CREATED).json(
    new ApiResponse(HTTP_STATUS.CREATED, 'Provider profile created. Pending admin verification.', { provider })
  );
});

// GET /api/v1/logistics-providers/me
const getMyProvider = asyncHandler(async (req, res) => {
  const provider = await providerService.getMyProvider(req.user._id);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Provider profile fetched successfully.', { provider })
  );
});

// PATCH /api/v1/logistics-providers/me
const updateProvider = asyncHandler(async (req, res) => {
  const provider = await providerService.updateProvider(
    req.user._id, req.body, withContext(req.user, req)
  );
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Provider profile updated.', { provider })
  );
});

// PATCH /api/v1/logistics-providers/me/service-zones
const updateServiceZones = asyncHandler(async (req, res) => {
  const provider = await providerService.updateServiceZones(
    req.user._id, req.body.serviceZones, withContext(req.user, req)
  );
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Service zones updated.', { provider })
  );
});

// POST /api/v1/logistics-providers/me/documents
const uploadDocument = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Please upload a document file.');
  }
  const provider = await providerService.uploadProviderDocument(
    req.user._id, req.file.buffer, req.body.docType, withContext(req.user, req)
  );
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Document uploaded successfully.', { provider })
  );
});

// DELETE /api/v1/logistics-providers/me/documents/:documentId
const deleteDocument = asyncHandler(async (req, res) => {
  const provider = await providerService.deleteProviderDocument(
    req.user._id, req.params.documentId, withContext(req.user, req)
  );
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Document removed successfully.', { provider })
  );
});

// GET /api/v1/logistics-providers/:id
const getProviderById = asyncHandler(async (req, res) => {
  const provider = await providerService.getProviderById(req.params.id);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Provider fetched successfully.', { provider })
  );
});

// GET /api/v1/logistics-providers
const listProviders = asyncHandler(async (req, res) => {
  // Pass the caller's role so the service applies the correct visibility filter.
  // Non-admins see only VERIFIED + active providers.
  // Admins can see all statuses.
  const result = await providerService.listProviders(req.query, req.user.role);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Providers fetched successfully.', result)
  );
});

// ── Admin verification actions ────────────────────────────────────────────────

// PATCH /api/v1/admin/logistics-providers/:id/approve
const approveProvider = asyncHandler(async (req, res) => {
  const provider = await providerService.approveProvider(
    req.params.id, withContext(req.user, req)
  );
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Provider approved successfully.', { provider })
  );
});

// PATCH /api/v1/admin/logistics-providers/:id/reject
const rejectProvider = asyncHandler(async (req, res) => {
  const provider = await providerService.rejectProvider(
    req.params.id, req.body.reason, withContext(req.user, req)
  );
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Provider rejected.', { provider })
  );
});

// PATCH /api/v1/admin/logistics-providers/:id/suspend
const suspendProvider = asyncHandler(async (req, res) => {
  const provider = await providerService.suspendProvider(
    req.params.id, req.body.reason, withContext(req.user, req)
  );
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Provider suspended.', { provider })
  );
});

// GET /api/v1/admin/logistics-providers/pending
const listPendingProviders = asyncHandler(async (req, res) => {
  const result = await providerService.listPendingProviders(req.query);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Pending providers fetched.', result)
  );
});

module.exports = {
  createProvider, getMyProvider, updateProvider, updateServiceZones,
  uploadDocument, deleteDocument, getProviderById, listProviders,
  approveProvider, rejectProvider, suspendProvider, listPendingProviders,
};
