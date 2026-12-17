'use strict';

/**
 * Quotation Lifecycle Integration Tests
 *
 * Verifies the implemented behaviour of src/modules/quotations/*:
 *   - creation by a verified provider with persisted pricing audit columns
 *     (base_price, dynamic_multiplier, pricing_breakdown) and dates
 *   - duplicate pending quotation per provider/request (409)
 *   - expired request deadline (422), foreign vehicle (403),
 *     unknown request (404), schema boundaries (400)
 *   - farmer acceptance: creates/links a CONFIRMED booking carrying the
 *     quotation's pricing trail, rejects competing PENDING quotations,
 *     books the request, and blocks a second acceptance (409)
 *   - rejection/withdrawal ownership rules and PENDING-only editing/deletion
 *   - provider-scoped listing (/providers/me/quotations)
 */

const request  = require('supertest');
const path     = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const app      = require('../../src/app');
const { pgPool } = require('../../src/config/postgres');
const { authHeader, createTestUser, createTestProvider } = require('../helpers/auth.helper');
const { ensureCrop } = require('../helpers/crop.helper');
const { createOpenRequest, createVehicleFor } = require('../helpers/business-flow.helper');

/**
 * Quotation-specific chain: farmer + verified provider + crop + OPEN request +
 * a fresh AVAILABLE vehicle — deliberately WITHOUT a booking, since quotations
 * may only target OPEN or MATCHED requests.
 */
const makeChain = async () => {
  const cropId = await ensureCrop({ name: 'Wheat', category: 'GRAIN', perishability: 'LOW' });
  const farmer = await createTestUser(app, { fullName: 'Quote Farmer' });
  const prov   = await createTestProvider(app, { verified: true });
  const requestId = await createOpenRequest(app, farmer.accessToken, cropId);
  const vehicleId  = await createVehicleFor(app, prov.accessToken);
  return {
    cropId,
    farmerToken: farmer.accessToken,
    farmerId: farmer.user.id,
    providerToken: prov.accessToken,
    providerProfileId: prov.provider.id || prov.provider._id,
    requestId,
    vehicleId,
  };
};

const quotationRow = async (quotationId) => {
  const { rows } = await pgPool.query(
    `SELECT status, proposed_price, base_price, dynamic_multiplier, pricing_breakdown,
            notes, estimated_pickup_date, estimated_delivery_date
       FROM quotations WHERE id = $1`,
    [quotationId]
  );
  return rows[0];
};

const bookingForRequest = async (requestId) => {
  const { rows } = await pgPool.query(
    `SELECT id, status, vehicle_id, provider_id, agreed_cost,
            base_price, dynamic_multiplier, pricing_breakdown
       FROM bookings WHERE request_id = $1 LIMIT 1`,
    [requestId]
  );
  return rows[0];
};

const quotePayload = (requestId, overrides = {}) => ({
  transportRequestId: requestId,
  proposedPrice: 4500,
  estimatedPickupDate: new Date(Date.now() + 26 * 3600 * 1000).toISOString(),
  estimatedDeliveryDate: new Date(Date.now() + 40 * 3600 * 1000).toISOString(),
  notes: 'Flow quotation',
  ...overrides,
});

