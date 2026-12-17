'use strict';

/**
 * Integration Tests — Adaptive Pricing (Phase 5)
 *
 * Verifies against real PostgreSQL + HTTP:
 *
 *   RBAC
 *     - unauthenticated access to /admin/pricing/* is rejected (401)
 *     - a FARMER cannot read or mutate pricing rules (403)
 *     - an ADMIN can read and mutate them
 *
 *   Persistence & audit
 *     - PUT /admin/pricing/rules persists the patch
 *     - PATCH /admin/pricing/fuel-index persists the fuel index
 *     - both mutations write PRICING_RULES_UPDATED / FUEL_INDEX_UPDATED audit rows
 *     - GET /admin/pricing/simulate returns a multiplier preview for a region
 *
 *   Quotation auditability
 *     - creating a quotation persists base_price, dynamic_multiplier and the
 *       full pricing_breakdown alongside proposed_price
 *
 * Rule/fuel mutations are rolled back to defaults in afterAll so other
 * suites observe the canonical baseline.
 */

const request  = require('supertest');
const bcrypt   = require('bcryptjs');
const path     = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const app          = require('../../src/app');
const { pgPool }   = require('../../src/config/postgres');
const UserRepo     = require('../../src/db/repositories/user.repository');
const ProviderRepo = require('../../src/db/repositories/provider.repository');
const QuotationRepo  = require('../../src/db/repositories/quotation.repository');
const DynamicPricing = require('../../src/services/dynamicPricingService');
const { ensureCrop } = require('../helpers/crop.helper');

const ts = Date.now().toString().slice(-8);

// ─── Helpers ──────────────────────────────────────────────────────────────────

const registerAndActivate = async (overrides = {}) => {
  const payload = {
    fullName: 'Pricing User',
    email:    `pricing.${ts}.${Math.floor(Math.random() * 9999)}@agrimove.test`,
    phone:    `9${String(700000000 + Math.floor(Math.random() * 99999999)).slice(0, 9)}`,
    password: 'TestPass1',
    role:     'FARMER',
    ...overrides,
  };
  await request(app).post('/api/v1/auth/register').send(payload);
  const user = await UserRepo.findByEmail(payload.email);
  if (user) { await UserRepo.activateAccount(user.id); }
  const loginRes = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: payload.email, password: payload.password });
  return { accessToken: loginRes.body.data.accessToken, user };
};

/** Seeds an ADMIN user directly (admins are not publicly registerable) and logs in. */
const createAdminToken = async () => {
  const email    = `pricing.admin.${ts}@agrimove.test`;
  const phone    = `9${String(700000000 + Math.floor(Math.random() * 99999999)).slice(0, 9)}`;
  const rounds   = parseInt(process.env.BCRYPT_SALT_ROUNDS, 10) || 4;
  const password = await bcrypt.hash('TestPass1', rounds);

  await pgPool.query(
    `INSERT INTO users (full_name, email, phone, password_hash, role, status, is_email_verified)
     VALUES ('Pricing Admin', $1, $2, $3, 'ADMIN', 'ACTIVE', TRUE)`,
    [email, phone, password]
  );

  const loginRes = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: 'TestPass1' });
  return loginRes.body.data.accessToken;
};

