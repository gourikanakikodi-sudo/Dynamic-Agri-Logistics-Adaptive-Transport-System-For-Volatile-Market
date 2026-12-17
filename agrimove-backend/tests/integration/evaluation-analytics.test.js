'use strict';

/**
 * Evaluation & Admin Analytics Integration Tests
 *
 * Verifies the implemented behaviour of:
 *   - src/modules/evaluation: report metrics over stored COMPLETED bookings
 *     (role-gated route includes shippers), compare endpoint 404/403 paths,
 *     and route-level denial for DRIVER (403)
 *   - src/modules/analytics: admin-only platform summary (farmer 403),
 *     summary shape with per-entity status maps and invoice financial totals,
 *     and the from<=to query validation (400)
 *
 * Completed-booking fixtures are inserted directly (the report reads stored
 * matching metadata, which the HTTP booking flow does not populate).
 */

const request  = require('supertest');
const bcrypt   = require('bcryptjs');
const path     = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const app      = require('../../src/app');
const { pgPool } = require('../../src/config/postgres');
const { authHeader, createTestUser, createTestProvider } = require('../helpers/auth.helper');
const { ensureCrop } = require('../helpers/crop.helper');
const { createOpenRequest, createVehicleFor } = require('../helpers/business-flow.helper');

const ts = Date.now().toString().slice(-8);
let seq = 0;
const nextPhone = () => `9${String(700000000 + (++seq * 7)).slice(0, 9)}`;

/** Seeds an ADMIN directly (not publicly registerable) and returns a token. */
const createAdminToken = async () => {
  const email    = `eval.admin.${ts}.${seq}@agrimove.test`;
  const rounds   = parseInt(process.env.BCRYPT_SALT_ROUNDS, 10) || 4;
  const password = await bcrypt.hash('TestPass1', rounds);
  await pgPool.query(
    `INSERT INTO users (full_name, email, phone, password_hash, role, status, is_email_verified)
     VALUES ('Eval Admin', $1, $2, $3, 'ADMIN', 'ACTIVE', TRUE)`,
    [email, nextPhone(), password]
  );
  const login = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: 'TestPass1' });
  return login.body.data.accessToken;
};

/** Farmer + verified provider + crop + OPEN request + vehicle (no booking). */
const makeChain = async () => {
  const cropId = await ensureCrop({ name: 'Wheat', category: 'GRAIN', perishability: 'LOW' });
  const farmer = await createTestUser(app, { fullName: 'Eval Farmer' });
  const prov   = await createTestProvider(app, { verified: true });
  const requestId = await createOpenRequest(app, farmer.accessToken, cropId);
  const vehicleId  = await createVehicleFor(app, prov.accessToken);
  return {
    farmerToken: farmer.accessToken,
    farmerId: farmer.user.id,
    providerToken: prov.accessToken,
    providerProfileId: prov.provider.id || prov.provider._id,
    requestId,
    vehicleId,
  };
};

/** Inserts a COMPLETED booking with stored matching metadata for the report. */
const insertCompletedBooking = async (chain, { mode = 'MULTIFACTOR', score = 88.5, cost = 5200 }) => {
  const { rows } = await pgPool.query(
    `INSERT INTO bookings (
       request_id, farmer_id, vehicle_id, provider_id,
       matching_score, score_breakdown, matching_mode,
       estimated_cost, base_price, dynamic_multiplier, pricing_breakdown,
       status, confirmed_at, completed_at
     ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,4800,1.05,'{}','COMPLETED',NOW(),NOW())
     RETURNING id`,
    [
      chain.requestId, chain.farmerId, chain.vehicleId, chain.providerProfileId,
      score, JSON.stringify({ distance: 90, cost: 70 }), mode, cost,
    ]
  );
  return rows[0].id;
};

