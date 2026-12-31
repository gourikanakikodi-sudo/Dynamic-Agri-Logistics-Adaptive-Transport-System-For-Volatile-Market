'use strict';

/**
 * Logistics Provider Routes
 *
 * Mounted at: /api/v1/logistics-providers  (public/provider routes)
 *             /api/v1/admin/logistics-providers  (admin verification routes)
 *
 * Both router instances are exported and mounted separately in routes/index.js.
 */

const { Router } = require('express');
const ctrl = require('./logisticsProvider.controller');
const authenticate = require('../../middlewares/authenticate.middleware');
const authorize = require('../../middlewares/authorize.middleware');
const validate = require('../../middlewares/validate.middleware');
const { handleUpload, uploadDocument } = require('../../middlewares/upload.middleware');
const {
  createProviderSchema,
  updateProviderSchema,
  updateServiceZonesSchema,
  uploadDocumentSchema,
  rejectProviderSchema,
  listProvidersQuerySchema,
} = require('./logisticsProvider.validator');
const { ROLES } = require('../../constants/roles.constants');

// ─── Provider router (/api/v1/logistics-providers) ───────────────────────────
const router = Router();
router.use(authenticate);

// Public-facing list (verified providers only — filtered in service)
router.get(
  '/',
  validate(listProvidersQuerySchema, 'query'),
  ctrl.listProviders
);

// Provider self-management (LOGISTICS_PROVIDER role only)
router.post(
  '/',
  authorize(ROLES.LOGISTICS_PROVIDER, ROLES.AGENT),
  validate(createProviderSchema),
  ctrl.createProvider
);

router.get('/me', authorize(ROLES.LOGISTICS_PROVIDER, ROLES.AGENT), ctrl.getMyProvider);

router.patch(
  '/me',
  authorize(ROLES.LOGISTICS_PROVIDER),
  validate(updateProviderSchema),
  ctrl.updateProvider
);

router.patch(
  '/me/service-zones',
  authorize(ROLES.LOGISTICS_PROVIDER),
  validate(updateServiceZonesSchema),
  ctrl.updateServiceZones
);

router.post(
  '/me/documents',
  authorize(ROLES.LOGISTICS_PROVIDER),
  handleUpload(uploadDocument),
  validate(uploadDocumentSchema),
  ctrl.uploadDocument
);

router.delete(
  '/me/documents/:documentId',
  authorize(ROLES.LOGISTICS_PROVIDER),
  ctrl.deleteDocument
);

// Single provider by ID (any authenticated user)
router.get('/:id', ctrl.getProviderById);

// ─── Admin router (/api/v1/admin/logistics-providers) ────────────────────────
const adminRouter = Router();
adminRouter.use(authenticate);
adminRouter.use(authorize(ROLES.ADMIN, ROLES.SUPER_ADMIN));

adminRouter.get('/pending', ctrl.listPendingProviders);
adminRouter.get('/:id', ctrl.getProviderById);
adminRouter.patch('/:id/approve', ctrl.approveProvider);
adminRouter.patch('/:id/reject', validate(rejectProviderSchema), ctrl.rejectProvider);
adminRouter.patch('/:id/suspend', ctrl.suspendProvider);

module.exports = { router, adminRouter };
