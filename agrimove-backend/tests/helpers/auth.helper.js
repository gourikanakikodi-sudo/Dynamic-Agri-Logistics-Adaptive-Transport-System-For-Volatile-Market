'use strict';

/**
 * Authentication Helper — Test Utilities (PostgreSQL)
 *
 * Provides fast, reusable functions for creating test users and
 * obtaining JWT tokens within integration / security tests.
 *
 * Design principles:
 *   - Bypass email OTP flow by directly activating the account in PostgreSQL
 *   - Use real bcrypt (lower salt rounds via .env.test BCRYPT_SALT_ROUNDS=4)
 *   - Never hardcode credentials — always use unique timestamps for emails
 *   - Return both token and user object so tests can access both
 */

const request  = require('supertest');
const UserRepo     = require('../../src/db/repositories/user.repository');
const ProviderRepo = require('../../src/db/repositories/provider.repository');

/**
 * Creates a test user, marks them verified in PG, and returns user + tokens.
 *
 * @param {object} app         - Express app instance
 * @param {object} [overrides] - Fields to override defaults
 * @returns {Promise<{ user, accessToken, refreshToken, credentials, cookie }>}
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

  // Directly activate the account in PostgreSQL (bypass email OTP for speed)
  const pgUser = await UserRepo.findByEmail(payload.email);
  if (pgUser) {
    await UserRepo.activateAccount(pgUser.id);
  }

  // Login to get tokens
  const loginRes = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: payload.email, password: payload.password });

  if (loginRes.status !== 200) {
    throw new Error(`createTestUser login failed: ${JSON.stringify(loginRes.body)}`);
  }

  const user = await UserRepo.findByEmail(payload.email);

  // Extract refresh token from Set-Cookie header (HttpOnly cookie)
  const cookies     = loginRes.headers['set-cookie'] || [];
  const refreshCookie = cookies.find((c) => c.startsWith('refreshToken=')) || '';
  const refreshToken  = refreshCookie.split(';')[0].replace('refreshToken=', '');

  return {
    user,
    accessToken:  loginRes.body.data.accessToken,
    refreshToken,
    credentials:  payload,
    cookie:       refreshCookie,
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
 * Optionally marks the provider as VERIFIED for tests that need it.
 *
 * @param {object} app
 * @param {object} [opts]
 * @param {boolean} [opts.verified=false] - Whether to mark the provider as VERIFIED
 * @returns {Promise<{ user, accessToken, provider, credentials }>}
 */
const createTestProvider = async (app, { verified = false } = {}) => {
  const { user, accessToken, credentials } = await createTestUser(app, {
    role:     'LOGISTICS_PROVIDER',
    fullName: 'Test Provider',
  });

  const ts = Date.now();
  const providerPayload = {
    providerType:  'FLEET_OPERATOR',
    companyName:   `Test Logistics ${ts}`,
    ownerName:     user.fullName || user.full_name,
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
    const providerId = provider.id || provider._id;
    if (providerId) {
      await ProviderRepo.updateById(providerId, {
        verificationStatus: 'VERIFIED',
        isActive: true,
      });
    }
    const updatedPg = providerId ? await ProviderRepo.findById(providerId) : null;
    return { user, accessToken, credentials, provider: updatedPg || provider };
  }

  return { user, accessToken, credentials, provider };
};

module.exports = { createTestUser, createTestProvider, authHeader };
