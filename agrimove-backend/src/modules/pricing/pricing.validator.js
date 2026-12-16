'use strict';

/**
 * Pricing Validators — Zod schemas for the admin pricing configuration API.
 */

const { z } = require('zod');

// Multiplier bounds shared by every factor: sane, auditable, bounded.
const zFactor = (elasticityMax) =>
  z.object({
    elasticity:   z.coerce.number().min(0).max(elasticityMax),
    minMultiplier: z.coerce.number().min(0.5).max(1),
    maxMultiplier: z.coerce.number().min(1).max(2),
    index:         z.coerce.number().min(0.1).max(10).optional(),
  }).partial({ index: true });

const updatePricingRulesSchema = z
  .object({
    demandSupply: zFactor(2).optional(),
    fuel: zFactor(2).optional(),
    seasonal: z
      .object({
        months: z
          .array(z.coerce.number().min(0.5).max(1.5))
          .length(12, 'months must contain exactly 12 factors (Jan..Dec)'),
      })
      .optional(),
    perishabilityUrgency: z
      .object({
        surchargeByLevel: z
          .object({
            LOW:      z.coerce.number().min(1).max(1.5).optional(),
            MEDIUM:   z.coerce.number().min(1).max(1.5).optional(),
            HIGH:     z.coerce.number().min(1).max(1.5).optional(),
            CRITICAL: z.coerce.number().min(1).max(1.5).optional(),
          })
          .optional(),
        urgentHoursThreshold: z.coerce.number().min(1).max(168).optional(),
        urgentBump:           z.coerce.number().min(0).max(0.5).optional(),
        maxMultiplier:       z.coerce.number().min(1).max(1.5).optional(),
      })
      .optional(),
    totals: z
      .object({
        minMultiplier: z.coerce.number().min(0.5).max(1),
        maxMultiplier: z.coerce.number().min(1).max(3),
      })
      .optional(),
  })
  .strict();

const updateFuelIndexSchema = z
  .object({
    fuelPriceIndex: z.coerce
      .number({ required_error: 'fuelPriceIndex is required' })
      .min(0.1, 'fuelPriceIndex must be at least 0.1')
      .max(10, 'fuelPriceIndex must not exceed 10'),
  })
  .strict();

const simulatePricingQuerySchema = z
  .object({
    region:     z.string().trim().max(100).optional(),
    perishabilityLevel: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
    quantityTonnes: z.coerce.number().min(0.1).max(100).optional(),
  })
  .strict();

module.exports = {
  updatePricingRulesSchema,
  updateFuelIndexSchema,
  simulatePricingQuerySchema,
};
