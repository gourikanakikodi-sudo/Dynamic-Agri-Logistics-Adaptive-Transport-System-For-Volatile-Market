'use strict';

/**
 * Driver Routes — /api/v1/drivers and /api/v1/providers/me/drivers
 */

const { Router } = require('express');
const ctrl = require('./driver.controller');
const authenticate = require('../../middlewares/authenticate.middleware');
const authorize = require('../../middlewares/authorize.middleware');
const validate = require('../../middlewares/validate.middleware');
const { handleUpload, uploadDocument } = require('../../middlewares/upload.middleware');
const {
  createDriverSchema,
  updateDriverSchema,
  updateAvailabilitySchema,
  updateLocationSchema,
  listDriversQuerySchema,
  eligibleDriverQuerySchema,
  invitationIdSchema,
} = require('./driver.validator');
const { ROLES } = require('../../constants/roles.constants');

const router = Router();
router.use(authenticate);
router.patch('/:id/verify', authorize(ROLES.ADMIN, ROLES.SUPER_ADMIN), ctrl.verifyDriver);

// Must be before /:id to avoid route conflict
router.get(
  '/available',
  authorize(ROLES.LOGISTICS_PROVIDER, ROLES.ADMIN, ROLES.SUPER_ADMIN),
  ctrl.getAvailableDrivers
);

// GET /api/v1/drivers/me — driver fetches their own profile
router.get(
  '/me',
  authorize(ROLES.DRIVER),
  ctrl.getMyProfile
);

router.get('/eligible', authorize(ROLES.LOGISTICS_PROVIDER, ROLES.AGENT),
  validate(eligibleDriverQuerySchema, 'query'), ctrl.findEligibleDriver);
router.get('/me/provider-invitations', authorize(ROLES.DRIVER), ctrl.listMyProviderInvitations);
router.post('/me/provider-invitations/:invitationId/accept', authorize(ROLES.DRIVER),
  validate(invitationIdSchema, 'params'), ctrl.acceptProviderInvitation);
router.post('/me/provider-invitations/:invitationId/decline', authorize(ROLES.DRIVER),
  validate(invitationIdSchema, 'params'), ctrl.declineProviderInvitation);

// POST /api/v1/drivers
router.post(
  '/',
  authorize(ROLES.LOGISTICS_PROVIDER, ROLES.AGENT),
  validate(createDriverSchema),
  ctrl.createDriver
);

// GET /api/v1/drivers
router.get(
  '/',
  authorize(ROLES.LOGISTICS_PROVIDER, ROLES.ADMIN, ROLES.SUPER_ADMIN),
  validate(listDriversQuerySchema, 'query'),
  ctrl.listDrivers
);

// GET /api/v1/drivers/:id
router.get(
  '/:id',
  authorize(ROLES.DRIVER, ROLES.AGENT, ROLES.LOGISTICS_PROVIDER, ROLES.ADMIN, ROLES.SUPER_ADMIN),
  ctrl.getDriverById
);

// PATCH /api/v1/drivers/:id
router.patch(
  '/:id',
  authorize(ROLES.LOGISTICS_PROVIDER, ROLES.ADMIN, ROLES.SUPER_ADMIN),
  validate(updateDriverSchema),
  ctrl.updateDriver
);

// PATCH /api/v1/drivers/:id/availability
router.patch(
  '/:id/availability',
  authorize(ROLES.LOGISTICS_PROVIDER, ROLES.DRIVER, ROLES.ADMIN, ROLES.SUPER_ADMIN),
  validate(updateAvailabilitySchema),
  ctrl.updateAvailability
);

// PATCH /api/v1/drivers/:id/location
router.patch(
  '/:id/location',
  authorize(ROLES.DRIVER),
  validate(updateLocationSchema),
  ctrl.updateLocation
);

// PATCH /api/v1/drivers/:id/license
router.patch(
  '/:id/license',
  authorize(ROLES.LOGISTICS_PROVIDER, ROLES.ADMIN, ROLES.SUPER_ADMIN),
  handleUpload(uploadDocument),
  ctrl.uploadLicenseDoc
);

// DELETE /api/v1/drivers/:id
router.delete(
  '/:id',
  authorize(ROLES.LOGISTICS_PROVIDER, ROLES.ADMIN, ROLES.SUPER_ADMIN),
  ctrl.deleteDriver
);

// ─── Provider sub-resource: /api/v1/providers/me/drivers ─────────────────────
// Mounted separately in routes/index.js
const providerDriverRouter = Router({ mergeParams: true });
providerDriverRouter.use(authenticate);
providerDriverRouter.get(
  '/',
  authorize(ROLES.LOGISTICS_PROVIDER, ROLES.AGENT),
  ctrl.getMyDrivers
);

module.exports = { router, providerDriverRouter };
