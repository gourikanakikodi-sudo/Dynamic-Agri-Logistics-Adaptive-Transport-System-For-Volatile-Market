'use strict';

/**
 * Authentication Helper — Test Utilities
 *
 * Provides fast, reusable functions for creating test users and
 * obtaining JWT tokens within integration/security tests.
 *
 * Design principles:
 *   - Bypass email OTP flow for speed (set isEmailVerified directly)
 *   - Use real bcrypt (lower salt rounds from .env.test BCRYPT_SALT_ROUNDS=4)
 *   - Never hardcode credentials — always use unique timestamps for emails
 *   - Return both token and user object so tests can access both
 */

const request = require('supertest');
const mongoose = require('mongoose');
const User = require('../../src/modules/users/user.model');
const UserRepo = require('../../src/db/repositories/user.repository');
const ProviderRepo = require('../../src/db/repositories/provider.repository');

/**
 * Creates a test user, marks them verified, and returns user + tokens.
 *
 * @param {object} app         - Express app instance
 * @param {object} [overrides] - Fields to override defaults
 * @returns {Promise<{ user, accessToken, refreshToken }>}
 */
const createTestUser = async (app, overrides = {}) => {
  const ts = Date.now() + Math.random();
  const defaults = {
    fullName: 'Test User',
    email:    `test.${ts}@agrimove.test`,
    phone:    `9${Math.floor(100000000 + Math.random() * 900000000)}`,
    password: 'TestPass1',
    role:     'FARMER',
  };

  const payload = { ...defaults, ...overrides };

  // Register via API (uses real validation + hashing)
  const registerRes = await request(app)
    .post('/api/v1/auth/register')
    .send(payload);

  if (registerRes.status !== 201) {
    throw new Error(`createTestUser failed: ${JSON.stringify(registerRes.body)}`);
  }

  // Directly activate the account (bypass email OTP for test speed) in both PG and Mongo
  const pgUser = await UserRepo.findByEmail(payload.email);
  if (pgUser) {
    await UserRepo.activateAccount(pgUser.id);
  }
  await User.updateOne(
    { email: payload.email },
    { $set: { isEmailVerified: true, status: 'ACTIVE' } }
  );

  // Login to get tokens
  const loginRes = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: payload.email, password: payload.password });

  if (loginRes.status !== 200) {
    throw new Error(`createTestUser login failed: ${JSON.stringify(loginRes.body)}`);
  }

  let user = await User.findOne({ email: payload.email })
    .select('-password -refreshTokens -emailVerificationOTP -passwordResetOTP')
    .lean();
  if (!user && pgUser) {
    user = await UserRepo.findByEmail(payload.email);
  }

  // Extract refresh token from Set-Cookie header (HttpOnly cookie)
  const cookies = loginRes.headers['set-cookie'] || [];
  const refreshCookie = cookies.find((c) => c.startsWith('refreshToken=')) || '';
  const refreshToken = refreshCookie.split(';')[0].replace('refreshToken=', '');

  return {
    user,
    accessToken:  loginRes.body.data.accessToken,
    refreshToken,
    credentials:  payload,
    cookie:       refreshCookie, // Full cookie string for supertest.set('Cookie', ...)
  };
};

/**
 * Returns the Authorization header value for a given token.
 * @param {string} token
 * @returns {string}
 */
const authHeader = (token) => `Bearer ${token}`;

/**
 * Creates a test provider user + logistics provider profile.
 * Marks the provider as VERIFIED for tests that need it.
 *
 * @param {object} app
 * @param {boolean} [verified=false] - Whether to mark the provider as VERIFIED
 * @returns {Promise<{ user, accessToken, provider }>}
 */
const createTestProvider = async (app, { verified = false } = {}) => {
  const { user, accessToken, credentials } = await createTestUser(app, {
    role: 'LOGISTICS_PROVIDER',
    fullName: 'Test Provider',
  });

  const ts = Date.now();
  const providerPayload = {
    providerType:  'FLEET_OPERATOR',
    companyName:   `Test Logistics ${ts}`,
    ownerName:     user.fullName,
    contactEmail:  credentials.email,
    contactPhone:  credentials.phone,
    serviceZones:  ['Pune'],
  };

  const createRes = await request(app)
    .post('/api/v1/logistics-providers')
    .set('Authorization', authHeader(accessToken))
    .send(providerPayload);

  if (createRes.status !== 201) {
    throw new Error(`createTestProvider failed: ${JSON.stringify(createRes.body)}`);
  }

  const provider = createRes.body.data.provider;

  if (verified) {
    if (mongoose.isValidObjectId(provider._id)) {
      const LogisticsProvider = require('../../src/modules/logistics/logisticsProvider.model');
      await LogisticsProvider.updateOne(
        { _id: provider._id },
        { $set: { verificationStatus: 'VERIFIED', isActive: true } }
      );
    }
    if (provider._id || provider.id) {
      await ProviderRepo.updateById(provider._id || provider.id, {
        verificationStatus: 'VERIFIED',
        isActive: true,
      });
    }
    const updatedPg = await ProviderRepo.findById(provider._id || provider.id);
    return { user, accessToken, credentials, provider: updatedPg || provider };
  }

  return { user, accessToken, credentials, provider };
};

module.exports = { createTestUser, createTestProvider, authHeader };
