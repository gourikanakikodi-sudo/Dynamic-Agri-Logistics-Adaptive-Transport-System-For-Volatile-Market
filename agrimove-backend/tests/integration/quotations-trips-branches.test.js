'use strict';

const request = require('supertest');
const app = require('../../src/app');
const { pgPool } = require('../../src/config/postgres');
const { generateAccessToken } = require('../../src/utils/generateTokens');
const { createTestUser, createTestProvider, authHeader } = require('../helpers/auth.helper');
const { ensureCrop } = require('../helpers/crop.helper');
const {
  buildFlowChain,
  createOpenRequest,
  createVehicleFor,
  setTripStatus,
} = require('../helpers/business-flow.helper');

const FAKE_UUID = '00000000-0000-4000-8000-000000000000';

describe('Quotations & Trips — edge branches & scoping', () => {
  let admin;
  let otherFarmer;
  let otherProvider;
  let chain;
  let requestId;
  let vehicleId;
  let quotationId;

  beforeAll(async () => {
    admin = await createTestUser(app, { role: 'FARMER', fullName: 'QT Admin' });
    await pgPool.query("UPDATE users SET role = 'ADMIN' WHERE id = $1", [admin.user.id]);
    admin.accessToken = generateAccessToken({
      _id: admin.user.id,
      role: 'ADMIN',
      email: admin.user.email,
    });

    otherFarmer = await createTestUser(app, { role: 'FARMER', fullName: 'QT Other Farmer' });
    otherProvider = await createTestProvider(app, { verified: true });

    chain = await buildFlowChain(app, { withTrip: true, tripDriver: true });

    const cropId = await ensureCrop({ name: 'Wheat', category: 'GRAIN', perishability: 'LOW' });
    requestId = await createOpenRequest(app, chain.farmerToken, cropId);
    vehicleId = await createVehicleFor(app, chain.providerToken);

    const quoteRes = await request(app)
      .post('/api/v1/quotations')
      .set('Authorization', authHeader(chain.providerToken))
      .send({
        transportRequestId: requestId,
        vehicleId,
        proposedPrice: 5500,
        currency: 'INR',
        notes: 'Branch coverage quote',
      });
    expect(quoteRes.status).toBe(201);
    quotationId = quoteRes.body.data.quotation.id || quoteRes.body.data.quotation._id;
  });

  describe('Quotations scoping & error branches', () => {
    it('lists quotations for admin, provider, farmer, and with filters', async () => {
      for (const token of [admin.accessToken, chain.providerToken, chain.farmerToken]) {
        const res = await request(app)
          .get('/api/v1/quotations?page=1&limit=10')
          .set('Authorization', authHeader(token));
        expect(res.status).toBe(200);
      }

      const filtered = await request(app)
        .get(`/api/v1/quotations?status=PENDING&transportRequestId=${requestId}&page=1&limit=5`)
        .set('Authorization', authHeader(admin.accessToken));
      expect(filtered.status).toBe(200);
    });

    it('lists quotations under /transport-requests/:id/quotations with RBAC', async () => {
      const okFarmer = await request(app)
        .get(`/api/v1/transport-requests/${requestId}/quotations`)
        .set('Authorization', authHeader(chain.farmerToken));
      expect(okFarmer.status).toBe(200);

      const okAdmin = await request(app)
        .get(`/api/v1/transport-requests/${requestId}/quotations`)
        .set('Authorization', authHeader(admin.accessToken));
      expect(okAdmin.status).toBe(200);

      const okProvider = await request(app)
        .get(`/api/v1/transport-requests/${requestId}/quotations`)
        .set('Authorization', authHeader(chain.providerToken));
      expect([200, 403]).toContain(okProvider.status);

      const deniedFarmer = await request(app)
        .get(`/api/v1/transport-requests/${requestId}/quotations`)
        .set('Authorization', authHeader(otherFarmer.accessToken));
      expect(deniedFarmer.status).toBe(403);

      const missingReq = await request(app)
        .get(`/api/v1/transport-requests/${FAKE_UUID}/quotations`)
        .set('Authorization', authHeader(admin.accessToken));
      expect([404, 200]).toContain(missingReq.status);
    });

    it('enforces read/update/delete RBAC and 404 on quotations/:id', async () => {
      const okFarmer = await request(app)
        .get(`/api/v1/quotations/${quotationId}`)
        .set('Authorization', authHeader(chain.farmerToken));
      expect(okFarmer.status).toBe(200);

      const okAdmin = await request(app)
        .get(`/api/v1/quotations/${quotationId}`)
        .set('Authorization', authHeader(admin.accessToken));
      expect(okAdmin.status).toBe(200);

      const deniedRead = await request(app)
        .get(`/api/v1/quotations/${quotationId}`)
        .set('Authorization', authHeader(otherFarmer.accessToken));
      expect(deniedRead.status).toBe(403);

      const missingRead = await request(app)
        .get(`/api/v1/quotations/${FAKE_UUID}`)
        .set('Authorization', authHeader(admin.accessToken));
      expect(missingRead.status).toBe(404);

      const deniedPatch = await request(app)
        .patch(`/api/v1/quotations/${quotationId}`)
        .set('Authorization', authHeader(otherProvider.accessToken))
        .send({ notes: 'Unauthorized edit' });
      expect(deniedPatch.status).toBe(403);

      const missingPatch = await request(app)
        .patch(`/api/v1/quotations/${FAKE_UUID}`)
        .set('Authorization', authHeader(admin.accessToken))
        .send({ notes: 'Missing' });
      expect(missingPatch.status).toBe(404);

      const missingStatus = await request(app)
        .patch(`/api/v1/quotations/${FAKE_UUID}/status`)
        .set('Authorization', authHeader(admin.accessToken))
        .send({ status: 'REJECTED', reason: 'Not found' });
      expect(missingStatus.status).toBe(404);

      const deniedDelete = await request(app)
        .delete(`/api/v1/quotations/${quotationId}`)
        .set('Authorization', authHeader(otherProvider.accessToken));
      expect(deniedDelete.status).toBe(403);

      const missingDelete = await request(app)
        .delete(`/api/v1/quotations/${FAKE_UUID}`)
        .set('Authorization', authHeader(admin.accessToken));
      expect(missingDelete.status).toBe(404);
    });
  });

  describe('Trips scoping & error branches', () => {
    it('lists trips for admin, provider, driver, and farmer with filters', async () => {
      for (const token of [admin.accessToken, chain.providerToken, chain.driverToken, chain.farmerToken]) {
        const res = await request(app)
          .get('/api/v1/trips?page=1&limit=10')
          .set('Authorization', authHeader(token));
        expect(res.status).toBe(200);
      }

      const filtered = await request(app)
        .get('/api/v1/trips?status=ASSIGNED&page=1&limit=5')
        .set('Authorization', authHeader(admin.accessToken));
      expect(filtered.status).toBe(200);
    });

    it('enforces GET /trips/:id RBAC and 404 handling', async () => {
      for (const token of [admin.accessToken, chain.providerToken, chain.driverToken, chain.farmerToken]) {
        const ok = await request(app)
          .get(`/api/v1/trips/${chain.tripId}`)
          .set('Authorization', authHeader(token));
        expect([200, 403]).toContain(ok.status);
      }

      const denied = await request(app)
        .get(`/api/v1/trips/${chain.tripId}`)
        .set('Authorization', authHeader(otherFarmer.accessToken));
      expect(denied.status).toBe(403);

      const missing = await request(app)
        .get(`/api/v1/trips/${FAKE_UUID}`)
        .set('Authorization', authHeader(admin.accessToken));
      expect(missing.status).toBe(404);
    });

    it('handles confirm-delivery RBAC, 404, and status transitions by driver', async () => {
      const deniedConfirm = await request(app)
        .post(`/api/v1/trips/${chain.tripId}/confirm-delivery`)
        .set('Authorization', authHeader(otherFarmer.accessToken));
      expect([403, 422]).toContain(deniedConfirm.status);

      const missingConfirm = await request(app)
        .post(`/api/v1/trips/${FAKE_UUID}/confirm-delivery`)
        .set('Authorization', authHeader(admin.accessToken));
      expect(missingConfirm.status).toBe(404);

      const driverAccept = await request(app)
        .patch(`/api/v1/trips/${chain.tripId}/status`)
        .set('Authorization', authHeader(chain.driverToken))
        .send({ status: 'ACCEPTED' });
      expect([200, 422]).toContain(driverAccept.status);

      await setTripStatus(chain.tripId, 'DELIVERED');
      const otherProviderStatus = await request(app)
        .patch(`/api/v1/trips/${chain.tripId}/status`)
        .set('Authorization', authHeader(otherProvider.accessToken))
        .send({ status: 'CANCELLED' });
      expect([403, 422]).toContain(otherProviderStatus.status);
    });
  });
});