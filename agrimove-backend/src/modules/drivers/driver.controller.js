'use strict';

/**
 * Driver Controller — Sprint 4
 * HTTP layer only. Business logic in driver.service.js.
 */

const driverService = require('./driver.service');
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

// GET /api/v1/drivers/me
const getMyProfile = asyncHandler(async (req, res) => {
  const driver = await driverService.getMyProfile(req.user._id);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Driver profile fetched.', { driver })
  );
});

// POST /api/v1/drivers
const createDriver = asyncHandler(async (req, res) => {
  const driver = await driverService.createDriver(
    req.user._id, req.body, withContext(req.user, req)
  );
  res.status(HTTP_STATUS.CREATED).json(
    new ApiResponse(HTTP_STATUS.CREATED, 'Driver added to roster.', { driver })
  );
});

// GET /api/v1/drivers/available
const getAvailableDrivers = asyncHandler(async (req, res) => {
  const drivers = await driverService.getAvailableDrivers(req.user._id);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Available drivers fetched.', { drivers })
  );
});

// GET /api/v1/providers/me/drivers
const getMyDrivers = asyncHandler(async (req, res) => {
  const result = await driverService.getMyDrivers(req.user._id, req.query);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Your drivers fetched.', result)
  );
});

// GET /api/v1/drivers
const listDrivers = asyncHandler(async (req, res) => {
  const result = await driverService.listDrivers(req.query, req.user);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Drivers fetched.', result)
  );
});

// GET /api/v1/drivers/:id
const getDriverById = asyncHandler(async (req, res) => {
  const driver = await driverService.getDriverById(req.params.id, req.user);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Driver fetched.', { driver })
  );
});

// PATCH /api/v1/drivers/:id
const updateDriver = asyncHandler(async (req, res) => {
  const driver = await driverService.updateDriver(
    req.params.id, req.body, withContext(req.user, req)
  );
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Driver updated.', { driver })
  );
});

// PATCH /api/v1/drivers/:id/availability
const updateAvailability = asyncHandler(async (req, res) => {
  const driver = await driverService.updateAvailability(
    req.params.id, req.body.availability, withContext(req.user, req)
  );
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Driver availability updated.', { driver })
  );
});

// PATCH /api/v1/drivers/:id/location
const updateLocation = asyncHandler(async (req, res) => {
  const io = req.app.get('io');
  const driver = await driverService.updateLocation(
    req.params.id, req.body, withContext(req.user, req), io
  );
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Location updated.', { driver })
  );
});

// PATCH /api/v1/drivers/:id/license
const uploadLicenseDoc = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Please upload a license document.');
  }
  const driver = await driverService.uploadLicenseDoc(
    req.params.id, req.file.buffer, withContext(req.user, req)
  );
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'License document uploaded.', { driver })
  );
});

// DELETE /api/v1/drivers/:id
const deleteDriver = asyncHandler(async (req, res) => {
  await driverService.deleteDriver(req.params.id, withContext(req.user, req));
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Driver removed from roster.')
  );
});

module.exports = {
  createDriver, getAvailableDrivers, getMyDrivers, listDrivers,
  getDriverById, getMyProfile, updateDriver, updateAvailability, updateLocation,
  uploadLicenseDoc, deleteDriver,
};
