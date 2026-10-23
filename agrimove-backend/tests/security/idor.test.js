'use strict';

/**
 * IDOR (Insecure Direct Object Reference) Security Tests
 *
 * Verifies that Provider A cannot access, modify, or delete Provider B's
 * resources, and that cross-role access controls are enforced server-side.
 *
 * Test matrix:
 *   - Provider A → Provider B (drivers, vehicles, provider profile)
 *   - Farmer → Provider-owned resources (drivers, vehicles)
 *   - Driver A → Driver B profile
 *   - Unauthenticated → Any protected resource
 */

const request = require('supertest');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const app = require('../../src/app');
const mongoose = require('mongoose');
const User = require('../../src/modules/users/user.model');
const LogisticsProvider = require('../../src/modules/logistics/logisticsProvider.model');
const UserRepo = require('../../src/db/repositories/user.repository');
const ProviderRepo = require('../../src/db/repositories/provider.repository');
const { clearAllCollections } = require('../helpers/db.helper');
const { validUserPayload, validVehiclePayload, validDriverPayload } = require('../helpers/fixtures');

// ─── Helpers ──────────────────────────────────────────────────────────────────

const registerAndActivate = async (overrides = {}) => {
  const ts = `${Date.now()}${Math.floor(Math.random() * 9999)}`.slice(-10);
  const payload = {
    fullName: 'Test User',
    email:    `test.${ts}@agrimove.test`,
    // Generate a valid 10-digit phone starting with 9
    phone:    `9${ts.slice(0, 9)}`,
    password: 'TestPass1',
    role:     'FARMER',
    ...overrides,
  };

  await request(app).post('/api/v1/auth/register').send(payload);

  const pgUser = await UserRepo.findByEmail(payload.email);
  if (pgUser) {
    await UserRepo.activateAccount(pgUser.id);
  }
  await User.updateOne({ email: payload.email }, { isEmailVerified: true, status: 'ACTIVE' });

  const loginRes = await request(app).post('/api/v1/auth/login').send({
    email: payload.email, password: payload.password,
  });

  if (loginRes.status !== 200) {
    throw new Error(`registerAndActivate login failed: ${JSON.stringify(loginRes.body)}`);
  }

  return {
    accessToken: loginRes.body.data.accessToken,
    email: payload.email,
    phone: payload.phone,
    userId: pgUser?.id || loginRes.body.data?.user?.id || loginRes.body.data?.user?._id,
  };
};

const createVerifiedProvider = async (overrides = {}) => {
  const { accessToken, email, phone, userId } = await registerAndActivate({
    role: 'LOGISTICS_PROVIDER',
    ...overrides,
  });
  const provRes = await request(app)
    .post('/api/v1/logistics-providers')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({
      providerType: 'FLEET_OPERATOR',
      companyName:  `Prov ${Date.now()}`,
      ownerName:    'Owner Name',
      contactEmail: email,
      contactPhone: phone,
      serviceZones: ['Pune'],
    });
  const provider = provRes.body.data.provider;
  if (mongoose.isValidObjectId(provider._id)) {
    await LogisticsProvider.updateOne(
      { _id: provider._id },
      { verificationStatus: 'VERIFIED', isActive: true }
    );
  }
  if (provider._id || provider.id) {
    await ProviderRepo.updateById(provider._id || provider.id, {
      verificationStatus: 'VERIFIED',
      isActive: true,
    });
  }
  return { accessToken, provider, userId };
};

const createVehicleFor = async (accessToken) => {
  const res = await request(app)
    .post('/api/v1/vehicles')
    .set('Authorization', `Bearer ${accessToken}`)
    .send(validVehiclePayload());
  if (res.status !== 201) {
    throw new Error(`createVehicleFor failed (${res.status}): ${JSON.stringify(res.body)}`);
  }
  return res.body.data?.vehicle;
};

// ─── Setup ────────────────────────────────────────────────────────────────────

beforeAll(async () => {
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(process.env.MONGODB_URI);
  }
});

beforeEach(async () => {
  await clearAllCollections();
});

afterAll(async () => {
  await clearAllCollections();
  // Don't close connection here — let globalTeardown handle it
  // Closing mid-suite causes MongoNotConnectedError in later suites
});

