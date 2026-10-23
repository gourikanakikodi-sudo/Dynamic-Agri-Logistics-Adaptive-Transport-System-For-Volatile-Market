'use strict';

const { Router }   = require('express');
const ctrl         = require('./invoice.controller');
const authenticate = require('../../middlewares/authenticate.middleware');
const authorize    = require('../../middlewares/authorize.middleware');
const validate     = require('../../middlewares/validate.middleware');
const {
  createInvoiceSchema,
  updateInvoiceSchema,
  updateInvoiceStatusSchema,
  uploadPodSchema,
  listInvoicesQuerySchema,
} = require('./invoice.validator');
const { ROLES } = require('../../constants/roles.constants');

const PROVIDER_ROLES = [ROLES.LOGISTICS_PROVIDER, ROLES.ADMIN, ROLES.SUPER_ADMIN];
const ALL_PARTIES    = [ROLES.LOGISTICS_PROVIDER, ROLES.FARMER, ROLES.BUYER, ROLES.AGENT, ROLES.ADMIN, ROLES.SUPER_ADMIN];

const router = Router();
router.use(authenticate);

// POST /invoices — provider creates invoice for a delivered trip
router.post('/', authorize(...PROVIDER_ROLES), validate(createInvoiceSchema), ctrl.createInvoice);

// GET /invoices
router.get('/', validate(listInvoicesQuerySchema, 'query'), ctrl.listInvoices);

// GET /invoices/:id
router.get('/:id', ctrl.getInvoiceById);

// PATCH /invoices/:id — provider edits DRAFT invoice
router.patch('/:id', authorize(...PROVIDER_ROLES), validate(updateInvoiceSchema), ctrl.updateInvoice);

// PATCH /invoices/:id/status — transition status
router.patch('/:id/status', authorize(...ALL_PARTIES), validate(updateInvoiceStatusSchema), ctrl.updateInvoiceStatus);

// POST /invoices/:id/pod — upload proof of delivery
router.post('/:id/pod', authorize(...PROVIDER_ROLES), validate(uploadPodSchema), ctrl.uploadPod);

module.exports = router;
