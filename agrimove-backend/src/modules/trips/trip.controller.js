'use strict';

const svc         = require('./trip.service');
const asyncHandler = require('../../utils/asyncHandler');
const ApiResponse  = require('../../utils/ApiResponse');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');

const ctx = (req) => ({ _id: req.user._id, email: req.user.email, role: req.user.role, _ipAddress: req.ip });

const reportDisruption = asyncHandler(async (req, res) => {
  const result = await svc.reportDisruption(req.params.id, req.body, ctx(req));
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Disruption reported. Reassignment processed where feasible.', result)
  );
});

const listReassignmentOptions = asyncHandler(async (req, res) => {
  const result = await svc.listReassignmentOptions(req.params.id, req.user);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Reassignment options fetched.', result)
  );
});

const createTrip = asyncHandler(async (req, res) => {
  const io = req.app.get('io');
  const trip = await svc.createTrip(req.params.bookingId, req.body.driverId, ctx(req), io);
  res.status(HTTP_STATUS.CREATED).json(new ApiResponse(HTTP_STATUS.CREATED, 'Trip created.', { trip }));
});

const listTrips = asyncHandler(async (req, res) => {
  const result = await svc.listTrips(req.query, req.user);
  res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, 'Trips fetched.', result));
});

const getTripById = asyncHandler(async (req, res) => {
  const trip = await svc.getTripById(req.params.id, req.user);
  res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, 'Trip fetched.', { trip }));
});

const updateStatus = asyncHandler(async (req, res) => {
  const { status, notes } = req.body;
  const io = req.app.get('io');
  const trip = await svc.updateTripStatus(req.params.id, status, ctx(req), notes, io);
  res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, `Trip status updated to ${status}.`, { trip }));
});

const confirmDelivery = asyncHandler(async (req, res) => {
  const io = req.app.get('io');
  const trip = await svc.confirmDelivery(req.params.id, ctx(req), req.body, io);
  res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, 'Delivery confirmed successfully.', { trip }));
});

module.exports = {
  createTrip, listTrips, getTripById, updateStatus, confirmDelivery,
  reportDisruption, listReassignmentOptions,
};
