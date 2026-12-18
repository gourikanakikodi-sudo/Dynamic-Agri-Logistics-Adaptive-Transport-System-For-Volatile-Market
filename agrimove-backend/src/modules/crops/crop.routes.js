'use strict';

const { Router }    = require('express');
const ctrl          = require('./crop.controller');
const authenticate  = require('../../middlewares/authenticate.middleware');
const authorize     = require('../../middlewares/authorize.middleware');
const validate      = require('../../middlewares/validate.middleware');
const { cropBodySchema, updateCropSchema, listCropsQuerySchema } = require('./crop.validator');
const listingCtrl  = require('./cropListing.controller');
const {
  createCropListingSchema,
  updateCropListingSchema,
  listCropListingsQuerySchema,
} = require('./cropListing.validator');
const { ROLES }     = require('../../constants/roles.constants');

const router = Router();

// Public read — any authenticated user can browse crops
router.get('/',    authenticate, validate(listCropsQuerySchema, 'query'), ctrl.listCrops);
router.get('/listings', authenticate, validate(listCropListingsQuerySchema, 'query'), listingCtrl.list);
router.post('/listings', authenticate, authorize(ROLES.FARMER), validate(createCropListingSchema), listingCtrl.create);
router.patch('/listings/:id', authenticate, validate(updateCropListingSchema), listingCtrl.update);
router.delete('/listings/:id', authenticate, listingCtrl.remove);
router.get('/:id', authenticate, ctrl.getCropById);

// Admin-only writes
router.post('/',    authenticate, authorize(ROLES.ADMIN, ROLES.SUPER_ADMIN), validate(cropBodySchema), ctrl.createCrop);
router.patch('/:id', authenticate, authorize(ROLES.ADMIN, ROLES.SUPER_ADMIN), validate(updateCropSchema), ctrl.updateCrop);

module.exports = router;
