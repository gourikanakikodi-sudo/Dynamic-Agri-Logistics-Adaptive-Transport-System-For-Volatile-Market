'use strict';

/**
 * Vehicle Controller — Sprint 4
 * HTTP layer only. Business logic in vehicle.service.js.
 */

const vehicleService = require('./vehicle.service');
const asyncHandler = require('../../utils/asyncHandler');
const ApiResponse = require('../../utils/ApiResponse');
const ApiError = require('../../utils/ApiError');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');

const withContext = (user, req) => ({
  _id:        user._id,
  email:      user.email,
  role:       user.role,
  _ipAddress: req.ip,
  _userAgent: req.headers['user-agent'],
});

// POST /api/v1/vehicles
const createVehicle = asyncHandler(async (req, res) => {
  const vehicle = await vehicleService.createVehicle(
    req.user._id, req.body, withContext(req.user, req)
  );
  res.status(HTTP_STATUS.CREATED).json(
    new ApiResponse(HTTP_STATUS.CREATED, 'Vehicle added to fleet.', { vehicle })
  );
});

// GET /api/v1/vehicles/available
const getAvailableVehicles = asyncHandler(async (req, res) => {
  const vehicles = await vehicleService.getAvailableVehicles(req.user._id);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Available vehicles fetched.', { vehicles })
  );
});

// GET /api/v1/providers/me/vehicles
const getMyVehicles = asyncHandler(async (req, res) => {
  const result = await vehicleService.getMyVehicles(req.user._id, req.query);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Fleet fetched.', result)
  );
});

// GET /api/v1/vehicles
const listVehicles = asyncHandler(async (req, res) => {
  const result = await vehicleService.listVehicles(req.query, req.user);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Vehicles fetched.', result)
  );
});

// GET /api/v1/vehicles/:id
const getVehicleById = asyncHandler(async (req, res) => {
  const vehicle = await vehicleService.getVehicleById(req.params.id, req.user);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Vehicle fetched.', { vehicle })
  );
});

// PATCH /api/v1/vehicles/:id
const updateVehicle = asyncHandler(async (req, res) => {
  const vehicle = await vehicleService.updateVehicle(
    req.params.id, req.body, withContext(req.user, req)
  );
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Vehicle updated.', { vehicle })
  );
});

// PATCH /api/v1/vehicles/:id/status
const updateVehicleStatus = asyncHandler(async (req, res) => {
  const vehicle = await vehicleService.updateVehicleStatus(
    req.params.id, req.body.status, withContext(req.user, req)
  );
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, `Vehicle status updated to ${req.body.status}.`, { vehicle })
  );
});

// POST /api/v1/vehicles/:id/documents
const uploadDocument = asyncHandler(async (req, res) => {
  if (!req.file) {throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Please upload a document file.');}
  const vehicle = await vehicleService.uploadVehicleDocument(
    req.params.id, req.file.buffer, req.body, withContext(req.user, req)
  );
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Document uploaded.', { vehicle })
  );
});

// DELETE /api/v1/vehicles/:id/documents/:documentId
const deleteDocument = asyncHandler(async (req, res) => {
  const vehicle = await vehicleService.deleteVehicleDocument(
    req.params.id, req.params.documentId, withContext(req.user, req)
  );
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Document removed.', { vehicle })
  );
});

// DELETE /api/v1/vehicles/:id
const deleteVehicle = asyncHandler(async (req, res) => {
  await vehicleService.deleteVehicle(req.params.id, withContext(req.user, req));
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Vehicle decommissioned.')
  );
});

// POST /api/v1/vehicles/:vehicleId/assign-driver/:driverId
const assignDriver = asyncHandler(async (req, res) => {
  const result = await vehicleService.assignDriver(
    req.params.vehicleId, req.params.driverId, withContext(req.user, req)
  );
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Driver assigned to vehicle.', result)
  );
});

// DELETE /api/v1/vehicles/:vehicleId/assign-driver
const unassignDriver = asyncHandler(async (req, res) => {
  const vehicle = await vehicleService.unassignDriver(
    req.params.vehicleId, withContext(req.user, req)
  );
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Driver unassigned from vehicle.', { vehicle })
  );
});

module.exports = {
  createVehicle, getAvailableVehicles, getMyVehicles, listVehicles,
  getVehicleById, updateVehicle, updateVehicleStatus, uploadDocument,
  deleteDocument, deleteVehicle, assignDriver, unassignDriver,
};
