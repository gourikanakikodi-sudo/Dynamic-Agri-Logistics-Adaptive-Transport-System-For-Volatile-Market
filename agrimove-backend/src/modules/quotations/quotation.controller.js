'use strict';

/**
 * Quotation Controller — Sprint 5
 * HTTP layer only. All business logic in quotation.service.js.
 */

const svc              = require('./quotation.service');
const asyncHandler     = require('../../utils/asyncHandler');
const ApiResponse      = require('../../utils/ApiResponse');
const { HTTP_STATUS }  = require('../../constants/httpStatus.constants');

// ── Actor context helper — mirrors pattern in transportRequest.controller.js ──
const ctx = (req) => ({
  _id:        req.user._id,
  email:      req.user.email,
  role:       req.user.role,
  _ipAddress: req.ip,
});

// ─── POST /quotations ────────────────────────────────────────────────────────
const createQuotation = asyncHandler(async (req, res) => {
  const quotation = await svc.createQuotation(req.user._id, req.body, ctx(req));
  res.status(HTTP_STATUS.CREATED).json(
    new ApiResponse(HTTP_STATUS.CREATED, 'Quotation submitted successfully.', { quotation })
  );
});

// ─── GET /quotations ─────────────────────────────────────────────────────────
const listQuotations = asyncHandler(async (req, res) => {
  const result = await svc.listQuotations(req.query, req.user);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Quotations fetched successfully.', result)
  );
});

// ─── GET /quotations/:id ─────────────────────────────────────────────────────
const getQuotationById = asyncHandler(async (req, res) => {
  const quotation = await svc.getQuotationById(req.params.id, req.user);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Quotation fetched successfully.', { quotation })
  );
});

// ─── PATCH /quotations/:id ───────────────────────────────────────────────────
const updateQuotation = asyncHandler(async (req, res) => {
  const quotation = await svc.updateQuotation(req.params.id, req.body, ctx(req));
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Quotation updated successfully.', { quotation })
  );
});

// ─── PATCH /quotations/:id/status ────────────────────────────────────────────
const updateQuotationStatus = asyncHandler(async (req, res) => {
  const { status, reason } = req.body;
  const quotation = await svc.updateQuotationStatus(req.params.id, status, ctx(req), reason);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, `Quotation ${status.toLowerCase()} successfully.`, { quotation })
  );
});

// ─── DELETE /quotations/:id ──────────────────────────────────────────────────
const deleteQuotation = asyncHandler(async (req, res) => {
  await svc.deleteQuotation(req.params.id, ctx(req));
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Quotation deleted successfully.')
  );
});

// ─── GET /providers/me/quotations ────────────────────────────────────────────
const listProviderQuotations = asyncHandler(async (req, res) => {
  const result = await svc.listProviderQuotations(req.query, req.user);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Provider quotations fetched successfully.', result)
  );
});

// ─── GET /transport-requests/:transportRequestId/quotations ──────────────────
const listByTransportRequest = asyncHandler(async (req, res) => {
  const result = await svc.listByTransportRequest(
    req.params.transportRequestId, req.query, req.user
  );
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Quotations for request fetched successfully.', result)
  );
});

module.exports = {
  createQuotation,
  listQuotations,
  getQuotationById,
  updateQuotation,
  updateQuotationStatus,
  deleteQuotation,
  listProviderQuotations,
  listByTransportRequest,
};
