'use strict';

const { Router }   = require('express');
const ctrl         = require('./trip.controller');
const authenticate = require('../../middlewares/authenticate.middleware');
const authorize    = require('../../middlewares/authorize.middleware');
const validate     = require('../../middlewares/validate.middleware');
const { createTripSchema, updateTripStatusSchema, listTripsQuerySchema } = require('./trip.validator');
const { ROLES }    = require('../../constants/roles.constants');

const PROVIDER_ROLES = [ROLES.LOGISTICS_PROVIDER, ROLES.AGENT, ROLES.ADMIN, ROLES.SUPER_ADMIN];

const router = Router();
router.use(authenticate);

router.post('/from-booking/:bookingId', authorize(...PROVIDER_ROLES), validate(createTripSchema), ctrl.createTrip);
router.get('/',     validate(listTripsQuerySchema, 'query'), ctrl.listTrips);
router.get('/:id',  ctrl.getTripById);
router.patch('/:id/status', validate(updateTripStatusSchema), ctrl.updateStatus);

module.exports = router;
