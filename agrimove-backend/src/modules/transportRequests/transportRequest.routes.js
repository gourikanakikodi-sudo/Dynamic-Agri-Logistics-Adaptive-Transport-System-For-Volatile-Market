
'use strict';

const { Router }   = require('express');
const ctrl         = require('./transportRequest.controller');
const authenticate = require('../../middlewares/authenticate.middleware');
const authorize    = require('../../middlewares/authorize.middleware');
const validate    = require('../../middlewares/validate.middleware');
const {
  createRequestSchema,
  updateRequestSchema,
  listRequestsQuerySchema,
  cancelRequestSchema
} = require('./transportRequest.validator');
const { ROLES } = require('../../constants/roles.constants');

const REQUESTER_ROLES = [
  ROLES.FARMER,
  ROLES.BUYER,
  ROLES.AGENT,
  ROLES.ADMIN,
  ROLES.SUPER_ADMIN
];

const router = Router();
router.use(authenticate);

// NEW: Calculate a transport fare quote
router.post(
  '/quote',
  authorize(...REQUESTER_ROLES),
  ctrl.getTransportQuote
);

router.post('/', authorize(...REQUESTER_ROLES), validate(createRequestSchema), ctrl.createRequest);
router.get('/', validate(listRequestsQuerySchema, 'query'), ctrl.listRequests);
router.get('/:id', ctrl.getRequestById);
router.patch('/:id', authorize(...REQUESTER_ROLES), validate(updateRequestSchema), ctrl.updateRequest);
router.post('/:id/submit', authorize(...REQUESTER_ROLES), ctrl.submitRequest);
router.post('/:id/cancel', authorize(...REQUESTER_ROLES), validate(cancelRequestSchema), ctrl.cancelRequest);

module.exports = router;
