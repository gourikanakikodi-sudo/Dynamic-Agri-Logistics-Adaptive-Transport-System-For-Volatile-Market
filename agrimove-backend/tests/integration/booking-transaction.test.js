'use strict';

/**
 * Integration Tests — Atomic Booking Transaction (Phase 3)
 *
 * Tests the BEGIN/COMMIT transaction introduced in booking.service.js:
 *
 *   1. Concurrent booking attempts for the same vehicle — exactly one succeeds,
 *      the other gets a 409 CONFLICT and the vehicle stays ASSIGNED (not leaked).
 *
 *   2. Failure mid-transaction (duplicate request) leaves the vehicle AVAILABLE.
 *
 *   3. Booking for a non-AVAILABLE vehicle is rejected immediately (409).
 *
 *   4. Vehicle status after a failed booking attempt is AVAILABLE (no leak).
 *
 * Setup strategy:
 *   - Uses real HTTP via Supertest (same as auth.test.js)
 *   - Creates a verified provider + vehicle + farmer + open transport request
 *     directly via API calls so the full service layer is exercised
 *   - Reads vehicle and booking state directly from PG to verify DB invariants
 */

const request  = require('supertest');
const path     = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const app          = require('../../src/app');
const { pgPool }   = require('../../src/config/postgres');
const UserRepo     = require('../../src/db/repositories/user.repository');
const ProviderRepo = require('../../src/db/repositories/provider.repository');
const { validUserPayload, validVehiclePayload } = require('../helpers/fixtures');
const { ensureCrop } = require('../helpers/crop.helper');

// ─── Helpers ──────────────────────────────────────────────────────────────────

const registerAndActivate = async (overrides = {}) => {
  const payload = validUserPayload(overrides);
  await request(app).post('/api/v1/auth/register').send(payload);
  const user = await UserRepo.findByEmail(payload.email);
  if (user) { await UserRepo.activateAccount(user.id); }
  const loginRes = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: payload.email, password: payload.password });
  return { accessToken: loginRes.body.data.accessToken, userId: user?.id, email: payload.email };
};

const createVerifiedProvider = async () => {
  const { accessToken, userId, email } = await registerAndActivate({ role: 'LOGISTICS_PROVIDER' });
  const phone = (await UserRepo.findByEmail(email))?.phone;
  const ts    = Date.now();
  const res   = await request(app)
    .post('/api/v1/logistics-providers')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({
      providerType: 'FLEET_OPERATOR',
      companyName:  `TxProvider ${ts}`,
      ownerName:    'Tx Owner',
      contactEmail: email,
      contactPhone: phone,
      serviceZones: ['Pune'],
    });
  const provider = res.body.data.provider;
  const pid = provider.id || provider._id;
  await ProviderRepo.updateById(pid, { verificationStatus: 'VERIFIED', isActive: true });
  return { accessToken, userId, provider: await ProviderRepo.findById(pid) };
};

const createVehicle = async (accessToken) => {
  const res = await request(app)
    .post('/api/v1/vehicles')
    .set('Authorization', `Bearer ${accessToken}`)
    .send(validVehiclePayload());
  if (res.status !== 201) {
    throw new Error(`createVehicle failed: ${JSON.stringify(res.body)}`);
  }
  return res.body.data.vehicle;
};

// Shared crop id for request creation. Declared at MODULE scope so the
// module-level createOpenRequest closure can read the value assigned in the
// describe's beforeAll (a describe-scoped declaration would shadow it and
// leave the helper reading an undefined binding).
let cropId;

