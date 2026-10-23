'use strict';

/**
 * Tracking Controller — Phase 2
 * HTTP layer only. Business logic in tracking.service.js.
 */

const svc             = require('./tracking.service');
const asyncHandler    = require('../../utils/asyncHandler');
const ApiResponse     = require('../../utils/ApiResponse');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');

// Actor context — mirrors exact pattern used throughout the project
const ctx = (req) => ({
  _id:        req.user._id,
  email:      req.user.email,
  role:       req.user.role,
  _ipAddress: req.ip,
});

// POST /tracking
const createTrackingEvent = asyncHandler(async (req, res) => {
  const io = req.app.get('io');
  const tracking = await svc.createTrackingEvent(req.body, ctx(req), io);
  res.status(HTTP_STATUS.CREATED).json(
    new ApiResponse(HTTP_STATUS.CREATED, 'Tracking event recorded.', { tracking })
  );
});

// GET /tracking
const listTrackingEvents = asyncHandler(async (req, res) => {
  const result = await svc.listTrackingEvents(req.query, req.user);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Tracking events fetched.', result)
  );
});

// GET /tracking/:id
const getTrackingEventById = asyncHandler(async (req, res) => {
  const tracking = await svc.getTrackingEventById(req.params.id, req.user);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Tracking event fetched.', { tracking })
  );
});

// PATCH /tracking/:id
const updateTrackingEvent = asyncHandler(async (req, res) => {
  const io = req.app.get('io');
  const tracking = await svc.updateTrackingEvent(req.params.id, req.body, ctx(req), io);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Tracking event updated.', { tracking })
  );
});

// GET /tracking/trip/:tripId
const getTrackingForTrip = asyncHandler(async (req, res) => {
  const result = await svc.getTrackingForTrip(req.params.tripId, req.query, req.user);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Trip tracking events fetched.', result)
  );
});

// GET /tracking/trip/:tripId/latest
const getLatestTrackingForTrip = asyncHandler(async (req, res) => {
  const result = await svc.getLatestTrackingForTrip(req.params.tripId, req.user);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Latest tracking for trip fetched.', result)
  );
});

module.exports = {
  createTrackingEvent,
  listTrackingEvents,
  getTrackingEventById,
  updateTrackingEvent,
  getTrackingForTrip,
  getLatestTrackingForTrip,
};
