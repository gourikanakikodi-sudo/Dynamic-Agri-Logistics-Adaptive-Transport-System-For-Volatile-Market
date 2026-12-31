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
  const invitation = await driverService.createDriver(
    req.user._id, req.body, withContext(req.user, req)
  );
  res.status(HTTP_STATUS.CREATED).json(
    new ApiResponse(HTTP_STATUS.CREATED, 'Invitation sent. The driver must accept before joining your fleet.', { invitation })
  );
});

const findEligibleDriver = asyncHandler(async (req, res) => {
  const driver = await driverService.findEligibleDriver(req.user._id, req.query.phone);
  res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK,
    driver ? 'Eligible driver found.' : 'No eligible Driver account found for this mobile number.', { driver }));
});

const listMyProviderInvitations = asyncHandler(async (req, res) => {
  const invitations = await driverService.listMyProviderInvitations(req.user._id);
  res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, 'Provider invitations fetched.', { invitations }));
});

const respondToProviderInvitation = (accept) => asyncHandler(async (req, res) => {
  const result = await driverService.respondToProviderInvitation(req.user._id, req.params.invitationId, accept);
  const messages = {
    ACCEPTED: 'Provider invitation accepted. Your account is now linked to the fleet.',
    DECLINED: 'Provider invitation declined.',
    EXPIRED: 'This provider invitation has expired.',
    NOT_FOUND: 'Provider invitation not found.',
    NOT_PENDING: 'This provider invitation has already been answered.',
    INELIGIBLE: 'This account or provider is no longer eligible.',
    ALREADY_ASSOCIATED: 'This Driver account is already linked to a fleet.',
  };
  const status = result.outcome === 'ACCEPTED' || result.outcome === 'DECLINED' ? 200
    : result.outcome === 'NOT_FOUND' ? 404 : 409;
  res.status(status).json(new ApiResponse(status, messages[result.outcome] || 'Invitation could not be processed.', result));
});

const acceptProviderInvitation = respondToProviderInvitation(true);
const declineProviderInvitation = respondToProviderInvitation(false);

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

const verifyDriver = asyncHandler(async (req,res) => {
  const { pgPool } = require('../../config/postgres');
  const result = await pgPool.query(`UPDATE drivers SET verification_status='VERIFIED'
    WHERE id=$1 AND verification_status='PENDING' AND license_expiry>=current_date
    AND is_active AND NOT is_deleted RETURNING id`, [req.params.id]);
  if (!result.rowCount) throw new ApiError(409, 'Check driver status and licence expiry.');
  require('../auditlog/auditlog.service').log({
    eventType:'DRIVER_UPDATED',actorId:req.user._id,actorRole:req.user.role,
    targetId:req.params.id,targetModel:'Driver',description:'Verified driver licence',ipAddress:req.ip
  });
  res.json(new ApiResponse(200,'Driver verified.',result.rows[0]));
});

module.exports = {
  verifyDriver,
  findEligibleDriver, listMyProviderInvitations, acceptProviderInvitation, declineProviderInvitation,
  createDriver, getAvailableDrivers, getMyDrivers, listDrivers,
  getDriverById, getMyProfile, updateDriver, updateAvailability, updateLocation,
  uploadLicenseDoc, deleteDriver,
};
