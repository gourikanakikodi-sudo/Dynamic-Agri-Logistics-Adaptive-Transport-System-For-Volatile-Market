'use strict';

/**
 * Test Fixtures — Reusable valid test data
 *
 * Used by tests to avoid repeating payload construction.
 * Functions return new objects on every call so tests cannot mutate shared state.
 */

const ts = () => Date.now() + Math.floor(Math.random() * 10000);

const validUserPayload = (overrides = {}) => ({
  fullName: 'Test User',
  email:    `testuser.${ts()}@agrimove.test`,
  phone:    `9${Math.floor(100000000 + Math.random() * 900000000)}`,
  password: 'TestPass1',
  role:     'FARMER',
  ...overrides,
});

const validVehiclePayload = (overrides = {}) => ({
  vehicleType:        'TRUCK',
  make:               'Tata',
  model:              'LPT 1916',
  year:               2021,
  registrationNumber: `MH${Date.now().toString().slice(-6)}${Math.floor(1000 + Math.random() * 9000)}`,
  capacity:           { weightTons: 16, volumeCubicFt: 1200 },
  ...overrides,
});

const validDriverPayload = (userId, overrides = {}) => ({
  userId,
  licenseNumber: `MH${Date.now().toString().slice(-9)}${Math.floor(1000 + Math.random() * 9000)}`,
  licenseType:   'HMV',
  licenseExpiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
  ...overrides,
});

const validProviderPayload = (email, phone, overrides = {}) => ({
  providerType:  'FLEET_OPERATOR',
  companyName:   `Test Logistics ${ts()}`,
  ownerName:     'Test Owner',
  contactEmail:  email,
  contactPhone:  phone,
  serviceZones:  ['Pune', 'Nashik'],
  ...overrides,
});

module.exports = {
  validUserPayload,
  validVehiclePayload,
  validDriverPayload,
  validProviderPayload,
};
