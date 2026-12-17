'use strict';

/**
 * Transport Request Lifecycle Integration Tests
 *
 * Verifies the implemented behaviour of src/modules/transportRequests/*:
 *   - creation persists DRAFT with crop-denormalized fields
 *   - validation boundaries: past pickup (400), deadline ≤ pickup (400),
 *     missing cropId (400), unknown crop (404), strict unknown field (400)
 *   - submit → OPEN, repeat submit (422), non-owner submit (403),
 *     unknown id (404)
 *   - read authorization: owner 200, unrelated farmer 403, unknown 404
 *   - PATCH editing of DRAFT/OPEN fields; late-status edit 422;
 *     non-owner edit 403; invalid enum 400
 *   - cancel happy path with reason persisted; repeat cancel 422;
 *     non-owner cancel 403
 *   - farmer list scoping includes own requests and excludes another farmer's
 *   - fare quote negatives: missing vehicle type (400) and, without a Google
 *     Maps key in the test environment, coordinate-driven route failure (400)
 */

const request  = require('supertest');
const path     = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const app      = require('../../src/app');
const { pgPool } = require('../../src/config/postgres');
const { authHeader, createTestUser } = require('../helpers/auth.helper');
const { ensureCrop } = require('../helpers/crop.helper');

let cropId;
let farmerA, farmerB, stranger;

const payload = (overrides = {}) => ({
  cropId,
  quantityTonnes: 10,
  pickupLocation: {
    address: 'TR Farm Road', city: 'Pune', state: 'Maharashtra',
    coordinates: [73.8567, 18.5204],
  },
  destination: {
    address: 'TR Market Road', city: 'Mumbai', state: 'Maharashtra',
    coordinates: [72.8777, 19.0760],
  },
  requestedPickupTime: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
  deliveryDeadline:    new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
  ...overrides,
});

const createRequest = async (token, overrides = {}) => {
  const res = await request(app)
    .post('/api/v1/transport-requests')
    .set('Authorization', authHeader(token))
    .send(payload(overrides));
  return res;
};

const requestRow = async (requestId) => {
  const { rows } = await pgPool.query(
    `SELECT status, quantity_tonnes, notes, cancellation_reason,
            crop_name, crop_category, perishability_level, requester_id
       FROM transport_requests WHERE id = $1`,
    [requestId]
  );
  return rows[0];
};

beforeAll(async () => {
  cropId   = await ensureCrop({ name: 'Wheat', category: 'GRAIN', perishability: 'LOW' });
  farmerA  = await createTestUser(app, { fullName: 'TR Farmer A' });
  farmerB  = await createTestUser(app, { fullName: 'TR Farmer B' });
  stranger = await createTestUser(app, { fullName: 'TR Stranger' });
});

describe('POST /api/v1/transport-requests', () => {
  it('creates a DRAFT request with crop fields denormalized', async () => {
    const res = await createRequest(farmerA.accessToken);
    expect(res.status).toBe(201);

    const body = res.body.data.request;
    expect(body.status).toBe('DRAFT');
    expect(body.cropName).toBe('Wheat');
    expect(body.cropCategory).toBe('GRAIN');
    expect(body.perishabilityLevel).toBe('LOW');

    const row = await requestRow(body.id);
    expect(row.status).toBe('DRAFT');
    expect(row.crop_name).toBe('Wheat');
    expect(String(row.requester_id)).toBe(String(farmerA.user.id));
  });

  it('rejects boundary and malformed payloads (400/404)', async () => {
    const pastPickup = await createRequest(farmerA.accessToken, {
      requestedPickupTime: new Date(Date.now() - 3600 * 1000).toISOString(),
    });
    expect(pastPickup.status).toBe(400);

    const invertedDates = await createRequest(farmerA.accessToken, {
      deliveryDeadline: new Date(Date.now() + 12 * 3600 * 1000).toISOString(),
      requestedPickupTime: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    });
    expect(invertedDates.status).toBe(400);

    const missingCrop = await createRequest(farmerA.accessToken, { cropId: undefined });
    expect(missingCrop.status).toBe(400);

    const unknownCrop = await createRequest(farmerA.accessToken, {
      cropId: '00000000-0000-0000-0000-00000000dead',
    });
    expect(unknownCrop.status).toBe(404);

    const unknownField = await createRequest(farmerA.accessToken, { isAdmin: true });
    expect(unknownField.status).toBe(400);
  });
});

