'use strict';

const { Router }   = require('express');
const ctrl         = require('./matching.controller');
const authenticate = require('../../middlewares/authenticate.middleware');

const router = Router();
router.use(authenticate);

// Run matching for a specific transport request
router.get('/requests/:requestId', ctrl.getRecommendations);

module.exports = router;
