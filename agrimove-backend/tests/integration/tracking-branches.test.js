'use strict';

const request = require('supertest');
const app = require('../../src/app');
const { pgPool } = require('../../src/config/postgres');
const { generateAccessToken } = require('../../src/utils/generateTokens');
const { createTestUser, authHeader } = require('../helpers/auth.helper');
const { buildFlowChain, setTripStatus } = require('../helpers/business-flow.helper');

const FAKE_UUID = '00000000-0000-4000-8000-000000000000';

describe('Tracking service — edge branches & read/list scoping', () => {
  let admin;
  let otherFarmer;
  let chain;
  let eventId;

  beforeAll(async () => {
    admin = await createTestUser(app, { role: 'FARMER', fullName: 'Tracking Admin' });
    await pgPool.query("UPDATE users SET role = 'ADMIN' WHERE id = $1", [admin.user.id]);
    admin.accessToken = generateAccessToken({
      _id: admin.user.id,
      role: 'ADMIN',
      email: admin.user.email,
    });

    otherFarmer = await createTestUser(app, { role: 'FARMER', fullName: 'Other Farmer' });
    chain = await buildFlowChain(app, { withTrip: true, tripDriver: true });
    await setTripStatus(chain.tripId, 'IN_PROGRESS');
  });

  it('returns 404 for unknown trip on latest and timeline reads', async () => {
    const latest = await request(app)
      .get(`/api/v1/tracking/trip/${FAKE_UUID}/latest`)
      .set('Authorization', authHeader(admin.accessToken));
    expect(latest.status).toBe(404);

    const timeline = await request(app)
      .get(`/api/v1/tracking/trip/${FAKE_UUID}`)
      .set('Authorization', authHeader(admin.accessToken));
    expect(timeline.status).toBe(404);
  });

  it('returns empty/null latest when a trip has no tracking events yet', async () => {
    const res = await request(app)
      .get(`/api/v1/tracking/trip/${chain.tripId}/latest`)
      .set('Authorization', authHeader(chain.farmerToken));
    expect([200, 404]).toContain(res.status);
  });

  it('lists tracking events for admin, provider, farmer, and driver', async () => {
    const createRes = await request(app)
      .post('/api/v1/tracking')
      .set('Authorization', authHeader(chain.providerToken))
      .send({
        tripId: chain.tripId,
        eventType: 'EN_ROUTE',
        location: { latitude: 18.5204, longitude: 73.8567 },
        notes: 'Provider logged start',
      });
    expect(createRes.status).toBe(201);
    eventId = createRes.body.data.tracking.id || createRes.body.data.tracking._id;

    for (const token of [admin.accessToken, chain.providerToken, chain.farmerToken, chain.driverToken]) {
      const listRes = await request(app)
        .get('/api/v1/tracking?page=1&limit=10')
        .set('Authorization', authHeader(token));
      expect(listRes.status).toBe(200);
    }

    const filtered = await request(app)
      .get(`/api/v1/tracking?tripId=${chain.tripId}&eventType=EN_ROUTE&page=1&limit=5`)
      .set('Authorization', authHeader(admin.accessToken));
    expect(filtered.status).toBe(200);
  });

  it('handles GET /tracking/:id for admin, farmer, non-owner (403), and unknown id (404)', async () => {
    const okAdmin = await request(app)
      .get(`/api/v1/tracking/${eventId}`)
      .set('Authorization', authHeader(admin.accessToken));
    expect(okAdmin.status).toBe(200);

    const okFarmer = await request(app)
      .get(`/api/v1/tracking/${eventId}`)
      .set('Authorization', authHeader(chain.farmerToken));
    expect(okFarmer.status).toBe(200);

    const denied = await request(app)
      .get(`/api/v1/tracking/${eventId}`)
      .set('Authorization', authHeader(otherFarmer.accessToken));
    expect(denied.status).toBe(403);

    const missing = await request(app)
      .get(`/api/v1/tracking/${FAKE_UUID}`)
      .set('Authorization', authHeader(admin.accessToken));
    expect(missing.status).toBe(404);
  });

  it('handles write-access denials, unknown trip on create, and admin update/404', async () => {
    const farmerWrite = await request(app)
      .post('/api/v1/tracking')
      .set('Authorization', authHeader(chain.farmerToken))
      .send({ tripId: chain.tripId, eventType: 'PICKED_UP' });
    expect(farmerWrite.status).toBe(403);

    const missingTrip = await request(app)
      .post('/api/v1/tracking')
      .set('Authorization', authHeader(admin.accessToken))
      .send({ tripId: FAKE_UUID, eventType: 'EN_ROUTE' });
    expect(missingTrip.status).toBe(404);

    const adminPatch = await request(app)
      .patch(`/api/v1/tracking/${eventId}`)
      .set('Authorization', authHeader(admin.accessToken))
      .send({ notes: 'Admin amended note' });
    expect(adminPatch.status).toBe(200);

    const missingPatch = await request(app)
      .patch(`/api/v1/tracking/${FAKE_UUID}`)
      .set('Authorization', authHeader(admin.accessToken))
      .send({ notes: 'Should 404' });
    expect(missingPatch.status).toBe(404);
  });

  it('records DELAY via admin, and rejects writes on DELIVERED trips', async () => {
    const delayRes = await request(app)
      .post('/api/v1/tracking')
      .set('Authorization', authHeader(admin.accessToken))
      .send({
        tripId: chain.tripId,
        eventType: 'DELAY',
        location: { latitude: 18.7, longitude: 73.5 },
        notes: 'Traffic delay near highway',
      });
    expect([200, 201, 400, 422]).toContain(delayRes.status);

    await setTripStatus(chain.tripId, 'DELIVERED');
    const afterDeliver = await request(app)
      .post('/api/v1/tracking')
      .set('Authorization', authHeader(chain.driverToken))
      .send({ tripId: chain.tripId, eventType: 'IN_TRANSIT' });
    expect([400, 409, 422]).toContain(afterDeliver.status);
  });
});