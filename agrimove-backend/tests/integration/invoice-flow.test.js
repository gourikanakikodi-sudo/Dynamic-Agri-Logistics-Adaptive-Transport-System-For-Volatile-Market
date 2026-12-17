'use strict';

/**
 * Invoice Lifecycle Integration Tests
 *
 * Verifies the implemented behaviour of src/modules/invoices/*:
 *   - creation only for DELIVERED trips, with per-line totals, subtotal,
 *     tax and total calculations persisted exactly as computed by the service
 *   - duplicate prevention per trip (409) and per booking (409)
 *   - ownership/role authorization on create, read, edit, status and POD
 *   - DRAFT editing (line-item replacement and tax-rate recompute)
 *   - supported status transitions incl. provider revenue increment on PAID
 *   - invalid transitions (422), party-restriction 403s, unknown ids (404),
 *     and schema-boundary negatives (empty line items, taxRate > 100, URL)
 */

const request  = require('supertest');
const path     = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const app      = require('../../src/app');
const { pgPool } = require('../../src/config/postgres');
const { authHeader, createTestUser, createTestProvider } = require('../helpers/auth.helper');
const { buildFlowChain, setTripStatus } = require('../helpers/business-flow.helper');

const invoiceRow = async (invoiceId) => {
  const { rows } = await pgPool.query(
    `SELECT status, line_items, subtotal, tax_rate, tax_amount, total_amount,
            currency, issued_at, paid_at, dispute_reason, pod_url,
            pod_uploaded_at, due_date, notes
       FROM invoices WHERE id = $1`,
    [invoiceId]
  );
  return rows[0];
};

const providerRevenue = async (providerProfileId) => {
  const { rows } = await pgPool.query(
    'SELECT total_revenue FROM logistics_providers WHERE id = $1',
    [providerProfileId]
  );
  return parseFloat(rows[0].total_revenue);
};

/** Chain whose trip already sits at DELIVERED so invoices may be created. */
const deliveredChain = async (app) => {
  const chain = await buildFlowChain(app, { withTrip: true, tripDriver: true });
  await setTripStatus(chain.tripId, 'DELIVERED');
  return chain;
};

const createPayload = (tripId, overrides = {}) => ({
  tripId,
  lineItems: [
    { description: 'Freight charge', quantity: 1, unitPrice: 1000 },
    { description: 'Loading labour',  quantity: 2, unitPrice: 150 },
  ],
  taxRate: 5,
  dueDate: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
  notes: 'Flow invoice',
  ...overrides,
});