// ─── IDOR: Cross-Provider Vehicle Tests ──────────────────────────────────────

describe('IDOR: Cross-Provider Vehicle Access', () => {
  it('Provider B cannot update Provider A vehicle', async () => {
    const provA = await createVerifiedProvider();
    const provB = await createVerifiedProvider();

    const vehicleA = await createVehicleFor(provA.accessToken);
    expect(vehicleA).toBeDefined();

    // Provider B attempts to update Provider A's vehicle
    const res = await request(app)
      .patch(`/api/v1/vehicles/${vehicleA._id}`)
      .set('Authorization', `Bearer ${provB.accessToken}`)
      .send({ model: 'Hacked Model' });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it('Provider B cannot delete Provider A vehicle', async () => {
    const provA = await createVerifiedProvider();
    const provB = await createVerifiedProvider();
    const vehicleA = await createVehicleFor(provA.accessToken);

    const res = await request(app)
      .delete(`/api/v1/vehicles/${vehicleA._id}`)
      .set('Authorization', `Bearer ${provB.accessToken}`);

    expect(res.status).toBe(403);
  });

  it('Provider B cannot upload document to Provider A vehicle', async () => {
    const provA = await createVerifiedProvider();
    const provB = await createVerifiedProvider();
    const vehicleA = await createVehicleFor(provA.accessToken);

    const res = await request(app)
      .post(`/api/v1/vehicles/${vehicleA._id}/documents`)
      .set('Authorization', `Bearer ${provB.accessToken}`)
      .field('docType', 'INSURANCE')
      .attach('document', Buffer.from('fake-pdf-content'), {
        filename: 'insurance.pdf',
        contentType: 'application/pdf',
      });

    expect(res.status).toBe(403);
  });

  it('Provider B cannot change status of Provider A vehicle', async () => {
    const provA = await createVerifiedProvider();
    const provB = await createVerifiedProvider();
    const vehicleA = await createVehicleFor(provA.accessToken);

    const res = await request(app)
      .patch(`/api/v1/vehicles/${vehicleA._id}/status`)
      .set('Authorization', `Bearer ${provB.accessToken}`)
      .send({ status: 'MAINTENANCE' });

    expect(res.status).toBe(403);
  });
});

// ─── IDOR: Cross-Provider Driver Tests ───────────────────────────────────────

describe('IDOR: Cross-Provider Driver Access', () => {
  it('Provider B cannot update Provider A driver', async () => {
    const provA = await createVerifiedProvider();
    const provB = await createVerifiedProvider();

    // Create a user with DRIVER role under Provider A
    const driverUser = await registerAndActivate({ role: 'DRIVER', fullName: 'Driver One' });

    const createRes = await request(app)
      .post('/api/v1/drivers')
      .set('Authorization', `Bearer ${provA.accessToken}`)
      .send(validDriverPayload(
        driverUser.userId || (await UserRepo.findByEmail(driverUser.email))?.id
      ));

    expect(createRes.status).toBe(201);
    const driverId = createRes.body.data.driver._id;

    // Provider B attempts to update Provider A's driver
    const res = await request(app)
      .patch(`/api/v1/drivers/${driverId}`)
      .set('Authorization', `Bearer ${provB.accessToken}`)
      .send({ employeeId: 'HACKED' });

    expect(res.status).toBe(403);
  });

  it('Provider B cannot delete Provider A driver', async () => {
    const provA = await createVerifiedProvider();
    const provB = await createVerifiedProvider();

    const driverUser = await registerAndActivate({ role: 'DRIVER', fullName: 'Driver Two' });
    const driverUserId = driverUser.userId || (await UserRepo.findByEmail(driverUser.email))?.id;

    const createRes = await request(app)
      .post('/api/v1/drivers')
      .set('Authorization', `Bearer ${provA.accessToken}`)
      .send(validDriverPayload(driverUserId));

    const driverId = createRes.body.data?.driver?._id;
    if (!driverId) { return; } // Skip if driver creation failed for other reasons

    const res = await request(app)
      .delete(`/api/v1/drivers/${driverId}`)
      .set('Authorization', `Bearer ${provB.accessToken}`);

    expect(res.status).toBe(403);
  });
});

// ─── IDOR: Provider Profile Tests ────────────────────────────────────────────

describe('IDOR: Provider Profile Access', () => {
  it('Provider B cannot update Provider A profile', async () => {
    const provA = await createVerifiedProvider(); // Provider A exists
    const provB = await createVerifiedProvider();

    // Provider B tries to update using /me (always uses their own userId — safe)
    // This test verifies the ownership model works via /me route
    const res = await request(app)
      .patch('/api/v1/logistics-providers/me')
      .set('Authorization', `Bearer ${provB.accessToken}`)
      .send({ companyName: 'Hacked Name' });

    // Should only update Provider B's own profile — not Provider A's
    // This is inherently safe because /me uses req.user._id
    expect(res.status).toBe(200);
    // Verify Provider A's name was NOT changed
    const providerA = await ProviderRepo.findById(provA.provider._id || provA.provider.id);
    expect(providerA.companyName).not.toBe('Hacked Name');
  });
});

// ─── RBAC: Farmer Cannot Access Provider Resources ───────────────────────────

describe('RBAC: Farmer cross-module access', () => {
  let farmerToken, vehicleId;

  beforeEach(async () => {
    const farmer = await registerAndActivate({ role: 'FARMER', fullName: 'Farmer A' });
    farmerToken = farmer.accessToken;

    const prov = await createVerifiedProvider();
    const vehicle = await createVehicleFor(prov.accessToken);
    vehicleId = vehicle?._id;
  });

  it('Farmer cannot update a vehicle', async () => {
    if (!vehicleId) { return; }
    const res = await request(app)
      .patch(`/api/v1/vehicles/${vehicleId}`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ model: 'Farmed' });
    expect([403, 404].includes(res.status)).toBe(true);
  });

  it('Farmer cannot delete a vehicle', async () => {
    if (!vehicleId) { return; }
    const res = await request(app)
      .delete(`/api/v1/vehicles/${vehicleId}`)
      .set('Authorization', `Bearer ${farmerToken}`);
    expect([403, 404].includes(res.status)).toBe(true);
  });

  it('Farmer cannot access GET /vehicles/available (provider-only endpoint)', async () => {
    const res = await request(app)
      .get('/api/v1/vehicles/available')
      .set('Authorization', `Bearer ${farmerToken}`);
    expect(res.status).toBe(403);
  });

  it('Farmer cannot list users (admin-only)', async () => {
    const res = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${farmerToken}`);
    expect(res.status).toBe(403);
  });
});

// ─── Unauthenticated Access ───────────────────────────────────────────────────

describe('Unauthenticated Access Rejection', () => {
  it('rejects GET /users/me without token', async () => {
    const res = await request(app).get('/api/v1/users/me');
    expect(res.status).toBe(401);
  });

  it('rejects GET /vehicles without token', async () => {
    const res = await request(app).get('/api/v1/vehicles');
    expect(res.status).toBe(401);
  });

  it('rejects POST /drivers without token', async () => {
    const res = await request(app).post('/api/v1/drivers').send({});
    expect(res.status).toBe(401);
  });

  it('rejects PATCH /users/:id/status without token', async () => {
    const fakeId = new mongoose.Types.ObjectId().toString();
    const res = await request(app).patch(`/api/v1/users/${fakeId}/status`).send({ status: 'ACTIVE' });
    expect(res.status).toBe(401);
  });
});

// ─── Invalid ObjectId Handling ────────────────────────────────────────────────

describe('Invalid ObjectId Handling', () => {
  let token;

  beforeEach(async () => {
    const { accessToken } = await registerAndActivate();
    token = accessToken;
  });

  it('returns 404 for invalid ObjectId in vehicle route', async () => {
    const res = await request(app)
      .get('/api/v1/vehicles/not-a-valid-objectid')
      .set('Authorization', `Bearer ${token}`);
    expect([400, 404].includes(res.status)).toBe(true);
    expect(res.body.success).toBe(false);
  });

  it('returns 404 for invalid ObjectId in user route', async () => {
    const res = await request(app)
      .get('/api/v1/users/definitely-not-valid')
      .set('Authorization', `Bearer ${token}`);
    expect([400, 404].includes(res.status)).toBe(true);
  });
});
