'use strict';

/**
 * Tracking Routes — Phase 2
 * Mounted at: /api/v1/tracking
 *
 * Route ordering is deliberate:
 *   Specific paths (/trip/:tripId, /trip/:tripId/latest) MUST come before /:id
 *   to avoid Express mistaking "trip" for an ObjectId.
 */

const { Router }   = require('express');
const ctrl         = require('./tracking.controller');
const authenticate = require('../../middlewares/authenticate.middleware');
const authorize    = require('../../middlewares/authorize.middleware');
const validate     = require('../../middlewares/validate.middleware');
const {
  createTrackingEventSchema,
  updateTrackingEventSchema,
  listTrackingQuerySchema,
} = require('./tracking.validator');
const { ROLES } = require('../../constants/roles.constants');

// Roles permitted to create / update tracking events
const WRITE_ROLES = [
  ROLES.DRIVER,
  ROLES.LOGISTICS_PROVIDER,
  ROLES.ADMIN,
  ROLES.SUPER_ADMIN,
];

// All authenticated roles may read tracking (visibility enforced in service)
const router = Router();
router.use(authenticate);

// ── Write ─────────────────────────────────────────────────────────────────────

// POST /tracking
router.post(
  '/',
  authorize(...WRITE_ROLES),
  validate(createTrackingEventSchema),
  ctrl.createTrackingEvent
);

// ── Read — specific paths BEFORE /:id ────────────────────────────────────────

// GET /tracking/trip/:tripId/latest   ← must be before /trip/:tripId
router.get('/trip/:tripId/latest', ctrl.getLatestTrackingForTrip);

// GET /tracking/trip/:tripId
router.get(
  '/trip/:tripId',
  validate(listTrackingQuerySchema, 'query'),
  ctrl.getTrackingForTrip
);

// GET /tracking
router.get(
  '/',
  validate(listTrackingQuerySchema, 'query'),
  ctrl.listTrackingEvents
);

// GET /tracking/:id   ← after specific paths
router.get('/:id', ctrl.getTrackingEventById);

// PATCH /tracking/:id
router.patch(
  '/:id',
  authorize(...WRITE_ROLES),
  validate(updateTrackingEventSchema),
  ctrl.updateTrackingEvent
);

module.exports = router;