const createVerifiedProviderWithRequest = async () => {
  const farmer = await registerAndActivate({ fullName: 'Pricing Farmer' });
  const provider = await registerAndActivate({ role: 'LOGISTICS_PROVIDER', fullName: 'Pricing Provider' });

  const provRes = await request(app)
    .post('/api/v1/logistics-providers')
    .set('Authorization', `Bearer ${provider.accessToken}`)
    .send({
      providerType: 'FLEET_OPERATOR',
      companyName:  `Pricing Logistics ${ts}`,
      ownerName:    'Owner',
      contactEmail: `pricing.prov.contact.${ts}@agrimove.test`,
      contactPhone: `9${String(700000000 + Math.floor(Math.random() * 99999999)).slice(0, 9)}`,
      serviceZones: ['Pune'],
    });
  const providerId = provRes.body.data.provider.id || provRes.body.data.provider._id;
  await ProviderRepo.updateById(providerId, { verificationStatus: 'VERIFIED', isActive: true });

  // Crop row first — the strict create schema requires a cropId UUID and the
  // request row stores crop_id NOT NULL; service denormalizes the crop fields.
  const cropId = await ensureCrop({
    name: 'Tomato', category: 'VEGETABLE', perishability: 'HIGH', shelfLifeHours: 72,
  });

  const reqRes = await request(app)
    .post('/api/v1/transport-requests')
    .set('Authorization', `Bearer ${farmer.accessToken}`)
    .send({
      cropId,
      quantityTonnes:     8,
      pickupLocation: {
        address: 'Farm Road',
        city:    'Pune',
        state:   'Maharashtra',
        coordinates: [73.8567, 18.5204],
      },
      destination: {
        address: 'Market Road',
        city:    'Mumbai',
        state:   'Maharashtra',
        coordinates: [72.8777, 19.0760],
      },
      requestedPickupTime: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      deliveryDeadline:    new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
    });
  const requestId = reqRes.body.data?.transportRequest?.id || reqRes.body.data?.request?.id;

  // Service creates requests as DRAFT; quotations require OPEN or MATCHED.
  await pgPool.query(
    "UPDATE transport_requests SET status = 'OPEN' WHERE id = $1",
    [requestId]
  );

  return { providerToken: provider.accessToken, requestId };
};

// ─── Suite ────────────────────────────────────────────────────────────────────

describe('Adaptive pricing — admin configuration', () => {
  let adminToken;

  beforeAll(async () => {
    adminToken = await createAdminToken();
  });

  afterAll(async () => {
    // Restore canonical baseline so later suites price against defaults
    await DynamicPricing.updateFuelIndex(1, null);
    await DynamicPricing.updateRules(
      {
        demandSupply: { elasticity: 0.4, minMultiplier: 0.9, maxMultiplier: 1.5 },
        fuel:          { elasticity: 0.3, minMultiplier: 0.9, maxMultiplier: 1.4 },
        perishabilityUrgency: {
          surchargeByLevel: { LOW: 1, MEDIUM: 1.05, HIGH: 1.12, CRITICAL: 1.2 },
          urgentHoursThreshold: 24,
          urgentBump: 0.08,
          maxMultiplier: 1.35,
        },
        totals: { minMultiplier: 0.8, maxMultiplier: 2.0 },
      },
      null
    );
  });

  describe('RBAC', () => {
    it('rejects unauthenticated access to pricing rules', async () => {
      const res = await request(app).get('/api/v1/admin/pricing/rules');
      expect(res.status).toBe(401);
    });

    it('rejects a farmer from reading pricing rules', async () => {
      const farmer = await registerAndActivate();
      const res = await request(app)
        .get('/api/v1/admin/pricing/rules')
        .set('Authorization', `Bearer ${farmer.accessToken}`);
      expect(res.status).toBe(403);
    });

    it('rejects a farmer from updating pricing rules', async () => {
      const farmer = await registerAndActivate();
      const res = await request(app)
        .put('/api/v1/admin/pricing/rules')
        .set('Authorization', `Bearer ${farmer.accessToken}`)
        .send({ demandSupply: { elasticity: 2 } });
      expect(res.status).toBe(403);
    });
  });

  describe('Admin reads and mutations', () => {
    it('returns the full rule set for an admin', async () => {
      const res = await request(app)
        .get('/api/v1/admin/pricing/rules')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body.data.rules.demandSupply).toBeDefined();
      expect(res.body.data.rules.fuel).toBeDefined();
      expect(res.body.data.rules.seasonal.months).toHaveLength(12);
      expect(res.body.data.rules.perishabilityUrgency).toBeDefined();
      expect(res.body.data.rules.totals).toBeDefined();
    });

    it('persists a rules patch and writes a PRICING_RULES_UPDATED audit row', async () => {
      const putRes = await request(app)
        .put('/api/v1/admin/pricing/rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ demandSupply: { elasticity: 0.6, minMultiplier: 0.9, maxMultiplier: 1.5 } });
      expect(putRes.status).toBe(200);
      expect(putRes.body.data.rules.demandSupply.elasticity).toBe(0.6);

      const stored = await DynamicPricing.getRules();
      expect(stored.demandSupply.elasticity).toBe(0.6);

      const { rows: audits } = await pgPool.query(
        `SELECT 1 FROM audit_logs WHERE event_type = 'PRICING_RULES_UPDATED' LIMIT 1`
      );
      expect(audits.length).toBeGreaterThan(0);
    });

    it('persists the fuel index and writes a FUEL_INDEX_UPDATED audit row', async () => {
      const patchRes = await request(app)
        .patch('/api/v1/admin/pricing/fuel-index')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ fuelPriceIndex: 1.25 });
      expect(patchRes.status).toBe(200);

      const stored = await DynamicPricing.getRules();
      expect(stored.fuel.index).toBe(1.25);

      const { rows: audits } = await pgPool.query(
        `SELECT 1 FROM audit_logs WHERE event_type = 'FUEL_INDEX_UPDATED' LIMIT 1`
      );
      expect(audits.length).toBeGreaterThan(0);
    });

    it('rejects an out-of-range fuel index via Zod', async () => {
      const res = await request(app)
        .patch('/api/v1/admin/pricing/fuel-index')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ fuelPriceIndex: 99 });
      expect(res.status).toBe(400);
    });

    it('rejects unknown fields in a rules patch (strict schema)', async () => {
      const res = await request(app)
        .put('/api/v1/admin/pricing/rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ evilField: 1 });
      expect(res.status).toBe(400);
    });

    it('returns a multiplier preview for a region', async () => {
      const res = await request(app)
        .get('/api/v1/admin/pricing/simulate')
        .query({ region: 'Pune', perishabilityLevel: 'HIGH', quantityTonnes: 8 })
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body.data.multipliers).toBeDefined();
      expect(res.body.data.inputs.perishabilityLevel).toBe('HIGH');
      expect(res.body.data.totalMultiplier).toBeGreaterThan(0);
    });
  });
});

