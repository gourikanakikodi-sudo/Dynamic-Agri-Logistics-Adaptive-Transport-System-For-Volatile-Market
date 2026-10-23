'use strict';

const { Router }   = require('express');
const ctrl         = require('./evaluation.controller');
const authenticate = require('../../middlewares/authenticate.middleware');
const authorize    = require('../../middlewares/authorize.middleware');
const { ROLES }    = require('../../constants/roles.constants');

const router = Router();
router.use(authenticate);

// Historical report: Admin + Farmers can view
router.get('/report', authorize(ROLES.ADMIN, ROLES.SUPER_ADMIN, ROLES.FARMER, ROLES.BUYER, ROLES.AGENT), ctrl.getReport);

// Side-by-side comparison for a specific open request (any authenticated user who owns it or admin)
router.get('/compare/:requestId', ctrl.compareForRequest);

module.exports = router;
