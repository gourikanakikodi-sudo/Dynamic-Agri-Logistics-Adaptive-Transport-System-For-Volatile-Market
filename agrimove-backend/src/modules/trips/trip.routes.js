'use strict';

const { Router }   = require('express');
const ctrl         = require('./trip.controller');
const authenticate = require('../../middlewares/authenticate.middleware');
const authorize    = require('../../middlewares/authorize.middleware');
const validate     = require('../../middlewares/validate.middleware');
const { createTripSchema, updateTripStatusSchema, listTripsQuerySchema, confirmDeliverySchema, reportDisruptionSchema } = require('./trip.validator');
const { ROLES }    = require('../../constants/roles.constants');

const PROVIDER_ROLES = [ROLES.LOGISTICS_PROVIDER, ROLES.ADMIN, ROLES.SUPER_ADMIN];
const FARMER_ROLES   = [ROLES.FARMER, ROLES.BUYER, ROLES.AGENT, ROLES.ADMIN, ROLES.SUPER_ADMIN];
// Any trip stakeholder may report a disruption or preview reassignment options;
// the disruption service re-verifies farmer/provider/driver ownership itself.
const DISRUPTION_ROLES = [
  ...PROVIDER_ROLES, ROLES.DRIVER, ROLES.FARMER, ROLES.BUYER, ROLES.AGENT,
];

const router = Router();
router.use(authenticate);

router.post('/from-booking/:bookingId', authorize(...PROVIDER_ROLES), validate(createTripSchema), ctrl.createTrip);
router.get('/',     validate(listTripsQuerySchema, 'query'), ctrl.listTrips);
router.get('/:id',  ctrl.getTripById);
router.patch('/:id/status', validate(updateTripStatusSchema), ctrl.updateStatus);
router.post('/:id/confirm-delivery', authorize(...FARMER_ROLES), validate(confirmDeliverySchema), ctrl.confirmDelivery);
router.post('/:id/report-disruption', authorize(...DISRUPTION_ROLES), validate(reportDisruptionSchema), ctrl.reportDisruption);
router.get('/:id/reassignment-options', authorize(...DISRUPTION_ROLES), ctrl.listReassignmentOptions);

module.exports = router;