describe('Quotation lifecycle', () => {
  describe('POST /api/v1/quotations', () => {
    it('persists the quotation with its adaptive-pricing audit columns', async () => {
      const chain = await makeChain();
      const res = await request(app)
        .post('/api/v1/quotations')
        .set('Authorization', authHeader(chain.providerToken))
        .send(quotePayload(chain.requestId));
      expect(res.status).toBe(201);

      const body = res.body.data.quotation;
      expect(body.status).toBe('PENDING');
      expect(body.proposedPrice).toBe(4500);
      expect(body.basePrice).toBeGreaterThan(0);
      expect(body.dynamicMultiplier).toBeGreaterThan(0);
      expect(body.pricingBreakdown.multipliers).toBeDefined();
      expect(body.pricingBreakdown.inputs).toBeDefined();

      const row = await quotationRow(body.id);
      expect(row.status).toBe('PENDING');
      expect(parseFloat(row.base_price)).toBe(body.basePrice);
      expect(parseFloat(row.dynamic_multiplier)).toBe(body.dynamicMultiplier);
      expect(row.pricing_breakdown.totalMultiplier).toBeCloseTo(parseFloat(row.dynamic_multiplier), 4);
      expect(row.notes).toBe('Flow quotation');
      expect(row.estimated_pickup_date).not.toBeNull();
    });

    it('blocks a duplicate PENDING quotation by the same provider (409)', async () => {
      const chain = await makeChain();
      const first = await request(app)
        .post('/api/v1/quotations')
        .set('Authorization', authHeader(chain.providerToken))
        .send(quotePayload(chain.requestId));
      expect(first.status).toBe(201);

      const second = await request(app)
        .post('/api/v1/quotations')
        .set('Authorization', authHeader(chain.providerToken))
        .send(quotePayload(chain.requestId));
      expect(second.status).toBe(409);
      expect(second.body.message).toMatch(/pending quotation/i);
    });

    it('rejects quoting a request whose deadline has passed (422)', async () => {
      const chain = await makeChain();
      await pgPool.query(
        'UPDATE transport_requests SET delivery_deadline = NOW() - INTERVAL \'2 hours\' WHERE id = $1',
        [chain.requestId]
      );
      const res = await request(app)
        .post('/api/v1/quotations')
        .set('Authorization', authHeader(chain.providerToken))
        .send(quotePayload(chain.requestId));
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/deadline/i);
    });

    it('rejects quoting with a vehicle owned by another provider (403)', async () => {
      const chain = await makeChain();
      const outsider = await createTestProvider(app, { verified: true });
      const outsiderVehicle = await createVehicleFor(app, outsider.accessToken);

      const res = await request(app)
        .post('/api/v1/quotations')
        .set('Authorization', authHeader(chain.providerToken))
        .send(quotePayload(chain.requestId, { vehicleId: outsiderVehicle }));
      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/belong to your provider/i);
    });

    it('returns 404 for an unknown request and blocks farmer creation (403/400)', async () => {
      const chain = await makeChain();

      const unknown = await request(app)
        .post('/api/v1/quotations')
        .set('Authorization', authHeader(chain.providerToken))
        .send(quotePayload('00000000-0000-0000-0000-00000000dead'));
      expect(unknown.status).toBe(404);

      const farmerAttempt = await request(app)
        .post('/api/v1/quotations')
        .set('Authorization', authHeader(chain.farmerToken))
        .send(quotePayload(chain.requestId));
      expect(farmerAttempt.status).toBe(403);

      const badPrice = await request(app)
        .post('/api/v1/quotations')
        .set('Authorization', authHeader(chain.providerToken))
        .send(quotePayload(chain.requestId, { proposedPrice: 0 }));
      expect(badPrice.status).toBe(400);

      const unknownField = await request(app)
        .post('/api/v1/quotations')
        .set('Authorization', authHeader(chain.providerToken))
        .send({ ...quotePayload(chain.requestId), isAdmin: true });
      expect(unknownField.status).toBe(400);
    });
  });

  describe('PATCH /api/v1/quotations/:id/status — acceptance', () => {
    it('creates a CONFIRMED booking that inherits the pricing trail and rejects competitors', async () => {
      const chain = await makeChain();
      const competitor = await createTestProvider(app, { verified: true });
      await createVehicleFor(app, competitor.accessToken);

      const own = await request(app)
        .post('/api/v1/quotations')
        .set('Authorization', authHeader(chain.providerToken))
        .send(quotePayload(chain.requestId));
      const ownId = own.body.data.quotation.id;

      const competing = await request(app)
        .post('/api/v1/quotations')
        .set('Authorization', authHeader(competitor.accessToken))
        .send(quotePayload(chain.requestId));
      expect(competing.status).toBe(201);
      const competingId = competing.body.data.quotation.id;

      const accept = await request(app)
        .patch(`/api/v1/quotations/${ownId}/status`)
        .set('Authorization', authHeader(chain.farmerToken))
        .send({ status: 'ACCEPTED' });
      expect(accept.status).toBe(200);

      // Quotation terminal states.
      expect((await quotationRow(ownId)).status).toBe('ACCEPTED');
      expect((await quotationRow(competingId)).status).toBe('REJECTED');

      // Booking created from acceptance with pricing columns copied.
      const booking = await bookingForRequest(chain.requestId);
      expect(booking).not.toBeNull();
      expect(booking.status).toBe('CONFIRMED');
      expect(String(booking.provider_id)).toBe(String(chain.providerProfileId));
      expect(parseFloat(booking.agreed_cost)).toBe(4500);
      expect(parseFloat(booking.base_price)).toBeGreaterThan(0);
      expect(parseFloat(booking.dynamic_multiplier)).toBeGreaterThan(0);
      expect(booking.pricing_breakdown.multipliers).toBeDefined();

      // Request is booked and linked.
      const { rows: [reqRow] } = await pgPool.query(
        'SELECT status, booking_id FROM transport_requests WHERE id = $1',
        [chain.requestId]
      );
      expect(reqRow.status).toBe('BOOKED');
      expect(String(reqRow.booking_id)).toBe(String(booking.id));

      // A second acceptance attempt is a conflict.
      const second = await request(app)
        .patch(`/api/v1/quotations/${ownId}/status`)
        .set('Authorization', authHeader(chain.farmerToken))
        .send({ status: 'ACCEPTED' });
      expect(second.status).toBe(422); // ACCEPTED is terminal — invalid transition
    });

    it('only the request owner may accept; another farmer gets 403', async () => {
      const chain = await makeChain();
      const quote = await request(app)
        .post('/api/v1/quotations')
        .set('Authorization', authHeader(chain.providerToken))
        .send(quotePayload(chain.requestId));
      const quoteId = quote.body.data.quotation.id;

      const stranger = await createTestUser(app, { fullName: 'Quotation Stranger Farmer' });
      const res = await request(app)
        .patch(`/api/v1/quotations/${quoteId}/status`)
        .set('Authorization', authHeader(stranger.accessToken))
        .send({ status: 'ACCEPTED' });
      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/owner can accept/i);
    });
  });

  describe('rejection, withdrawal, editing and deletion', () => {
    it('farmer rejects with a reason; provider withdraws own pending quotation', async () => {
      const chain = await makeChain();
      const quote = await request(app)
        .post('/api/v1/quotations')
        .set('Authorization', authHeader(chain.providerToken))
        .send(quotePayload(chain.requestId));
      const quoteId = quote.body.data.quotation.id;

      const rejected = await request(app)
        .patch(`/api/v1/quotations/${quoteId}/status`)
        .set('Authorization', authHeader(chain.farmerToken))
        .send({ status: 'REJECTED', reason: 'Chose a cheaper option' });
      expect(rejected.status).toBe(200);
      expect((await quotationRow(quoteId)).status).toBe('REJECTED');

      const chain2 = await makeChain();
      const quote2 = await request(app)
        .post('/api/v1/quotations')
        .set('Authorization', authHeader(chain2.providerToken))
        .send(quotePayload(chain2.requestId));
      const quote2Id = quote2.body.data.quotation.id;

      const withdrawn = await request(app)
        .patch(`/api/v1/quotations/${quote2Id}/status`)
        .set('Authorization', authHeader(chain2.providerToken))
        .send({ status: 'WITHDRAWN' });
      expect(withdrawn.status).toBe(200);
      expect((await quotationRow(quote2Id)).status).toBe('WITHDRAWN');
    });

    it('provider edits a PENDING quotation; editing after rejection is blocked (422)', async () => {
      const chain = await makeChain();
      const quote = await request(app)
        .post('/api/v1/quotations')
        .set('Authorization', authHeader(chain.providerToken))
        .send(quotePayload(chain.requestId));
      const quoteId = quote.body.data.quotation.id;

      const edit = await request(app)
        .patch(`/api/v1/quotations/${quoteId}`)
        .set('Authorization', authHeader(chain.providerToken))
        .send({ proposedPrice: 4200, notes: 'Revised after route check' });
      expect(edit.status).toBe(200);
      const row = await quotationRow(quoteId);
      expect(parseFloat(row.proposed_price)).toBe(4200);
      expect(row.notes).toBe('Revised after route check');

      await request(app)
        .patch(`/api/v1/quotations/${quoteId}/status`)
        .set('Authorization', authHeader(chain.farmerToken))
        .send({ status: 'REJECTED' });

      const lateEdit = await request(app)
        .patch(`/api/v1/quotations/${quoteId}`)
        .set('Authorization', authHeader(chain.providerToken))
        .send({ proposedPrice: 4000 });
      expect(lateEdit.status).toBe(422);
      expect(lateEdit.body.message).toMatch(/PENDING/i);
    });

    it('provider deletes an own PENDING quotation; farmer delete is route-blocked (403)', async () => {
      const chain = await makeChain();
      const quote = await request(app)
        .post('/api/v1/quotations')
        .set('Authorization', authHeader(chain.providerToken))
        .send(quotePayload(chain.requestId));
      const quoteId = quote.body.data.quotation.id;

      const farmerDelete = await request(app)
        .delete(`/api/v1/quotations/${quoteId}`)
        .set('Authorization', authHeader(chain.farmerToken));
      expect(farmerDelete.status).toBe(403);

      const providerDelete = await request(app)
        .delete(`/api/v1/quotations/${quoteId}`)
        .set('Authorization', authHeader(chain.providerToken));
      expect(providerDelete.status).toBe(200);

      const gone = await request(app)
        .get(`/api/v1/quotations/${quoteId}`)
        .set('Authorization', authHeader(chain.providerToken));
      expect(gone.status).toBe(404);
    });
  });

  describe('GET /api/v1/providers/me/quotations', () => {
    it('lists the provider\'s own quotations', async () => {
      const chain = await makeChain();
      await request(app)
        .post('/api/v1/quotations')
        .set('Authorization', authHeader(chain.providerToken))
        .send(quotePayload(chain.requestId));

      const res = await request(app)
        .get('/api/v1/providers/me/quotations')
        .set('Authorization', authHeader(chain.providerToken));
      expect(res.status).toBe(200);
      expect(res.body.data.pagination.totalRecords).toBeGreaterThanOrEqual(1);
      for (const q of res.body.data.data) {
        expect(String(q.providerId?.id || q.providerId?._id || q.providerId)).toBe(String(chain.providerProfileId));
      }
    });
  });
});
