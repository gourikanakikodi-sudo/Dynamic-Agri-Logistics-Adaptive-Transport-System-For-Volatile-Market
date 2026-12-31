'use strict';

const { z } = require('zod');
const { zPaginationQuery } = require('../../utils/zodSchemas');
const { ALL_VEHICLE_TYPES } = require('../../constants/vehicleTypes.constants');
const { ALL_REQUEST_STATUSES } = require('../../constants/requestStatus.constants');

// UUID v4 validator — crops and users are PostgreSQL UUIDs since Steps 5C/5D
const zUUID = z.string().regex(
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  'Invalid UUID format'
);

const zCoord = z.object({
  address:     z.string().trim().min(1).max(300),
  city:        z.string().trim().min(1).max(100).optional(),
  state:       z.string().trim().min(1).max(100).optional(),
  coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]).optional(),
});
const zResolvedCoord = zCoord.extend({
  coordinates: z.tuple([
    z.number().finite().min(-180).max(180),
    z.number().finite().min(-90).max(90),
  ]),
});
const resolveLocationSchema = z.object({
  address: z.string().trim().min(1).max(300),
}).strict();

const requestBodyShape = z.object({
  cropId:              zUUID,
  cropListingId:       zUUID.optional(),
  quantityTonnes:      z.coerce.number().finite().positive().max(1000000),
  unit:                z.enum(['TONNE', 'KG', 'QUINTAL']).default('TONNE'),
  pickupLocation:      zResolvedCoord,
  destination:         zResolvedCoord,
  requestedPickupTime: z.string().refine((v) => !isNaN(Date.parse(v)), 'Invalid date'),
  deliveryDeadline:    z.string().refine((v) => !isNaN(Date.parse(v)), 'Invalid date'),
  preferredVehicleType:z.enum(ALL_VEHICLE_TYPES).optional(),
  budgetMax:           z.coerce.number().min(0).optional(),
  specialRequirements: z.string().trim().max(500).optional(),
  notes:               z.string().trim().max(1000).optional(),
}).strict();

const unitDivisors = Object.freeze({ TONNE: 1, KG: 1000, QUINTAL: 10 });
const normalizeRequestQuantity = (data) => {
  if (data.quantityTonnes === undefined) {
    const fields = { ...data };
    delete fields.unit;
    return fields;
  }
  const unit = data.unit || 'TONNE';
  return {
    ...data,
    quantityTonnes: data.quantityTonnes / unitDivisors[unit],
    unit: 'TONNE',
  };
};
const validateCanonicalQuantity = (data, ctx) => {
  if (data.quantityTonnes === undefined) {return;}
  if (data.quantityTonnes < 0.1 || data.quantityTonnes > 1000) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['quantityTonnes'],
      message: 'Quantity must be between 0.1 and 1000 tonnes after unit conversion.',
    });
  }
};

// Normalize user-entered KG, quintal, and tonne values to database tonnes exactly once.
const createRequestSchema = requestBodyShape
  .transform(normalizeRequestQuantity)
  .superRefine((data, ctx) => {
    validateCanonicalQuantity(data, ctx);
    if (new Date(data.deliveryDeadline) <= new Date(data.requestedPickupTime)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['deliveryDeadline'],
        message: 'Delivery deadline must be after pickup time',
      });
    }
  });

// A quantity update is normalized using its unit; a unit-only update cannot reinterpret stored tonnes.
const updateRequestSchema = requestBodyShape.partial()
  .transform(normalizeRequestQuantity)
  .superRefine(validateCanonicalQuantity);

const listRequestsQuerySchema = zPaginationQuery.extend({
  status:    z.enum(ALL_REQUEST_STATUSES).optional(),
  requesterId: zUUID.optional(),
  cropId:    zUUID.optional(),
});

const cancelRequestSchema = z.object({
  reason: z.string().trim().max(300).optional(),
}).strict();

const rejectProviderRequestSchema = z.object({
  reason: z.string().trim().max(300).optional().default(''),
}).strict();

module.exports = {
  createRequestSchema,
  resolveLocationSchema,
  updateRequestSchema,
  listRequestsQuerySchema,
  cancelRequestSchema,
  rejectProviderRequestSchema,
};
