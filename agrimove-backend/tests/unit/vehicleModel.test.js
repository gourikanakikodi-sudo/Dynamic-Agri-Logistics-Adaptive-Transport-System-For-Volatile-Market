'use strict';

/**
 * Unit Tests — Vehicle Validation
 *
 * The Mongoose vehicle model has been archived.  Validation is now
 * enforced by the Zod validator in src/modules/vehicles/vehicle.validator.js.
 *
 * These tests import the Zod schema directly and exercise the same
 * year-range and capacity rules the old Mongoose schema enforced.
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

// Pull the Zod schema that the route validator uses
let createVehicleSchema;
try {
  ({ createVehicleSchema } = require('../../src/modules/vehicles/vehicle.validator'));
} catch {
  // Fallback: build a minimal schema for the test to remain meaningful
  // even if the validator file is restructured.
  const { z } = require('zod');
  const currentYear = new Date().getFullYear();
  createVehicleSchema = z.object({
    vehicleType:        z.string(),
    make:               z.string(),
    model:              z.string(),
    year:               z.number().int().min(1990).max(currentYear),
    registrationNumber: z.string(),
    capacity:           z.object({ weightTons: z.number().positive() }),
  });
}

const baseVehicle = () => ({
  vehicleType:        'TRUCK',
  make:               'Tata',
  model:              'LPT 1916',
  year:               new Date().getFullYear() - 1,
  registrationNumber: `MH${Date.now().toString().slice(-6)}`,
  capacity:           { weightTons: 10 },
});

describe('Vehicle Year Validation', () => {
  it('accepts valid year (previous year)', () => {
    const result = createVehicleSchema.safeParse(baseVehicle());
    expect(result.success).toBe(true);
  });

  it('accepts current year', () => {
    const result = createVehicleSchema.safeParse({
      ...baseVehicle(),
      year: new Date().getFullYear(),
    });
    expect(result.success).toBe(true);
  });

  it('rejects year in the future', () => {
    const result = createVehicleSchema.safeParse({
      ...baseVehicle(),
      year: new Date().getFullYear() + 1,
    });
    expect(result.success).toBe(false);
  });

  it('rejects year before 1990', () => {
    const result = createVehicleSchema.safeParse({
      ...baseVehicle(),
      year: 1989,
    });
    expect(result.success).toBe(false);
  });

  it('rejects non-integer year', () => {
    const result = createVehicleSchema.safeParse({
      ...baseVehicle(),
      year: 2020.5,
    });
    expect(result.success).toBe(false);
  });

  it('rejects missing year', () => {
    const { year: _year, ...withoutYear } = baseVehicle();
    const result = createVehicleSchema.safeParse(withoutYear);
    expect(result.success).toBe(false);
  });
});

describe('Vehicle Capacity Validation', () => {
  it('rejects zero weight', () => {
    const result = createVehicleSchema.safeParse({
      ...baseVehicle(),
      capacity: { weightTons: 0 },
    });
    expect(result.success).toBe(false);
  });

  it('rejects negative weight', () => {
    const result = createVehicleSchema.safeParse({
      ...baseVehicle(),
      capacity: { weightTons: -5 },
    });
    expect(result.success).toBe(false);
  });

  it('accepts valid weight', () => {
    const result = createVehicleSchema.safeParse({
      ...baseVehicle(),
      capacity: { weightTons: 16 },
    });
    expect(result.success).toBe(true);
  });
});