const createOpenRequest = async (farmerToken) => {
  const res = await request(app)
    .post('/api/v1/transport-requests')
    .set('Authorization', `Bearer ${farmerToken}`)
    .send({
      // cropId is required by the strict create schema; the service resolves
      // the crop row and denormalizes name/category/perishability itself.
      cropId,
      quantityTonnes:     10,
      pickupLocation: {
        address: '123 Farm Road',
        city:    'Pune',
        state:   'Maharashtra',
      },
      destination: {
        address: '456 Market Road',
        city:    'Mumbai',
        state:   'Maharashtra',
      },
      requestedPickupTime: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      deliveryDeadline:    new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
    });
  if (res.status !== 201) {
    throw new Error(`createOpenRequest failed (${res.status}): ${JSON.stringify(res.body)}`);
  }
  // Set to OPEN (default may be DRAFT depending on service)
  const reqId = res.body.data?.transportRequest?.id || res.body.data?.request?.id;
  if (!reqId) { throw new Error('No request ID in response'); }
  await pgPool.query(
    "UPDATE transport_requests SET status = 'OPEN' WHERE id = $1",
    [reqId]
  );
  return reqId;
};

const getVehicleStatus = async (vehicleId) => {
  const { rows } = await pgPool.query(
    'SELECT status FROM vehicles WHERE id = $1',
    [vehicleId]
  );
  return rows[0]?.status;
};

const getBookingForRequest = async (requestId) => {
  const { rows } = await pgPool.query(
    'SELECT id, status, vehicle_id FROM bookings WHERE request_id = $1 LIMIT 1',
    [requestId]
  );
  return rows[0] || null;
};

// ─── Test Suite ───────────────────────────────────────────────────────────────

