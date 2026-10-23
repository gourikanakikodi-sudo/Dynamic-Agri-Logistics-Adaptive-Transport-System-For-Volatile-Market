'use strict';

/**
 * Quotation Routes
 *
 * Main router mounted at:        /api/v1/quotations
 * Provider sub-resource mounted at: /api/v1/providers/me/quotations
 * Request sub-resource mounted at:  /api/v1/transport-requests/:transportRequestId/quotations
 *
 * Both sub-resource routers are exported separately and registered in routes/index.js.
 */

const { Router }   = require('express');
const ctrl         = require('./quotation.controller');
const authenticate = require('../../middlewares/authenticate.middleware');
const authorize    = require('../../middlewares/authorize.middleware');
const validate     = require('../../middlewares/validate.middleware');
const {
  createQuotationSchema,
  updateQuotationSchema,
  updateQuotationStatusSchema,
  listQuotationsQuerySchema,
} = require('./quotation.validator');
const { ROLES } = require('../../constants/roles.constants');

// Roles that can interact with quotations as shippers (accept / reject)
const SHIPPER_ROLES   = [ROLES.FARMER, ROLES.BUYER, ROLES.AGENT, ROLES.ADMIN, ROLES.SUPER_ADMIN];
// Roles that can submit / manage quotations
const PROVIDER_ROLES  = [ROLES.LOGISTICS_PROVIDER, ROLES.ADMIN, ROLES.SUPER_ADMIN];
// Any authenticated user may read quotations (service enforces visibility)
// so no authorize() on read endpoints — authenticate() is sufficient.

// ─── Main router: /api/v1/quotations ─────────────────────────────────────────
const router = Router();
router.use(authenticate);

// POST /quotations — provider submits a new quotation
router.post(
  '/',
  authorize(...PROVIDER_ROLES),
  validate(createQuotationSchema),
  ctrl.createQuotation
);

// GET /quotations — paginated list (role-scoped in service)
router.get(
  '/',
  validate(listQuotationsQuerySchema, 'query'),
  ctrl.listQuotations
);

// GET /quotations/:id — single quotation
router.get('/:id', ctrl.getQuotationById);

// PATCH /quotations/:id — update mutable fields (provider, own, PENDING)
router.patch(
  '/:id',
  authorize(...PROVIDER_ROLES),
  validate(updateQuotationSchema),
  ctrl.updateQuotation
);

// PATCH /quotations/:id/status — status transitions
// Shipper accepts/rejects; provider withdraws; admin can do anything.
// The service enforces per-status ownership rules, so we allow all authenticated roles here.
router.patch(
  '/:id/status',
  authorize(...SHIPPER_ROLES, ROLES.LOGISTICS_PROVIDER),
  validate(updateQuotationStatusSchema),
  ctrl.updateQuotationStatus
);

// DELETE /quotations/:id — provider deletes own PENDING/WITHDRAWN; admin deletes any
router.delete(
  '/:id',
  authorize(...PROVIDER_ROLES),
  ctrl.deleteQuotation
);

// ─── Provider sub-resource: /api/v1/providers/me/quotations ──────────────────
const providerQuotationRouter = Router({ mergeParams: true });
providerQuotationRouter.use(authenticate);
providerQuotationRouter.get(
  '/',
  authorize(ROLES.LOGISTICS_PROVIDER),
  validate(listQuotationsQuerySchema, 'query'),
  ctrl.listProviderQuotations
);

// ─── Transport-request sub-resource: /api/v1/transport-requests/:transportRequestId/quotations
const requestQuotationRouter = Router({ mergeParams: true });
requestQuotationRouter.use(authenticate);
requestQuotationRouter.get(
  '/',
  authorize(...SHIPPER_ROLES, ROLES.LOGISTICS_PROVIDER),
  validate(listQuotationsQuerySchema, 'query'),
  ctrl.listByTransportRequest
);

module.exports = { router, providerQuotationRouter, requestQuotationRouter };
