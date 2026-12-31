'use strict';

const { z } = require('zod');

const createCropListingSchema = z.object({
  cropId: z.string().uuid(),
  cropType: z.string().trim().min(1).max(100),
  quantityKg: z.coerce.number().positive().max(10000000),
  unit: z.string().trim().min(1).max(20).optional(),
  askingPricePerKg: z.coerce.number().min(0).max(10000000),
  location: z.string().trim().min(1).max(300),
  pickupLat: z.coerce.number().min(-90).max(90).optional(),
  pickupLng: z.coerce.number().min(-180).max(180).optional(),
  description: z.string().trim().max(1000).optional(),
  harvestDate: z.string().refine((value) => !Number.isNaN(Date.parse(value)), 'Invalid harvest date'),
}).strict();

const updateCropListingSchema = createCropListingSchema.partial().extend({
  status: z.enum(['AVAILABLE', 'BOOKED', 'SOLD', 'INACTIVE']).optional(),
});

const listCropListingsQuerySchema = z.object({
  status: z.enum(['AVAILABLE', 'BOOKED', 'SOLD', 'INACTIVE']).optional(),
  search: z.string().trim().max(100).optional(),
}).strict();

module.exports = {
  createCropListingSchema,
  updateCropListingSchema,
  listCropListingsQuerySchema,
};