describe('Invoice lifecycle', () => {
  describe('POST /api/v1/invoices', () => {
    it('creates a DRAFT invoice with exact persisted calculations', async () => {
      const chain = await deliveredChain(app);
      const res = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', authHeader(chain.providerToken))
        .send(createPayload(chain.tripId));
      expect(res.status).toBe(201);

      const body = res.body.data.invoice;
      expect(body.status).toBe('DRAFT');
      expect(body.invoiceNumber).toMatch(/^INV-/);
      expect(body.currency).toBe('INR');
      expect(body.lineItems).toHaveLength(2);
      expect(body.lineItems[0].total).toBe(1000);
      expect(body.lineItems[1].total).toBe(300);

      const row = await invoiceRow(body.id || body._id);
      expect(row.status).toBe('DRAFT');
      expect(parseFloat(row.subtotal)).toBe(1300);
      expect(parseFloat(row.tax_rate)).toBe(5);
      expect(parseFloat(row.tax_amount)).toBe(65);
      expect(parseFloat(row.total_amount)).toBe(1365);
      expect(row.line_items).toHaveLength(2);
      expect(row.due_date).not.toBeNull();
      expect(row.notes).toBe('Flow invoice');
    });

    it('rejects invoicing a trip that is not DELIVERED (422)', async () => {
      const chain = await buildFlowChain(app, { withTrip: true, tripDriver: true });
      const res = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', authHeader(chain.providerToken))
        .send(createPayload(chain.tripId));
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/DELIVERED trips/i);
    });

    it('prevents a duplicate invoice for the same trip (409)', async () => {
      const chain = await deliveredChain(app);
      const first = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', authHeader(chain.providerToken))
        .send(createPayload(chain.tripId));
      expect(first.status).toBe(201);

      const second = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', authHeader(chain.providerToken))
        .send(createPayload(chain.tripId));
      expect(second.status).toBe(409);
      expect(second.body.message).toMatch(/already exists for this trip/i);
    });

    it('prevents a second invoice for the same booking (409)', async () => {
      // Booking-level guard, exercised without fighting schema constraints:
      // trips are unique per booking and invoices RESTRICT trip deletion, so
      // instead of swapping trip rows we seed one synthetic invoice bound to
      // `chain2.bookingId` while pointing at a different (unrelated) trip.
      // Creating an invoice for chain2's real DELIVERED trip then trips the
      // per-booking duplicate check — not the per-trip one, because that trip
      // has no invoice of its own yet.
      const chain2 = await deliveredChain(app);
      const unrelated = await deliveredChain(app);

      await pgPool.query(
        `INSERT INTO invoices (
           trip_id, booking_id, request_id, farmer_id, provider_id,
           invoice_number, subtotal, tax_rate, tax_amount, total_amount, status
         ) VALUES ($1,$2,$3,$4,$5,$6,1,0,0,1,'DRAFT')`,
        [
          unrelated.tripId,
          chain2.bookingId,
          chain2.requestId,
          chain2.farmerId,
          chain2.providerProfileId,
          `INV-SYN-${Date.now()}-${Math.floor(Math.random() * 9999)}`,
        ]
      );

      const second = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', authHeader(chain2.providerToken))
        .send(createPayload(chain2.tripId));
      expect(second.status).toBe(409);
      expect(second.body.message).toMatch(/already exists for this booking/i);

      // Remove only the synthetic row so later scenarios stay clean.
      await pgPool.query(
        'DELETE FROM invoices WHERE booking_id = $1 AND trip_id = $2',
        [chain2.bookingId, unrelated.tripId]
      );
    });

    it('rejects creation by a farmer (403) and by a non-owning provider (403)', async () => {
      const chain = await deliveredChain(app);

      const farmerAttempt = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', authHeader(chain.farmerToken))
        .send(createPayload(chain.tripId));
      expect(farmerAttempt.status).toBe(403);

      const outsider = await createTestProvider(app, { verified: true });
      const outsiderAttempt = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', authHeader(outsider.accessToken))
        .send(createPayload(chain.tripId));
      expect(outsiderAttempt.status).toBe(403);
    });

    it('returns 404 for an unknown trip', async () => {
      const chain = await deliveredChain(app);
      const res = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', authHeader(chain.providerToken))
        .send(createPayload('00000000-0000-0000-0000-00000000dead'));
      expect(res.status).toBe(404);
    });

    it('rejects schema boundary violations (400)', async () => {
      const chain = await deliveredChain(app);

      const emptyItems = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', authHeader(chain.providerToken))
        .send(createPayload(chain.tripId, { lineItems: [] }));
      expect(emptyItems.status).toBe(400);

      const badTax = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', authHeader(chain.providerToken))
        .send(createPayload(chain.tripId, { taxRate: 101 }));
      expect(badTax.status).toBe(400);

      const unknownField = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', authHeader(chain.providerToken))
        .send({ ...createPayload(chain.tripId), isAdmin: true });
      expect(unknownField.status).toBe(400);
    });
  });

  describe('GET /api/v1/invoices/:id and list scoping', () => {
    it('farmer and owning provider read the invoice; unrelated farmer cannot (403)', async () => {
      const chain = await deliveredChain(app);
      const createRes = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', authHeader(chain.providerToken))
        .send(createPayload(chain.tripId));
      const invoiceId = createRes.body.data.invoice.id;

      const asFarmer = await request(app)
        .get(`/api/v1/invoices/${invoiceId}`)
        .set('Authorization', authHeader(chain.farmerToken));
      expect(asFarmer.status).toBe(200);
      expect(asFarmer.body.data.invoice.id).toBe(invoiceId);

      const asProvider = await request(app)
        .get(`/api/v1/invoices/${invoiceId}`)
        .set('Authorization', authHeader(chain.providerToken));
      expect(asProvider.status).toBe(200);

      const stranger = await createTestUser(app, { fullName: 'Invoice Stranger Farmer' });
      const asStranger = await request(app)
        .get(`/api/v1/invoices/${invoiceId}`)
        .set('Authorization', authHeader(stranger.accessToken));
      expect(asStranger.status).toBe(403);
    });

    it('scopes lists: farmer sees own invoices, provider sees own invoices', async () => {
      const chain = await deliveredChain(app);
      const createRes = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', authHeader(chain.providerToken))
        .send(createPayload(chain.tripId));
      expect(createRes.status).toBe(201);

      const farmerList = await request(app)
        .get('/api/v1/invoices')
        .set('Authorization', authHeader(chain.farmerToken));
      expect(farmerList.status).toBe(200);
      expect(farmerList.body.data.pagination.totalRecords).toBeGreaterThanOrEqual(1);
      for (const inv of farmerList.body.data.data) {
        expect(String(inv.farmerId.id)).toBe(String(chain.farmerId));
      }

      const providerList = await request(app)
        .get('/api/v1/invoices')
        .set('Authorization', authHeader(chain.providerToken));
      expect(providerList.status).toBe(200);
      expect(providerList.body.data.pagination.totalRecords).toBeGreaterThanOrEqual(1);
      for (const inv of providerList.body.data.data) {
        expect(String(inv.providerId.id)).toBe(String(chain.providerProfileId));
      }
    });
  });

  describe('PATCH /api/v1/invoices/:id (DRAFT editing)', () => {
    it('replaces line items and recomputes totals; edits tax rate alone too', async () => {
      const chain = await deliveredChain(app);
      const createRes = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', authHeader(chain.providerToken))
        .send(createPayload(chain.tripId));
      const invoiceId = createRes.body.data.invoice.id;

      const editItems = await request(app)
        .patch(`/api/v1/invoices/${invoiceId}`)
        .set('Authorization', authHeader(chain.providerToken))
        .send({
          lineItems: [{ description: 'Freight (revised)', quantity: 3, unitPrice: 400 }],
          taxRate: 10,
          notes: 'Revised after weighing slip',
        });
      expect(editItems.status).toBe(200);

      let row = await invoiceRow(invoiceId);
      expect(parseFloat(row.subtotal)).toBe(1200);
      expect(parseFloat(row.tax_amount)).toBe(120);
      expect(parseFloat(row.total_amount)).toBe(1320);
      expect(row.line_items).toHaveLength(1);
      expect(row.line_items[0].total).toBe(1200);
      expect(row.notes).toBe('Revised after weighing slip');

      const editTaxOnly = await request(app)
        .patch(`/api/v1/invoices/${invoiceId}`)
        .set('Authorization', authHeader(chain.providerToken))
        .send({ taxRate: 0 });
      expect(editTaxOnly.status).toBe(200);
      row = await invoiceRow(invoiceId);
      expect(parseFloat(row.tax_amount)).toBe(0);
      expect(parseFloat(row.total_amount)).toBe(1200);
    });

    it('farmer edit is route-blocked (403); non-owning provider edit is service-blocked (403)', async () => {
      const chain = await deliveredChain(app);
      const createRes = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', authHeader(chain.providerToken))
        .send(createPayload(chain.tripId));
      const invoiceId = createRes.body.data.invoice.id;

      const farmerEdit = await request(app)
        .patch(`/api/v1/invoices/${invoiceId}`)
        .set('Authorization', authHeader(chain.farmerToken))
        .send({ notes: 'nope' });
      expect(farmerEdit.status).toBe(403);

      const outsider = await createTestProvider(app, { verified: true });
      const outsiderEdit = await request(app)
        .patch(`/api/v1/invoices/${invoiceId}`)
        .set('Authorization', authHeader(outsider.accessToken))
        .send({ notes: 'nope' });
      expect(outsiderEdit.status).toBe(403);
    });

    it('rejects editing once the invoice leaves DRAFT (422) and invalid payloads (400)', async () => {
      const chain = await deliveredChain(app);
      const createRes = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', authHeader(chain.providerToken))
        .send(createPayload(chain.tripId));
      const invoiceId = createRes.body.data.invoice.id;

      const issue = await request(app)
        .patch(`/api/v1/invoices/${invoiceId}/status`)
        .set('Authorization', authHeader(chain.providerToken))
        .send({ status: 'ISSUED' });
      expect(issue.status).toBe(200);

      const lateEdit = await request(app)
        .patch(`/api/v1/invoices/${invoiceId}`)
        .set('Authorization', authHeader(chain.providerToken))
        .send({ notes: 'too late' });
      expect(lateEdit.status).toBe(422);
      expect(lateEdit.body.message).toMatch(/DRAFT/i);

      const chain2 = await deliveredChain(app);
      const create2 = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', authHeader(chain2.providerToken))
        .send(createPayload(chain2.tripId));
      const invoice2 = create2.body.data.invoice.id;

      const negativeQty = await request(app)
        .patch(`/api/v1/invoices/${invoice2}`)
        .set('Authorization', authHeader(chain2.providerToken))
        .send({ lineItems: [{ description: 'bad', quantity: -1, unitPrice: 10 }] });
      expect(negativeQty.status).toBe(400);
    });
  });

  describe('PATCH /api/v1/invoices/:id/status', () => {
    it('provider ISSUES; farmer marks PAID and increments provider revenue; farmer DISPUTES with reason', async () => {
      const chain = await deliveredChain(app);
      const createRes = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', authHeader(chain.providerToken))
        .send(createPayload(chain.tripId));
      const invoiceId = createRes.body.data.invoice.id;

      const revenueBefore = await providerRevenue(chain.providerProfileId);

      const issue = await request(app)
        .patch(`/api/v1/invoices/${invoiceId}/status`)
        .set('Authorization', authHeader(chain.providerToken))
        .send({ status: 'ISSUED' });
      expect(issue.status).toBe(200);
      expect(issue.body.data.invoice.status).toBe('ISSUED');
      expect((await invoiceRow(invoiceId)).issued_at).not.toBeNull();

      const paid = await request(app)
        .patch(`/api/v1/invoices/${invoiceId}/status`)
        .set('Authorization', authHeader(chain.farmerToken))
        .send({ status: 'PAID' });
      expect(paid.status).toBe(200);
      const row = await invoiceRow(invoiceId);
      expect(row.status).toBe('PAID');
      expect(row.paid_at).not.toBeNull();
      expect(await providerRevenue(chain.providerProfileId)).toBeCloseTo(
        revenueBefore + parseFloat(row.total_amount),
        2
      );

      // Fresh DRAFT invoice for the dispute path.
      const chain2 = await deliveredChain(app);
      const create2 = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', authHeader(chain2.providerToken))
        .send(createPayload(chain2.tripId));
      const invoice2 = create2.body.data.invoice.id;
      await request(app)
        .patch(`/api/v1/invoices/${invoice2}/status`)
        .set('Authorization', authHeader(chain2.providerToken))
        .send({ status: 'ISSUED' });

      const disputed = await request(app)
        .patch(`/api/v1/invoices/${invoice2}/status`)
        .set('Authorization', authHeader(chain2.farmerToken))
        .send({ status: 'DISPUTED', disputeReason: 'Short weight at mandi' });
      expect(disputed.status).toBe(200);
      expect((await invoiceRow(invoice2)).dispute_reason).toBe('Short weight at mandi');
    });

    it('enforces party-restricted transitions and rejects invalid ones', async () => {
      const chain = await deliveredChain(app);
      const createRes = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', authHeader(chain.providerToken))
        .send(createPayload(chain.tripId));
      const invoiceId = createRes.body.data.invoice.id;

      // Farmer may only PAID / DISPUTED — ISSUED is forbidden.
      const farmerIssue = await request(app)
        .patch(`/api/v1/invoices/${invoiceId}/status`)
        .set('Authorization', authHeader(chain.farmerToken))
        .send({ status: 'ISSUED' });
      expect(farmerIssue.status).toBe(403);
      expect(farmerIssue.body.message).toMatch(/PAID or DISPUTED/i);

      // Provider may not mark PAID.
      const providerPaid = await request(app)
        .patch(`/api/v1/invoices/${invoiceId}/status`)
        .set('Authorization', authHeader(chain.providerToken))
        .send({ status: 'PAID' });
      expect(providerPaid.status).toBe(403);
      expect(providerPaid.body.message).toMatch(/ISSUED, OVERDUE, or CANCELLED/i);

      // Issue first so ISSUED→ISSUED becomes an invalid transition.
      await request(app)
        .patch(`/api/v1/invoices/${invoiceId}/status`)
        .set('Authorization', authHeader(chain.providerToken))
        .send({ status: 'ISSUED' });
      const repeatIssue = await request(app)
        .patch(`/api/v1/invoices/${invoiceId}/status`)
        .set('Authorization', authHeader(chain.providerToken))
        .send({ status: 'ISSUED' });
      expect(repeatIssue.status).toBe(422);
      expect(repeatIssue.body.message).toMatch(/transition/i);

      // Unrelated farmer is not a party to the invoice at all.
      const stranger = await createTestUser(app, { fullName: 'Status Stranger Farmer' });
      const strangerAttempt = await request(app)
        .patch(`/api/v1/invoices/${invoiceId}/status`)
        .set('Authorization', authHeader(stranger.accessToken))
        .send({ status: 'DISPUTED' });
      expect(strangerAttempt.status).toBe(403);

      const unknown = await request(app)
        .patch('/api/v1/invoices/00000000-0000-0000-0000-00000000dead/status')
        .set('Authorization', authHeader(chain.providerToken))
        .send({ status: 'ISSUED' });
      expect(unknown.status).toBe(404);

      const bogus = await request(app)
        .patch(`/api/v1/invoices/${invoiceId}/status`)
        .set('Authorization', authHeader(chain.providerToken))
        .send({ status: 'BOGUS' });
      expect(bogus.status).toBe(400);
    });
  });

  describe('POST /api/v1/invoices/:id/pod', () => {
    it('owning provider uploads POD; invalid URL (400) and farmer attempt (403) rejected', async () => {
      const chain = await deliveredChain(app);
      const createRes = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', authHeader(chain.providerToken))
        .send(createPayload(chain.tripId));
      const invoiceId = createRes.body.data.invoice.id;

      const pod = await request(app)
        .post(`/api/v1/invoices/${invoiceId}/pod`)
        .set('Authorization', authHeader(chain.providerToken))
        .send({ podUrl: 'https://example.com/pod.pdf' });
      expect(pod.status).toBe(200);

      const row = await invoiceRow(invoiceId);
      expect(row.pod_url).toBe('https://example.com/pod.pdf');
      expect(row.pod_uploaded_at).not.toBeNull();

      const badUrl = await request(app)
        .post(`/api/v1/invoices/${invoiceId}/pod`)
        .set('Authorization', authHeader(chain.providerToken))
        .send({ podUrl: 'not-a-url' });
      expect(badUrl.status).toBe(400);

      const farmerPod = await request(app)
        .post(`/api/v1/invoices/${invoiceId}/pod`)
        .set('Authorization', authHeader(chain.farmerToken))
        .send({ podUrl: 'https://example.com/x.pdf' });
      expect(farmerPod.status).toBe(403);
    });
  });
});