describe('Atomic Booking Transaction', () => {
  // Shared setup: one provider + one vehicle + two farmers
  let prov, vehicle, farmer1Token, farmer2Token, farmer1Id;

  beforeAll(async () => {
    // Crop row must exist before any transport request is created (crop_id NOT NULL)
    cropId  = await ensureCrop({ name: 'Wheat', category: 'GRAIN', perishability: 'LOW' });
    prov    = await createVerifiedProvider();
    vehicle = await createVehicle(prov.accessToken);

    const f1 = await registerAndActivate({ role: 'FARMER', fullName: 'Farmer One' });
    const f2 = await registerAndActivate({ role: 'FARMER', fullName: 'Farmer Two' });
    farmer1Token = f1.accessToken;
    farmer2Token = f2.accessToken;
    farmer1Id    = f1.userId;
  });

  // ── 1. Concurrent booking: exactly one wins ─────────────────────────────────

  describe('concurrent booking attempts for the same vehicle', () => {
    it('exactly one booking is created and the vehicle ends up ASSIGNED', async () => {
      // Each farmer creates their own open request for the same vehicle
      const [req1, req2] = await Promise.all([
        createOpenRequest(farmer1Token),
        createOpenRequest(farmer2Token),
      ]);

      // Fire both booking requests at the same time
      const [res1, res2] = await Promise.all([
        request(app)
          .post('/api/v1/bookings')
          .set('Authorization', `Bearer ${farmer1Token}`)
          .send({ requestId: req1, vehicleId: vehicle.id || vehicle._id }),
        request(app)
          .post('/api/v1/bookings')
          .set('Authorization', `Bearer ${farmer2Token}`)
          .send({ requestId: req2, vehicleId: vehicle.id || vehicle._id }),
      ]);

      const statuses = [res1.status, res2.status].sort();

      // Exactly one must succeed (201) and one must fail (409)
      expect(statuses).toEqual([201, 409]);

      // DB invariant: vehicle is ASSIGNED (not leaked to AVAILABLE)
      const vehicleStatus = await getVehicleStatus(vehicle.id || vehicle._id);
      expect(vehicleStatus).toBe('ASSIGNED');

      // DB invariant: exactly one booking row exists for the vehicle
      const { rows: bookingRows } = await pgPool.query(
        'SELECT id FROM bookings WHERE vehicle_id = $1',
        [vehicle.id || vehicle._id]
      );
      expect(bookingRows).toHaveLength(1);

      // Clean up: release the vehicle back to AVAILABLE for subsequent tests
      await pgPool.query(
        "UPDATE vehicles SET status = 'AVAILABLE' WHERE id = $1",
        [vehicle.id || vehicle._id]
      );
      await pgPool.query(
        "DELETE FROM bookings WHERE vehicle_id = $1",
        [vehicle.id || vehicle._id]
      );
      await pgPool.query(
        "UPDATE transport_requests SET status = 'OPEN', booking_id = NULL WHERE id IN ($1, $2)",
        [req1, req2]
      );
    });
  });

  // ── 2. Duplicate request booking is rejected — vehicle stays AVAILABLE ───────

  describe('duplicate booking for the same transport request', () => {
    it('second booking attempt on the same request is rejected with 409', async () => {
      const reqId = await createOpenRequest(farmer1Token);

      // First booking succeeds
      const res1 = await request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${farmer1Token}`)
        .send({ requestId: reqId, vehicleId: vehicle.id || vehicle._id });

      expect(res1.status).toBe(201);
      const booking = await getBookingForRequest(reqId);
      expect(booking).not.toBeNull();

      // Second attempt on the same request must be rejected
      const res2 = await request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${farmer1Token}`)
        .send({ requestId: reqId, vehicleId: vehicle.id || vehicle._id });

      expect(res2.status).toBe(409);
      expect(res2.body.message).toMatch(/already exists/i);

      // Clean up
      await pgPool.query("UPDATE vehicles SET status = 'AVAILABLE' WHERE id = $1", [vehicle.id || vehicle._id]);
      await pgPool.query("DELETE FROM bookings WHERE request_id = $1", [reqId]);
      await pgPool.query("UPDATE transport_requests SET status = 'OPEN', booking_id = NULL WHERE id = $1", [reqId]);
    });
  });

  // ── 3. Booking a non-AVAILABLE vehicle is rejected immediately ─────────────

  describe('vehicle not available', () => {
    it('returns 409 when vehicle is ASSIGNED', async () => {
      // Mark vehicle as ASSIGNED before the attempt
      await pgPool.query(
        "UPDATE vehicles SET status = 'ASSIGNED' WHERE id = $1",
        [vehicle.id || vehicle._id]
      );

      const reqId = await createOpenRequest(farmer1Token);

      const res = await request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${farmer1Token}`)
        .send({ requestId: reqId, vehicleId: vehicle.id || vehicle._id });

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/no longer available/i);

      // DB invariant: no booking was created
      const booking = await getBookingForRequest(reqId);
      expect(booking).toBeNull();

      // Vehicle must remain ASSIGNED (we set it; nobody should have changed it)
      const vehicleStatus = await getVehicleStatus(vehicle.id || vehicle._id);
      expect(vehicleStatus).toBe('ASSIGNED');

      // Clean up
      await pgPool.query("UPDATE vehicles SET status = 'AVAILABLE' WHERE id = $1", [vehicle.id || vehicle._id]);
    });
  });

  // ── 4. Transaction rollback: vehicle returns to AVAILABLE on failure ─────────

  describe('transaction rollback on failure', () => {
    it('vehicle is AVAILABLE after a failed booking (no vehicle leak)', async () => {
      // Create a request, then mark it BOOKED directly to trigger the
      // "request not OPEN/MATCHED" guard — booking.service throws before INSERT
      const reqId = await createOpenRequest(farmer1Token);
      await pgPool.query(
        "UPDATE transport_requests SET status = 'BOOKED' WHERE id = $1",
        [reqId]
      );

      const statusBefore = await getVehicleStatus(vehicle.id || vehicle._id);
      expect(statusBefore).toBe('AVAILABLE');

      const res = await request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${farmer1Token}`)
        .send({ requestId: reqId, vehicleId: vehicle.id || vehicle._id });

      // Service should reject with 422 (request not in acceptable status)
      expect([409, 422].includes(res.status)).toBe(true);

      // Vehicle MUST still be AVAILABLE — transaction was rolled back (or never committed)
      const statusAfter = await getVehicleStatus(vehicle.id || vehicle._id);
      expect(statusAfter).toBe('AVAILABLE');

      // No booking row must have been created
      const booking = await getBookingForRequest(reqId);
      expect(booking).toBeNull();
    });
  });
});