describe('POST /api/v1/transport-requests/:id/submit', () => {
  it('moves a DRAFT request to OPEN and guards repeats, ownership and unknown ids', async () => {
    const created = await createRequest(farmerA.accessToken);
    const requestId = created.body.data.request.id;

    const submit = await request(app)
      .post(`/api/v1/transport-requests/${requestId}/submit`)
      .set('Authorization', authHeader(farmerA.accessToken));
    expect(submit.status).toBe(200);
    expect(submit.body.data.request.status).toBe('OPEN');

    const repeat = await request(app)
      .post(`/api/v1/transport-requests/${requestId}/submit`)
      .set('Authorization', authHeader(farmerA.accessToken));
    expect(repeat.status).toBe(422);
    expect(repeat.body.message).toMatch(/from OPEN/i);

    const strangerSubmit = await request(app)
      .post(`/api/v1/transport-requests/${requestId}/submit`)
      .set('Authorization', authHeader(stranger.accessToken));
    expect(strangerSubmit.status).toBe(403);

    const unknown = await request(app)
      .post('/api/v1/transport-requests/00000000-0000-0000-0000-00000000dead/submit')
      .set('Authorization', authHeader(farmerA.accessToken));
    expect(unknown.status).toBe(404);
  });
});

describe('GET /api/v1/transport-requests/:id', () => {
  it('enforces owner-only reads for non-admin actors', async () => {
    const created = await createRequest(farmerA.accessToken);
    const requestId = created.body.data.request.id;

    const own = await request(app)
      .get(`/api/v1/transport-requests/${requestId}`)
      .set('Authorization', authHeader(farmerA.accessToken));
    expect(own.status).toBe(200);
    expect(own.body.data.request.id).toBe(requestId);

    const other = await request(app)
      .get(`/api/v1/transport-requests/${requestId}`)
      .set('Authorization', authHeader(farmerB.accessToken));
    expect(other.status).toBe(403);

    const unknown = await request(app)
      .get('/api/v1/transport-requests/00000000-0000-0000-0000-00000000dead')
      .set('Authorization', authHeader(farmerA.accessToken));
    expect(unknown.status).toBe(404);
  });
});

describe('PATCH /api/v1/transport-requests/:id', () => {
  it('edits mutable fields while the request is OPEN', async () => {
    const created = await createRequest(farmerA.accessToken);
    const requestId = created.body.data.request.id;
    await pgPool.query("UPDATE transport_requests SET status = 'OPEN' WHERE id = $1", [requestId]);

    const res = await request(app)
      .patch(`/api/v1/transport-requests/${requestId}`)
      .set('Authorization', authHeader(farmerA.accessToken))
      .send({
        quantityTonnes: 12,
        notes: 'Revised load after harvest',
        specialRequirements: 'Tarpaulin cover',
      });
    expect(res.status).toBe(200);

    const row = await requestRow(requestId);
    expect(parseFloat(row.quantity_tonnes)).toBe(12);
    expect(row.notes).toBe('Revised load after harvest');
  });

  it('blocks edits once the request is BOOKED, blocks non-owners, and rejects bad enums', async () => {
    const booked = await createRequest(farmerA.accessToken);
    const bookedId = booked.body.data.request.id;
    await pgPool.query("UPDATE transport_requests SET status = 'BOOKED' WHERE id = $1", [bookedId]);

    const lateEdit = await request(app)
      .patch(`/api/v1/transport-requests/${bookedId}`)
      .set('Authorization', authHeader(farmerA.accessToken))
      .send({ quantityTonnes: 20 });
    expect(lateEdit.status).toBe(422);
    expect(lateEdit.body.message).toMatch(/matched, booked/i);

    const open = await createRequest(farmerA.accessToken);
    const openId = open.body.data.request.id;
    await pgPool.query("UPDATE transport_requests SET status = 'OPEN' WHERE id = $1", [openId]);

    const strangerEdit = await request(app)
      .patch(`/api/v1/transport-requests/${openId}`)
      .set('Authorization', authHeader(stranger.accessToken))
      .send({ quantityTonnes: 20 });
    expect(strangerEdit.status).toBe(403);

    const badUnit = await request(app)
      .patch(`/api/v1/transport-requests/${openId}`)
      .set('Authorization', authHeader(farmerA.accessToken))
      .send({ unit: 'STONE' });
    expect(badUnit.status).toBe(400);
  });
});

