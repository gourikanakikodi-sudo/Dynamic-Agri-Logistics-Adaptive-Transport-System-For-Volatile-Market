'use strict';

const { z } = require('zod');
const { ALL_CROP_CATEGORIES, ALL_PERISHABILITY_LEVELS } = require('../../constants/cropCategories.constants');
const { ALL_VEHICLE_TYPES } = require('../../constants/vehicleTypes.constants');
const { zPaginationQuery } = require('../../utils/zodSchemas');

const cropBodySchema = z.object({
  name:                  z.string().trim().min(1).max(100),
  category:              z.enum(ALL_CROP_CATEGORIES),
  perishabilityLevel:    z.enum(ALL_PERISHABILITY_LEVELS),
  shelfLifeHours:        z.coerce.number().int().min(1).optional(),
  requiresRefrigeration: z.boolean().optional(),
  preferredVehicleTypes: z.array(z.enum(ALL_VEHICLE_TYPES)).optional(),
  description:           z.string().trim().max(500).optional(),
  isActive:              z.boolean().optional(),
}).strict();

const updateCropSchema = cropBodySchema.partial();

const listCropsQuerySchema = zPaginationQuery.extend({
  category:           z.enum(ALL_CROP_CATEGORIES).optional(),
  perishabilityLevel: z.enum(ALL_PERISHABILITY_LEVELS).optional(),
  isActive:           z.coerce.boolean().optional(),
  search:             z.string().trim().max(100).optional(),
});

module.exports = { cropBodySchema, updateCropSchema, listCropsQuerySchema };
