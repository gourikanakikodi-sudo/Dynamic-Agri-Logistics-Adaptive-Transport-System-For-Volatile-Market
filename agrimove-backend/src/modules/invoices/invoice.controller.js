'use strict';

const svc             = require('./invoice.service');
const asyncHandler    = require('../../utils/asyncHandler');
const ApiResponse     = require('../../utils/ApiResponse');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');

const ctx = (req) => ({
  _id:        req.user._id,
  email:      req.user.email,
  role:       req.user.role,
  _ipAddress: req.ip,
});

// POST /invoices
const createInvoice = asyncHandler(async (req, res) => {
  const invoice = await svc.createInvoice(req.body, ctx(req));
  res.status(HTTP_STATUS.CREATED).json(
    new ApiResponse(HTTP_STATUS.CREATED, 'Invoice created successfully.', { invoice })
  );
});

// GET /invoices
const listInvoices = asyncHandler(async (req, res) => {
  const result = await svc.listInvoices(req.query, req.user);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Invoices fetched.', result)
  );
});

// GET /invoices/:id
const getInvoiceById = asyncHandler(async (req, res) => {
  const invoice = await svc.getInvoiceById(req.params.id, req.user);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Invoice fetched.', { invoice })
  );
});

// PATCH /invoices/:id
const updateInvoice = asyncHandler(async (req, res) => {
  const invoice = await svc.updateInvoice(req.params.id, req.body, ctx(req));
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Invoice updated.', { invoice })
  );
});

// PATCH /invoices/:id/status
const updateInvoiceStatus = asyncHandler(async (req, res) => {
  const invoice = await svc.updateInvoiceStatus(req.params.id, req.body, ctx(req));
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, `Invoice status updated to ${req.body.status}.`, { invoice })
  );
});

// POST /invoices/:id/pod
const uploadPod = asyncHandler(async (req, res) => {
  const invoice = await svc.uploadPod(req.params.id, req.body.podUrl, ctx(req));
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Proof of delivery uploaded.', { invoice })
  );
});

module.exports = {
  createInvoice,
  listInvoices,
  getInvoiceById,
  updateInvoice,
  updateInvoiceStatus,
  uploadPod,
};
