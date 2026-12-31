'use strict';

/**
 * Vehicle Routes — /api/v1/vehicles
 * Also exports providerVehicleRouter for /api/v1/providers/me/vehicles
 */

const { Router } = require('express');
const ctrl = require('./vehicle.controller');
const authenticate = require('../../middlewares/authenticate.middleware');
const authorize = require('../../middlewares/authorize.middleware');
const validate = require('../../middlewares/validate.middleware');
const { handleUpload, uploadDocument } = require('../../middlewares/upload.middleware');
const {
  createVehicleSchema,
  updateVehicleSchema,
  updateVehicleStatusSchema,
  uploadVehicleDocSchema,
  listVehiclesQuerySchema,
} = require('./vehicle.validator');
const { ROLES } = require('../../constants/roles.constants');

const router = Router();
router.use(authenticate);

// Must be before /:id to avoid route conflict
router.get(
  '/available',
  authorize(ROLES.LOGISTICS_PROVIDER, ROLES.ADMIN, ROLES.SUPER_ADMIN),
  ctrl.getAvailableVehicles
);

// POST /vehicles
router.post(
  '/',
  authorize(ROLES.LOGISTICS_PROVIDER, ROLES.AGENT),
  validate(createVehicleSchema),
  ctrl.createVehicle
);

// GET /vehicles
router.get(
  '/',
  authorize(ROLES.LOGISTICS_PROVIDER, ROLES.ADMIN, ROLES.SUPER_ADMIN, ROLES.FARMER, ROLES.AGENT),
  validate(listVehiclesQuerySchema, 'query'),
  ctrl.listVehicles
);

// GET /vehicles/:id
router.get('/:id', ctrl.getVehicleById);

// PATCH /vehicles/:id
router.patch(
  '/:id',
  authorize(ROLES.LOGISTICS_PROVIDER, ROLES.ADMIN, ROLES.SUPER_ADMIN),
  validate(updateVehicleSchema),
  ctrl.updateVehicle
);

// PATCH /vehicles/:id/status
router.patch(
  '/:id/status',
  authorize(ROLES.LOGISTICS_PROVIDER, ROLES.ADMIN, ROLES.SUPER_ADMIN),
  validate(updateVehicleStatusSchema),
  ctrl.updateVehicleStatus
);

// POST /vehicles/:id/documents
router.post(
  '/:id/documents',
  authorize(ROLES.LOGISTICS_PROVIDER, ROLES.ADMIN, ROLES.SUPER_ADMIN),
  handleUpload(uploadDocument),
  validate(uploadVehicleDocSchema),
  ctrl.uploadDocument
);

// DELETE /vehicles/:id/documents/:documentId
router.delete(
  '/:id/documents/:documentId',
  authorize(ROLES.LOGISTICS_PROVIDER, ROLES.ADMIN, ROLES.SUPER_ADMIN),
  ctrl.deleteDocument
);

// DELETE /vehicles/:id
router.delete(
  '/:id',
  authorize(ROLES.LOGISTICS_PROVIDER, ROLES.ADMIN, ROLES.SUPER_ADMIN),
  ctrl.deleteVehicle
);

// POST /vehicles/:vehicleId/assign-driver/:driverId
router.post(
  '/:vehicleId/assign-driver/:driverId',
  authorize(ROLES.LOGISTICS_PROVIDER, ROLES.AGENT),
  ctrl.assignDriver
);

// DELETE /vehicles/:vehicleId/assign-driver
router.delete(
  '/:vehicleId/assign-driver',
  authorize(ROLES.LOGISTICS_PROVIDER),
  ctrl.unassignDriver
);

// Provider sub-resource router
const providerVehicleRouter = Router({ mergeParams: true });
providerVehicleRouter.use(authenticate);
providerVehicleRouter.get(
  '/',
  authorize(ROLES.LOGISTICS_PROVIDER, ROLES.AGENT),
  ctrl.getMyVehicles
);

module.exports = { router, providerVehicleRouter };
