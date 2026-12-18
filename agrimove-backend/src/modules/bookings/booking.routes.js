'use strict';

const { Router }   = require('express');
const ctrl         = require('./booking.controller');
const authenticate = require('../../middlewares/authenticate.middleware');
const authorize    = require('../../middlewares/authorize.middleware');
const validate     = require('../../middlewares/validate.middleware');
const { createBookingSchema, reasonSchema, listBookingsQuerySchema } = require('./booking.validator');
const { ROLES }    = require('../../constants/roles.constants');

const FARMER_ROLES   = [ROLES.FARMER, ROLES.BUYER, ROLES.AGENT, ROLES.ADMIN, ROLES.SUPER_ADMIN];
const PROVIDER_ROLES = [ROLES.LOGISTICS_PROVIDER, ROLES.AGENT, ROLES.ADMIN, ROLES.SUPER_ADMIN];

const router = Router();
router.use(authenticate);
const operations = require('./agentOperations');
router.get('/operations', authorize(ROLES.AGENT), operations.read);
router.post('/:id/operations', authorize(ROLES.AGENT), operations.update);

router.post('/',    authorize(...FARMER_ROLES),   validate(createBookingSchema), ctrl.createBooking);
router.get('/',     validate(listBookingsQuerySchema, 'query'), ctrl.listBookings);
router.get('/:id',  ctrl.getBookingById);
router.post('/:id/confirm', authorize(...PROVIDER_ROLES), ctrl.confirmBooking);
router.post('/:id/reject',  authorize(...PROVIDER_ROLES), validate(reasonSchema), ctrl.rejectBooking);
router.post('/:id/cancel',  validate(reasonSchema), ctrl.cancelBooking);

module.exports = router;
