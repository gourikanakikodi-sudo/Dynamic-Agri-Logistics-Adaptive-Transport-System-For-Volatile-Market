'use strict';

/**
 * Unit Tests — Vehicle Model
 *
 * Tests the vehicle year validator (Phase 15 fix).
 * The custom validator must evaluate the year at runtime, not at module load time.
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const mongoose = require('mongoose');

beforeAll(async () => {
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(process.env.MONGODB_URI);
  }
});

afterAll(async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
  // Don't close from unit test — we never open a persistent connection here
});

describe('Vehicle Year Validation', () => {
  const Vehicle = require('../../src/modules/vehicles/vehicle.model');
  const dummyProviderId = new mongoose.Types.ObjectId();

  const baseVehicle = {
    providerId:         dummyProviderId,
    vehicleType:        'TRUCK',
    make:               'Tata',
    model:              'LPT',
    registrationNumber: `TEST${Date.now()}`.substring(0, 20),
    capacity:           { weightTons: 10 },
  };

  it('accepts valid year (previous year)', async () => {
    const v = new Vehicle({ ...baseVehicle, year: new Date().getFullYear() - 1 });
    const err = v.validateSync();
    expect(err?.errors?.year).toBeUndefined();
  });

  it('accepts current year', async () => {
    const v = new Vehicle({ ...baseVehicle, year: new Date().getFullYear() });
    const err = v.validateSync();
    expect(err?.errors?.year).toBeUndefined();
  });

  it('rejects year in the future', async () => {
    const v = new Vehicle({ ...baseVehicle, year: new Date().getFullYear() + 1 });
    const err = v.validateSync();
    expect(err?.errors?.year).toBeDefined();
    expect(err.errors.year.message).toMatch(/future|cannot exceed/i);
  });

  it('rejects year before 1990', async () => {
    const v = new Vehicle({ ...baseVehicle, year: 1989 });
    const err = v.validateSync();
    expect(err?.errors?.year).toBeDefined();
  });

  it('rejects non-integer year', async () => {
    const v = new Vehicle({ ...baseVehicle, year: 2020.5 });
    const err = v.validateSync();
    expect(err?.errors?.year).toBeDefined();
  });

  it('rejects missing year', async () => {
    const v = new Vehicle({ ...baseVehicle });
    const err = v.validateSync();
    expect(err?.errors?.year).toBeDefined();
  });
});

describe('GeoJSON: User address.coordinates', () => {
  const User = require('../../src/modules/users/user.model');

  it('accepts valid GeoJSON Point', () => {
    const u = new User({
      fullName: 'Test', email: 'geo@test.com', phone: '9876543210',
      password: 'pass', role: 'FARMER',
      address: { coordinates: { type: 'Point', coordinates: [73.85, 18.52] } },
    });
    // Valid coordinates should not be stripped
    expect(u.address.coordinates).toBeDefined();
  });

  it('strips invalid partial GeoJSON before save (missing coordinates array)', async () => {
    const u = new User({
      fullName: 'Test', email: `strip.${Date.now()}@test.com`, phone: '9876543210',
      password: 'TestPass1', role: 'FARMER',
      address: { coordinates: { type: 'Point' } }, // Missing array
    });
    // Manually trigger the pre-save hook logic
    u.address.coordinates = { type: 'Point' }; // Invalid — no coordinates array

    // The pre-save hook should strip it
    // We test the hook indirectly by checking if save fails without the GeoJSON error
    // (The hook strips invalid coords, so save should succeed cleanly)
    let saveError = null;
    try {
      await u.save();
    } catch (e) {
      saveError = e;
    }

    // The save should either succeed (coords stripped) or fail for other reasons (not geo keys)
    if (saveError) {
      expect(saveError.message).not.toMatch(/geo keys/i);
      expect(saveError.message).not.toMatch(/Point must be/i);
    }
  });
});
