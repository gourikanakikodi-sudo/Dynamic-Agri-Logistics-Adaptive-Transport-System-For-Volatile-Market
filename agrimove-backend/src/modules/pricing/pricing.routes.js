'use strict';

/**
 * Pricing Routes — admin-only configuration of the adaptive pricing engine.
 *
 * Mounted at: /api/v1/admin/pricing
 *
 * RBAC: every route requires ADMIN or SUPER_ADMIN (authorize middleware below),
 * matching the admin router pattern used by /admin/logistics-providers.
 */

const { Router }     = require('express');
const ctrl           = require('./pricing.controller');
const authenticate   = require('../../middlewares/authenticate.middleware');
const authorize      = require('../../middlewares/authorize.middleware');
const validate       = require('../../middlewares/validate.middleware');
const {
  updatePricingRulesSchema,
  updateFuelIndexSchema,
  simulatePricingQuerySchema,
} = require('./pricing.validator');
const { ROLES } = require('../../constants/roles.constants');

const router = Router();
router.use(authenticate);
router.use(authorize(ROLES.ADMIN, ROLES.SUPER_ADMIN));

router.get('/rules', ctrl.getRules);

router.put(
  '/rules',
  validate(updatePricingRulesSchema),
  ctrl.updateRules
);

router.patch(
  '/fuel-index',
  validate(updateFuelIndexSchema),
  ctrl.updateFuelIndex
);

router.get(
  '/simulate',
  validate(simulatePricingQuerySchema, 'query'),
  ctrl.simulateMultiplier
);

module.exports = { router };
