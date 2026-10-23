'use strict';

const svc         = require('./booking.service');
const asyncHandler = require('../../utils/asyncHandler');
const ApiResponse  = require('../../utils/ApiResponse');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');

const ctx = (req) => ({ _id: req.user._id, email: req.user.email, role: req.user.role, _ipAddress: req.ip });

const createBooking = asyncHandler(async (req, res) => {
  const booking = await svc.createBooking(req.user._id, req.body, ctx(req));
  res.status(HTTP_STATUS.CREATED).json(new ApiResponse(HTTP_STATUS.CREATED, 'Booking created, awaiting provider confirmation.', { booking }));
});

const listBookings = asyncHandler(async (req, res) => {
  const result = await svc.listBookings(req.query, req.user);
  res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, 'Bookings fetched.', result));
});

const getBookingById = asyncHandler(async (req, res) => {
  const booking = await svc.getBookingById(req.params.id, req.user);
  res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, 'Booking fetched.', { booking }));
});

const confirmBooking = asyncHandler(async (req, res) => {
  const io = req.app.get('io');
  const booking = await svc.updateBookingStatus(req.params.id, 'CONFIRMED', {
    actorId: req.user._id, actorRole: req.user.role, io,
  });
  res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, 'Booking confirmed.', { booking }));
});

const rejectBooking = asyncHandler(async (req, res) => {
  const io = req.app.get('io');
  const booking = await svc.updateBookingStatus(req.params.id, 'REJECTED', {
    reason: req.body.reason, actorId: req.user._id, actorRole: req.user.role, io,
  });
  res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, 'Booking rejected.', { booking }));
});

const cancelBooking = asyncHandler(async (req, res) => {
  const io = req.app.get('io');
  const booking = await svc.updateBookingStatus(req.params.id, 'CANCELLED', {
    reason: req.body.reason, actorId: req.user._id, actorRole: req.user.role, io,
  });
  res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, 'Booking cancelled.', { booking }));
});

module.exports = { createBooking, listBookings, getBookingById, confirmBooking, rejectBooking, cancelBooking };
