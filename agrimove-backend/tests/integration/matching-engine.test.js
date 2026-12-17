'use strict';

/**
 * Integration Tests — Matching Engine (Phase 4)
 *
 * Verifies matchVehicles against real PostgreSQL data:
 *
 *   Hard constraints
 *     - unverified provider's vehicle is excluded
 *     - provider without an AVAILABLE driver is excluded
 *     - vehicle under the minimum capacity ratio is excluded
 *     - refrigeration requirement excludes non-reefer vehicles
 *
 *   Distance resolution tiers
 *     - DRIVER_GPS   (assigned driver's GPS)
 *     - PROVIDER_BASE (provider's registered city centroid)
 *     - DEFAULT       (flat 50 km when nothing is known)
 *
 *   Ranking and modes
 *     - MULTIFACTOR results are sorted by overallScore descending
 *     - NEAREST returns exactly one result — the closest vehicle
 *     - CHEAPEST returns exactly one result — the lowest estimated cost
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const { pgPool } = require('../../src/config/postgres');
const { matchVehicles } = require('../../src/modules/matching/matching.service');

// ─── Seed data ───────────────────────────────────────────────────────────────

let V1, V2, V3, V4, V5, V6, V7, V8; // vehicle ids
const ts = Date.now().toString().slice(-8);

// Monotonic counter guarantees unique phones / licenses across all seeded rows
let seq = 0;
const nextPhone = () => `9${String(700000000 + (++seq * 7)).slice(0, 9)}`;
const nextLicense = () => `MH${ts}${String(1000 + (++seq)).slice(-4)}`;

const insertUser = async (email, role) => {
  const { rows } = await pgPool.query(
    `INSERT INTO users (full_name, email, phone, password_hash, role, status, is_email_verified)
     VALUES ($1, $2, $3, 'hash', $4, 'ACTIVE', TRUE)
     RETURNING id`,
    [`Seed ${role}`, email, nextPhone(), role]
  );
  return rows[0].id;
};

const insertProvider = async (userEmail, { city, verified = true, ratingAvg = 0, ratingCount = 0, trips = 0 }) => {
  const userId = await insertUser(userEmail, 'LOGISTICS_PROVIDER');
  const { rows } = await pgPool.query(
    `INSERT INTO logistics_providers (
       user_id, provider_type, company_name, owner_name,
       contact_email, contact_phone, address_city,
       verification_status, is_active,
       rating_average, rating_count, total_trips
     ) VALUES ($1,'FLEET_OPERATOR',$2,'Owner',$2,$3,$4,$5,TRUE,$6,$7,$8)
     RETURNING id`,
    [userId, userEmail, nextPhone(), city, verified ? 'VERIFIED' : 'PENDING', ratingAvg, ratingCount, trips]
  );
  return rows[0].id;
};

const insertDriver = async (userEmail, providerId, { gps = null, availability = 'AVAILABLE' } = {}) => {
  const userId = await insertUser(userEmail, 'DRIVER');
  const { rows } = await pgPool.query(
    `INSERT INTO drivers (
       user_id, provider_id, license_number, license_type, license_expiry,
       availability, verification_status, is_active,
       current_location_lng, current_location_lat, current_location_updated_at
     ) VALUES ($1,$2,$3,'HMV', CURRENT_DATE + INTERVAL '2 years', $4,'VERIFIED',TRUE,$5,$6, NOW())
     RETURNING id`,
    [userId, providerId, nextLicense(), availability, gps ? gps.lng : null, gps ? gps.lat : null]
  );
  return rows[0].id;
};

const insertVehicle = async (providerId, { type = 'TRUCK', capTons = 12, regSuffix, driverId = null }) => {
  const { rows } = await pgPool.query(
    `INSERT INTO vehicles (
       provider_id, vehicle_type, make, model_name, year,
       registration_number, capacity_weight_tons, status, assigned_driver_id
     ) VALUES ($1,$2,'Tata','LPT',2022,$3,$4,'AVAILABLE',$5)
     RETURNING id`,
    [providerId, type, `SEED${ts}${regSuffix}`, capTons, driverId]
  );
  return rows[0].id;
};

// Pune pickup — everything is measured from here
const PICKUP = [73.8567, 18.5204]; // [lng, lat]
const GPS_NEAR_PUNE_A  = { lat: 18.5500, lng: 73.8600 };
const GPS_NEAR_PUNE_B  = { lat: 18.5300, lng: 73.8700 };
const GPS_MUMBAI       = { lat: 19.0760, lng: 72.8777 };

const buildRequest = (overrides = {}) => ({
  pickupLocation: { address: 'Farm', city: 'Pune', state: 'MH', coordinates: PICKUP },
  destination:     { address: 'Mandi', city: 'Mumbai', state: 'MH', coordinates: [72.8777, 19.0760] },
  cropName:           'Wheat',
  perishabilityLevel: 'LOW',
  quantityTonnes:     10,
  budgetMax:          null,
  preferredVehicleType: null,
  cropInfo:           { requiresRefrigeration: false },
  requestedPickupTime: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
  deliveryDeadline:    new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
  ...overrides,
});

// ─── Suite ────────────────────────────────────────────────────────────────────

describe('matchVehicles — hard constraints, ranking, modes', () => {
  beforeAll(async () => {
    // Provider 1 — verified, rated, based in Pune
    const P1 = await insertProvider(`p1.${ts}@t.test`, { city: 'Pune', ratingAvg: 4.5, ratingCount: 10, trips: 20 });
    // Provider 2 — verified, based in Mumbai (reefer + far truck live here)
    const P2 = await insertProvider(`p2.${ts}@t.test`, { city: 'Mumbai' });
    // Provider 3 — UNVERIFIED → its vehicle must be excluded
    const P3 = await insertProvider(`p3.${ts}@t.test`, { city: 'Pune', verified: false });
    // Provider 4 — verified but its only driver is OFF_DUTY → vehicle excluded
    const P4 = await insertProvider(`p4.${ts}@t.test`, { city: 'Pune' });
    // Provider 5 — verified, city Nashik (GPS-less drivers → PROVIDER_BASE tier)
    const P5 = await insertProvider(`p5.${ts}@t.test`, { city: 'Nashik' });
    // Provider 6 — verified, unknown city (GPS-less drivers → DEFAULT tier)
    const P6 = await insertProvider(`p6.${ts}@t.test`, { city: '' });

    const D1 = await insertDriver(`d1.${ts}@t.test`, P1, { gps: GPS_NEAR_PUNE_A });            // ~3.5 km
    const D2 = await insertDriver(`d2.${ts}@t.test`, P2, { gps: GPS_MUMBAI });                  // ~120 km
    const D3 = await insertDriver(`d3.${ts}@t.test`, P2, { gps: GPS_NEAR_PUNE_B });            // ~1.6 km (reefer)
    await insertDriver(`d4.${ts}@t.test`, P4, { gps: GPS_NEAR_PUNE_A, availability: 'OFF_DUTY' });
    const D5 = await insertDriver(`d5.${ts}@t.test`, P5, { gps: null });                       // no GPS
    const D6 = await insertDriver(`d6.${ts}@t.test`, P6, { gps: null });                        // no GPS

    V1 = await insertVehicle(P1, { type: 'TRUCK',              regSuffix: 'A', driverId: D1 }); // near, truck
    V2 = await insertVehicle(P2, { type: 'TRUCK',              regSuffix: 'B', driverId: D2 }); // far, truck
    V3 = await insertVehicle(P2, { type: 'REFRIGERATED_TRUCK',  regSuffix: 'C', driverId: D3 }); // near, reefer
    V4 = await insertVehicle(P1, { type: 'TRUCK', capTons: 5,  regSuffix: 'D', driverId: D1 }); // capacity fail
    V5 = await insertVehicle(P3, { type: 'TRUCK',              regSuffix: 'E' });               // unverified provider
    V6 = await insertVehicle(P4, { type: 'TRUCK',              regSuffix: 'F', driverId: null });// no available driver
    V7 = await insertVehicle(P5, { type: 'TRUCK',              regSuffix: 'G', driverId: D5 }); // PROVIDER_BASE tier
    V8 = await insertVehicle(P6, { type: 'TRUCK',              regSuffix: 'H', driverId: D6 }); // DEFAULT tier
  });

  // ── Hard constraints + ranking (MULTIFACTOR) ────────────────────────────────

  describe('MULTIFACTOR mode', () => {
    let results;

    beforeAll(async () => {
      results = await matchVehicles(buildRequest(), 'MULTIFACTOR');
    });

    it('excludes vehicles failing hard constraints and keeps the rest', () => {
      const ids = results.map((r) => String(r.vehicleId));
      expect(ids).toContain(String(V1));
      expect(ids).toContain(String(V2));
      expect(ids).toContain(String(V3));
      expect(ids).toContain(String(V7)); // provider-base fallback candidate
      expect(ids).toContain(String(V8)); // default-distance candidate

      // Excluded: capacity (V4), unverified provider (V5), no available driver (V6)
      expect(ids).not.toContain(String(V4));
      expect(ids).not.toContain(String(V5));
      expect(ids).not.toContain(String(V6));
    });

    it('returns results sorted by overallScore descending', () => {
      const scores = results.map((r) => r.overallScore);
      const sorted = [...scores].sort((a, b) => b - a);
      expect(scores).toEqual(sorted);
    });

    it('ranks the nearby truck of the well-rated provider first', () => {
      expect(String(results[0].vehicleId)).toBe(String(V1));
      expect(results[0].mode).toBe('MULTIFACTOR');
      expect(results[0].rank).toBe(1);
    });

    it('uses real driver GPS distances, not the flat 50 km default', () => {
      const byId = (vid) => results.find((r) => String(r.vehicleId) === String(vid));

      const near = byId(V1);
      const far  = byId(V2);

      expect(near.distanceSource).toBe('DRIVER_GPS');
      expect(far.distanceSource).toBe('DRIVER_GPS');

      // Pune↔Mumbai is ~120 km — never the 50 km default
      expect(far.estimatedDistanceKm).toBeGreaterThan(100);
      expect(near.estimatedDistanceKm).toBeLessThan(20);

      // Distance factor is now meaningful: near vehicle strictly outscores far one
      expect(near.scoreBreakdown.distance).toBeGreaterThan(far.scoreBreakdown.distance);

      // Dynamic pricing (Phase 5): every cost figure is multiplier-adjusted,
      // the pre-multiplier base is preserved, and the multiplier is reported.
      for (const r of results) {
        expect(r.dynamicMultiplier).toBeGreaterThan(0);
        expect(r.estimatedCostBase).toBeGreaterThan(0);
        // Dynamic estimate equals the base scaled by the reported multiplier (±1 rounding)
        expect(Math.abs(r.estimatedCost - r.estimatedCostBase * r.dynamicMultiplier)).toBeLessThanOrEqual(1);
      }
    });

    it('falls back to the provider base city when no driver GPS exists', () => {
      const row = results.find((r) => String(r.vehicleId) === String(V7));
      expect(row).toBeDefined();
      expect(row.distanceSource).toBe('PROVIDER_BASE');
      // Pune → Nashik is roughly 150–175 km by great-circle
      expect(row.estimatedDistanceKm).toBeGreaterThan(140);
      expect(row.estimatedDistanceKm).toBeLessThan(190);
    });

    it('falls back to the 50 km default when nothing is known', () => {
      const row = results.find((r) => String(r.vehicleId) === String(V8));
      expect(row).toBeDefined();
      expect(row.distanceSource).toBe('DEFAULT');
      expect(row.estimatedDistanceKm).toBe(50);
    });

    it('excludes every non-reefer vehicle when the crop requires refrigeration', async () => {
      const reeferResults = await matchVehicles(
        buildRequest({ cropInfo: { requiresRefrigeration: true }, perishabilityLevel: 'CRITICAL' }),
        'MULTIFACTOR'
      );
      expect(reeferResults.length).toBeGreaterThan(0);
      for (const r of reeferResults) {
        expect(r.vehicleType).toBe('REFRIGERATED_TRUCK');
      }
      // The near reefer is the only reefer seeded — it must be the sole result
      expect(reeferResults.map((r) => String(r.vehicleId))).toEqual([String(V3)]);
    });

    it('honours the preferred vehicle type filter', async () => {
      const preferred = await matchVehicles(
        buildRequest({ preferredVehicleType: 'REFRIGERATED_TRUCK' }),
        'MULTIFACTOR'
      );
      expect(preferred.length).toBeGreaterThan(0);
      for (const r of preferred) { expect(r.vehicleType).toBe('REFRIGERATED_TRUCK'); }
    });
  });

  // ── NEAREST baseline ────────────────────────────────────────────────────────

  describe('NEAREST mode', () => {
    it('returns exactly one result — the closest vehicle by real distance', async () => {
      const results = await matchVehicles(buildRequest(), 'NEAREST');
      expect(results).toHaveLength(1);

      const [top] = results;
      expect(top.mode).toBe('NEAREST');
      // The near reefer (~1.6 km) is closer than the near truck (~3.5 km)
      expect(String(top.vehicleId)).toBe(String(V3));
      expect(top.estimatedDistanceKm).toBeLessThan(10);
      expect(top.distanceSource).toBe('DRIVER_GPS');
      expect(top.reason).toMatch(/nearest/i);
    });
  });

  // ── CHEAPEST baseline ──────────────────────────────────────────────────────

  describe('CHEAPEST mode', () => {
    it('returns exactly one result — the lowest estimated cost', async () => {
      const results = await matchVehicles(buildRequest(), 'CHEAPEST');
      expect(results).toHaveLength(1);

      const [top] = results;
      expect(top.mode).toBe('CHEAPEST');
      // Near reefer at ₹18/km/t over ~2 km beats every truck (nearest truck ≈ ₹420, far truck ₹14k+)
      expect(String(top.vehicleId)).toBe(String(V3));
      expect(top.estimatedCost).toBeGreaterThan(0);
      expect(top.reason).toMatch(/cheapest/i);
    });
  });
});