describe('Adaptive pricing — quotation auditability', () => {
  it('persists base price, multiplier and breakdown with a new quotation', async () => {
    const { providerToken, requestId } = await createVerifiedProviderWithRequest();

    const res = await request(app)
      .post('/api/v1/quotations')
      .set('Authorization', `Bearer ${providerToken}`)
      .send({
        transportRequestId: requestId,
        proposedPrice: 2500,
        notes: 'Phase 5 pricing audit quotation',
      });
    expect(res.status).toBe(201);

    const body = res.body.data.quotation;
    expect(body.proposedPrice).toBe(2500);
    expect(body.basePrice).not.toBeNull();
    expect(body.dynamicMultiplier).not.toBeNull();
    expect(body.dynamicMultiplier).toBeGreaterThan(0);
    expect(body.pricingBreakdown).not.toBeNull();
    expect(body.pricingBreakdown.multipliers).toBeDefined();
    expect(body.pricingBreakdown.inputs).toBeDefined();

    // Persisted row carries the same audit trail
    const stored = await QuotationRepo.findById(body.id || body._id);
    expect(stored.basePrice).toBeGreaterThan(0);
    expect(stored.dynamicMultiplier).toBeGreaterThan(0);
    expect(stored.pricingBreakdown.totalMultiplier).toBe(stored.dynamicMultiplier);

    // Clean up the quotation so later suites see a clean request
    await pgPool.query('DELETE FROM quotations WHERE id = $1', [stored.id]);
    await pgPool.query(
      "UPDATE transport_requests SET status = 'OPEN', booking_id = NULL WHERE id = $1",
      [requestId]
    );
  });
});