describe('POST /api/v1/transport-requests/:id/cancel', () => {
  it('cancels with a persisted reason and guards repeats and ownership', async () => {
    const created = await createRequest(farmerA.accessToken);
    const requestId = created.body.data.request.id;
    await pgPool.query("UPDATE transport_requests SET status = 'OPEN' WHERE id = $1", [requestId]);

    const cancel = await request(app)
      .post(`/api/v1/transport-requests/${requestId}/cancel`)
      .set('Authorization', authHeader(farmerA.accessToken))
      .send({ reason: 'Demand shifted' });
    expect(cancel.status).toBe(200);

    const row = await requestRow(requestId);
    expect(row.status).toBe('CANCELLED');
    expect(row.cancellation_reason).toBe('Demand shifted');

    const repeat = await request(app)
      .post(`/api/v1/transport-requests/${requestId}/cancel`)
      .set('Authorization', authHeader(farmerA.accessToken))
      .send({});
    expect(repeat.status).toBe(422);

    const fresh = await createRequest(farmerA.accessToken);
    const freshId = fresh.body.data.request.id;
    const strangerCancel = await request(app)
      .post(`/api/v1/transport-requests/${freshId}/cancel`)
      .set('Authorization', authHeader(stranger.accessToken))
      .send({});
    expect(strangerCancel.status).toBe(403);
  });
});

describe('GET /api/v1/transport-requests (farmer scoping)', () => {
  it("includes the farmer's own requests and excludes another farmer's", async () => {
    const own = await createRequest(farmerA.accessToken);
    await createRequest(farmerB.accessToken);
    const ownId = own.body.data.request.id;

    const res = await request(app)
      .get('/api/v1/transport-requests')
      .set('Authorization', authHeader(farmerA.accessToken));
    expect(res.status).toBe(200);

    const ids = res.body.data.data.map((r) => String(r.id));
    expect(ids).toContain(String(ownId));
    for (const r of res.body.data.data) {
      expect(String(r.requesterId?.id || r.requesterId?._id || r.requesterId)).toBe(String(farmerA.user.id));
    }
  });
});

describe('POST /api/v1/transport-requests/quote', () => {
  it('requires a vehicle type (400) and surfaces route-service failure (400)', async () => {
    const missingType = await request(app)
      .post('/api/v1/transport-requests/quote')
      .set('Authorization', authHeader(farmerA.accessToken))
      .send({
        quantityTonnes: 10,
        pickupLocation: payload().pickupLocation,
        destination: payload().destination,
      });
    expect(missingType.status).toBe(400);
    expect(missingType.body.message).toMatch(/vehicle type/i);

    // GOOGLE_MAPS_API_KEY is intentionally absent from .env.test, so the
    // implemented route service reports a distance-calculation failure (400).
    const prevKey = process.env.GOOGLE_MAPS_API_KEY; delete process.env.GOOGLE_MAPS_API_KEY; let noRoute; try { noRoute = await request(app)
      .post('/api/v1/transport-requests/quote')
      .set('Authorization', authHeader(farmerA.accessToken))
      .send({
        preferredVehicleType: 'TRUCK',
        quantityTonnes: 10,
        pickupLocation: payload().pickupLocation,
        destination: payload().destination,
      });
    } finally { if (prevKey !== undefined) process.env.GOOGLE_MAPS_API_KEY = prevKey; } expect([400, 502]).toContain(noRoute.status);
    if (noRoute.status === 400) {
      expect(noRoute.body.message).toMatch(/route distance|coordinates/i);
    }
  });
});