describe('Evaluation endpoints', () => {
  it('builds the retrospective report over stored COMPLETED bookings', async () => {
    const chain = await makeChain();
    await insertCompletedBooking(chain, { mode: 'MULTIFACTOR', score: 91.2, cost: 5400 });
    await pgPool.query('UPDATE transport_requests SET status = \'DELIVERED\' WHERE id = $1', [chain.requestId]);

    const res = await request(app)
      .get('/api/v1/evaluation/report')
      .set('Authorization', authHeader(chain.farmerToken));
    expect(res.status).toBe(200);

    const report = res.body.data;
    expect(report.totalBookings).toBeGreaterThanOrEqual(1);
    expect(report.results.B3_MULTIFACTOR.bookingCount).toBeGreaterThanOrEqual(1);
    expect(report.results.B3_MULTIFACTOR.avgMatchingScore.count).toBeGreaterThanOrEqual(1);
    expect(report.results.B3_MULTIFACTOR.avgEstimatedCost.count).toBeGreaterThanOrEqual(1);
    expect(report.results.B3_MULTIFACTOR.avgMatchingScore.mean).toBeGreaterThan(0);
    expect(report.results.B1_NEAREST.label).toMatch(/Nearest/i);
    expect(report.results.B2_CHEAPEST.label).toMatch(/Cheapest/i);
  });

  it('compare returns 404 for an unknown request and 403 for a non-owner', async () => {
    const chain = await makeChain();

    const unknown = await request(app)
      .get('/api/v1/evaluation/compare/00000000-0000-0000-0000-00000000dead')
      .set('Authorization', authHeader(chain.farmerToken));
    expect(unknown.status).toBe(404);

    // Make the request exist, then access it as an unrelated farmer.
    const stranger = await createTestUser(app, { fullName: 'Eval Stranger Farmer' });
    const forbidden = await request(app)
      .get(`/api/v1/evaluation/compare/${chain.requestId}`)
      .set('Authorization', authHeader(stranger.accessToken));
    expect(forbidden.status).toBe(403);
  });

  it('denies the report route to DRIVER (403)', async () => {
    const driverUser = await createTestUser(app, { role: 'DRIVER', fullName: 'Eval Driver' });
    const res = await request(app)
      .get('/api/v1/evaluation/report')
      .set('Authorization', authHeader(driverUser.accessToken));
    expect(res.status).toBe(403);
  });
});

describe('Admin analytics summary', () => {
  it('is admin-only (farmer 403) and returns the full summary shape for an admin', async () => {
    const farmer = await createTestUser(app, { fullName: 'Analytics Farmer' });
    const denied = await request(app)
      .get('/api/v1/admin/analytics/summary')
      .set('Authorization', authHeader(farmer.accessToken));
    expect(denied.status).toBe(403);

    const adminToken = await createAdminToken();
    const res = await request(app)
      .get('/api/v1/admin/analytics/summary')
      .set('Authorization', authHeader(adminToken));
    expect(res.status).toBe(200);

    const summary = res.body.data.summary;
    expect(summary.range).toBeDefined();
    expect(summary.users.byRole).toBeDefined();
    expect(summary.users.byStatus).toBeDefined();
    expect(summary.operations.providersByVerification).toBeDefined();
    expect(summary.operations.driversByAvailability).toBeDefined();
    expect(summary.operations.vehiclesByStatus).toBeDefined();
    expect(summary.operations.transportRequestsByStatus).toBeDefined();
    expect(summary.operations.quotationsByStatus).toBeDefined();
    expect(summary.operations.bookingsByStatus).toBeDefined();
    expect(summary.operations.tripsByStatus).toBeDefined();
    expect(summary.financials.invoicesByStatus).toBeDefined();
    expect(Number.isFinite(summary.financials.invoiceCount)).toBe(true);
    expect(Number.isFinite(summary.financials.totalBilled)).toBe(true);
    expect(Number.isFinite(summary.financials.totalPaid)).toBe(true);

    // Analytics counts reflect seeded analytics-safe role rows at minimum.
    expect(summary.users.byRole.FARMER).toBeGreaterThanOrEqual(1);
    expect(summary.users.byRole.ADMIN).toBeGreaterThanOrEqual(1);
  });

  it('rejects an inverted date range with 400', async () => {
    const adminToken = await createAdminToken();
    const res = await request(app)
      .get('/api/v1/admin/analytics/summary')
      .query({
        from: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        to:   new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
      })
      .set('Authorization', authHeader(adminToken));
    expect(res.status).toBe(400);
  });
});
