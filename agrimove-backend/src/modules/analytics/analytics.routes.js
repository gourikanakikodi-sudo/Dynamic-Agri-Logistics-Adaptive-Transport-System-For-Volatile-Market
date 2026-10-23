'use strict';

const { Router } = require('express');
const authenticate = require('../../middlewares/authenticate.middleware');
const authorize = require('../../middlewares/authorize.middleware');
const validate = require('../../middlewares/validate.middleware');
const ctrl = require('./analytics.controller');
const { analyticsQuerySchema } = require('./analytics.validator');
const { ROLES } = require('../../constants/roles.constants');

const router = Router();

router.use(authenticate);
router.use(authorize(ROLES.ADMIN, ROLES.SUPER_ADMIN));

router.get('/summary', validate(analyticsQuerySchema, 'query'), ctrl.getPlatformSummary);

module.exports = router;
