'use strict';

/**
 * Integration Tests — Adaptive Re-Matching on Disruption (Phase 6)
 *
 * Verifies against real PostgreSQL + HTTP:
 *
 *   RBAC
 *     - a non-stakeholder farmer cannot view reassignment options (403)
 *     - the trip's farmer CAN view options and report disruptions
 *
 *   GET /trips/:id/reassignment-options
 *     - lists matching-engine candidates for the trip's request
 *     - excludes the vehicle the trip currently uses
 *
 *   POST /trips/:id/report-disruption (BREAKDOWN)
 *     - reassigns trip + booking to the best replacement in one transaction:
 *         trip.vehicle_id / provider_id / driver_id repointed
 *         booking.vehicle_id / provider_id / pricing refreshed
 *         old vehicle → MAINTENANCE, replacement vehicle → ASSIGNED
 *         replacement driver → ON_TRIP, old driver stays AVAILABLE
 *     - writes TRIP_DISRUPTION_REPORTED and TRIP_REASSIGNED audit rows
 *
 *   DELAY with no feasible replacement
 *     - GET options returns zero candidates (deadline already exhausted)
 *     - POST report-disruption DELAY returns 409
 *     - writes TRIP_REASSIGNMENT_FAILED audit row and leaves the trip intact
 */

const request  = require('supertest');
const path     = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const app      = require('../../src/app');
const { pgPool } = require('../../src/config/postgres');
const UserRepo     = require('../../src/db/repositories/user.repository');
const ProviderRepo = require('../../src/db/repositories/provider.repository');
const { ensureCrop } = require('../helpers/crop.helper');

const ts = Date.now().toString().slice(-8);
let seq = 0;
const nextPhone   = () => `9${String(700000000 + (++seq * 7)).slice(0, 9)}`;
const nextLicense = () => `MH${ts}${String(1000 + (++seq)).slice(-4)}`;
const nextReg     = (s) => `DSR${ts}${s}`;

const registerAndActivate = async (overrides = {}) => {
  const payload = {
    fullName: 'Disruption User',
    email:    `disruption.${ts}.${Math.floor(Math.random() * 9999)}@agrimove.test`,
    phone:    nextPhone(),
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
  return { accessToken: loginRes.body.data.accessToken, userId: user.id };
};

/** Verified provider profile row bound to an already-registered provider user. */
const insertProviderFor = async (userId, label) => {
  const { rows } = await pgPool.query(
    `INSERT INTO logistics_providers (
       user_id, provider_type, company_name, owner_name,
       contact_email, contact_phone, address_city,
       verification_status, is_active
     ) VALUES ($1,'FLEET_OPERATOR',$2,'Owner',$2,$3,'Pune','VERIFIED',TRUE)
     RETURNING id`,
    [userId, `disruption.${label}.${ts}@prov.test`, nextPhone()]
  );
  return rows[0].id;
};

const insertDriverFor = async (userId, providerId, { gps = null } = {}) => {
  const { rows } = await pgPool.query(
    `INSERT INTO drivers (
       user_id, provider_id, license_number, license_type, license_expiry,
       availability, verification_status, is_active,
       current_location_lng, current_location_lat, current_location_updated_at
     ) VALUES ($1,$2,$3,'HMV', CURRENT_DATE + INTERVAL '2 years','AVAILABLE','VERIFIED',TRUE,$4,$5, NOW())
     RETURNING id`,
    [userId, providerId, nextLicense(), gps ? gps.lng : null, gps ? gps.lat : null]
  );
  return rows[0].id;
};

const insertVehicle = async (providerId, { status, driverId = null, reg }) => {
  const { rows } = await pgPool.query(
    `INSERT INTO vehicles (
       provider_id, vehicle_type, make, model_name, year,
       registration_number, capacity_weight_tons, status, assigned_driver_id
     ) VALUES ($1,'TRUCK','Tata','LPT',2022,$2,12,$3,$4)
     RETURNING id`,
    [providerId, reg, status, driverId]
  );
  return rows[0].id;
};

const insertRequest = async (farmerId, { deadlineHours }) => {
  // Crop row first — transport_requests.crop_id is NOT NULL
  const cropId = await ensureCrop({
    name: 'Wheat', category: 'GRAIN', perishability: 'LOW',
  });
  const { rows } = await pgPool.query(
    `INSERT INTO transport_requests (
       requester_id, crop_id, crop_name, crop_category, perishability_level,
       quantity_tonnes, unit,
       pickup_address, pickup_city, pickup_state, pickup_lng, pickup_lat,
       destination_address, destination_city, destination_state, destination_lng, destination_lat,
       requested_pickup_time, delivery_deadline, status
     ) VALUES (
       $1,$2,'Wheat','GRAIN','LOW',10,'TONNE',
       'Farm','Pune','MH',73.8567,18.5204,
       'Mandi','Mumbai','MH',72.8777,19.0760,
       NOW() - INTERVAL '2 hours', NOW() + ($3 || ' hours')::interval, 'IN_TRANSIT'
     )
     RETURNING id`,
    [farmerId, cropId, String(deadlineHours)]
  );
  return rows[0].id;
};

const insertBookingAndTrip = async ({ farmerId, providerId, vehicleId, driverId, requestId }) => {
  const { rows: [booking] } = await pgPool.query(
    `INSERT INTO bookings (
       request_id, farmer_id, vehicle_id, provider_id,
       estimated_cost, base_price, dynamic_multiplier, status, confirmed_at, matching_mode
     ) VALUES ($1,$2,$3,$4,5000,4800,1.05,'CONFIRMED',NOW(),'MULTIFACTOR')
     RETURNING id`,
    [requestId, farmerId, vehicleId, providerId]
  );
  const { rows: [trip] } = await pgPool.query(
    `INSERT INTO trips (booking_id, request_id, vehicle_id, driver_id, provider_id, farmer_id, status)
     VALUES ($1,$2,$3,$4,$5,$6,'ASSIGNED')
     RETURNING id`,
    [booking.id, requestId, vehicleId, driverId, providerId, farmerId]
  );
  return { bookingId: booking.id, tripId: trip.id };
};

const vehicleStatus = async (vehicleId) => {
  const { rows } = await pgPool.query('SELECT status FROM vehicles WHERE id = $1', [vehicleId]);
  return rows[0]?.status;
};

const driverAvailability = async (driverId) => {
  const { rows } = await pgPool.query('SELECT availability FROM drivers WHERE id = $1', [driverId]);
  return rows[0]?.availability;
};

const auditExists = async (eventType, tripId) => {
  const { rows } = await pgPool.query(
    'SELECT 1 FROM audit_logs WHERE event_type = $1 AND target_id = $2::uuid LIMIT 1',
    [eventType, tripId]
  );
  return rows.length > 0;
};

const GPS_NEAR_PUNE = { lat: 18.55, lng: 73.86 };

// ─── Suite ────────────────────────────────────────────────────────────────────

describe('Adaptive re-matching on disruption', () => {
  // Chain 1 — has a replacement vehicle available
  let farmer, provA, provB, V1, V2, DA, DB, chain1;
  // Chain 2 — deadline exhausted, no replacement can exist
  let farmer2, provC, V3, DC, chain2;
  // Unrelated farmer for the RBAC negative case
  let outsider;

  beforeAll(async () => {
    farmer    = await registerAndActivate({ fullName: 'Disruption Farmer One' });
    outsider  = await registerAndActivate({ fullName: 'Disruption Outsider' });

    const provUserA = await registerAndActivate({ role: 'LOGISTICS_PROVIDER', fullName: 'Disruption Provider A' });
    const provUserB = await registerAndActivate({ role: 'LOGISTICS_PROVIDER', fullName: 'Disruption Provider B' });
    const driverUserA = await registerAndActivate({ role: 'DRIVER', fullName: 'Disruption Driver A' });
    const driverUserB = await registerAndActivate({ role: 'DRIVER', fullName: 'Disruption Driver B' });

    provA = await insertProviderFor(provUserA.userId, 'A');
    provB = await insertProviderFor(provUserB.userId, 'B');

    DA = await insertDriverFor(driverUserA.userId, provA, { gps: GPS_NEAR_PUNE });
    DB = await insertDriverFor(driverUserB.userId, provB, { gps: GPS_NEAR_PUNE });

    V1 = await insertVehicle(provA, { status: 'IN_SERVICE', driverId: DA, reg: nextReg('A') });
    V2 = await insertVehicle(provB, { status: 'AVAILABLE', driverId: DB, reg: nextReg('B') });

    const request1 = await insertRequest(farmer.userId, { deadlineHours: 48 });
    chain1 = await insertBookingAndTrip({
      farmerId: farmer.userId, providerId: provA, vehicleId: V1, driverId: DA, requestId: request1,
    });

    // Chain 2 — delivery deadline already in the past
    farmer2 = await registerAndActivate({ fullName: 'Disruption Farmer Two' });
    const provUserC = await registerAndActivate({ role: 'LOGISTICS_PROVIDER', fullName: 'Disruption Provider C' });
    const driverUserC = await registerAndActivate({ role: 'DRIVER', fullName: 'Disruption Driver C' });
    provC = await insertProviderFor(provUserC.userId, 'C');
    DC = await insertDriverFor(driverUserC.userId, provC, { gps: GPS_NEAR_PUNE });
    V3 = await insertVehicle(provC, { status: 'IN_SERVICE', driverId: DC, reg: nextReg('C') });

    const request2 = await insertRequest(farmer2.userId, { deadlineHours: -2 }); // exhausted deadline
    chain2 = await insertBookingAndTrip({
      farmerId: farmer2.userId, providerId: provC, vehicleId: V3, driverId: DC, requestId: request2,
    });
  });

  // ── RBAC ────────────────────────────────────────────────────────────────────

  describe('RBAC', () => {
    it('rejects a non-stakeholder farmer from viewing reassignment options', async () => {
      const res = await request(app)
        .get(`/api/v1/trips/${chain1.tripId}/reassignment-options`)
        .set('Authorization', `Bearer ${outsider.accessToken}`);
      expect(res.status).toBe(403);
    });

    it('allows the trip farmer to view reassignment options', async () => {
      const res = await request(app)
        .get(`/api/v1/trips/${chain1.tripId}/reassignment-options`)
        .set('Authorization', `Bearer ${farmer.accessToken}`);
      expect(res.status).toBe(200);
    });
  });

  // ── Options preview ──────────────────────────────────────────────────────────

  describe('GET /trips/:id/reassignment-options', () => {
    it('lists ranked replacements and excludes the current vehicle', async () => {
      const res = await request(app)
        .get(`/api/v1/trips/${chain1.tripId}/reassignment-options`)
        .set('Authorization', `Bearer ${farmer.accessToken}`);
      expect(res.status).toBe(200);

      const { options, currentVehicleId, optionCount } = res.body.data;
      expect(currentVehicleId).toBe(String(V1));
      expect(optionCount).toBe(options.length);
      expect(optionCount).toBeGreaterThan(0);

      const optionVehicleIds = options.map((o) => String(o.vehicleId));
      expect(optionVehicleIds).toContain(String(V2));
      expect(optionVehicleIds).not.toContain(String(V1));
      // Phase 4 distance transparency flows through the replacement list too
      expect(options[0].distanceSource).toBeDefined();
    });

    it('returns zero options when the delivery deadline is exhausted', async () => {
      const res = await request(app)
        .get(`/api/v1/trips/${chain2.tripId}/reassignment-options`)
        .set('Authorization', `Bearer ${farmer2.accessToken}`);
      expect(res.status).toBe(200);
      expect(res.body.data.optionCount).toBe(0);
      expect(res.body.data.options).toEqual([]);
    });
  });

  // ── Breakdown → successful reassignment ─────────────────────────────────────

  describe('POST /trips/:id/report-disruption — BREAKDOWN with a replacement', () => {
    it('reassigns trip, booking, vehicles and drivers atomically', async () => {
      const res = await request(app)
        .post(`/api/v1/trips/${chain1.tripId}/report-disruption`)
        .set('Authorization', `Bearer ${farmer.accessToken}`)
        .send({ type: 'BREAKDOWN', reason: 'Engine failure near Pune toll plaza' });
      expect(res.status).toBe(200);

      const body = res.body.data;
      expect(body.reassigned).toBe(true);
      expect(body.replacement.vehicleId).toBe(String(V2));
      expect(body.oldVehicleStatus).toBe('MAINTENANCE');

      // Trip now runs on the replacement vehicle/provider/driver
      const { rows: tripRows } = await pgPool.query(
        'SELECT vehicle_id, provider_id, driver_id, status FROM trips WHERE id = $1',
        [chain1.tripId]
      );
      const trip = tripRows[0];
      expect(String(trip.vehicle_id)).toBe(String(V2));
      expect(String(trip.provider_id)).toBe(String(provB));
      expect(String(trip.driver_id)).toBe(String(DB));
      expect(trip.status).toBe('ASSIGNED'); // still active, merely repointed

      // Booking follows the trip and keeps its pricing trail refreshed
      const { rows: bookingRows } = await pgPool.query(
        'SELECT vehicle_id, provider_id, dynamic_multiplier, estimated_cost FROM bookings WHERE id = $1',
        [chain1.bookingId]
      );
      const booking = bookingRows[0];
      expect(String(booking.vehicle_id)).toBe(String(V2));
      expect(String(booking.provider_id)).toBe(String(provB));
      expect(parseFloat(booking.dynamic_multiplier)).toBeGreaterThan(0);
      expect(parseFloat(booking.estimated_cost)).toBeGreaterThan(0);

      // Vehicle statuses: old → MAINTENANCE, replacement → ASSIGNED
      expect(await vehicleStatus(V1)).toBe('MAINTENANCE');
      expect(await vehicleStatus(V2)).toBe('ASSIGNED');

      // Driver occupancy: replacement ON_TRIP, old driver released
      expect(await driverAvailability(DB)).toBe('ON_TRIP');
      expect(await driverAvailability(DA)).toBe('AVAILABLE');

      // Audit trail for both the report and the reassignment
      expect(await auditExists('TRIP_DISRUPTION_REPORTED', chain1.tripId)).toBe(true);
      expect(await auditExists('TRIP_REASSIGNED', chain1.tripId)).toBe(true);
    });
  });

  // ── Delay with no feasible replacement ───────────────────────────────────────

  describe('POST /trips/:id/report-disruption — infeasible DELAY', () => {
    it('returns 409, audits the failure, and leaves the trip untouched', async () => {
      const res = await request(app)
        .post(`/api/v1/trips/${chain2.tripId}/report-disruption`)
        .set('Authorization', `Bearer ${farmer2.accessToken}`)
        .send({ type: 'DELAY', delayMinutes: 600, reason: 'Stuck behind highway closure' });
      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/no replacement/i);

      // Audit row records why reassignment could not proceed
      expect(await auditExists('TRIP_DISRUPTION_REPORTED', chain2.tripId)).toBe(true);
      expect(await auditExists('TRIP_REASSIGNMENT_FAILED', chain2.tripId)).toBe(true);

      // Trip and vehicle remain exactly as they were
      const { rows: tripRows } = await pgPool.query(
        'SELECT vehicle_id, status FROM trips WHERE id = $1',
        [chain2.tripId]
      );
      expect(String(tripRows[0].vehicle_id)).toBe(String(V3));
      expect(tripRows[0].status).toBe('ASSIGNED');
      expect(await vehicleStatus(V3)).toBe('IN_SERVICE');
      expect(await driverAvailability(DC)).toBe('AVAILABLE');
    });
  });

  // ── Reporting without auto-reassignment ─────────────────────────────────────

  describe('POST /trips/:id/report-disruption — manual mode', () => {
    it('records the disruption without attempting a swap when autoReassign=false', async () => {
      const res = await request(app)
        .post(`/api/v1/trips/${chain2.tripId}/report-disruption`)
        .set('Authorization', `Bearer ${farmer2.accessToken}`)
        .send({ type: 'DRIVER_CANCELLED', reason: 'Driver unavailable', autoReassign: false });
      expect(res.status).toBe(200);
      expect(res.body.data.reassigned).toBe(false);

      const { rows: tripRows } = await pgPool.query(
        'SELECT vehicle_id FROM trips WHERE id = $1',
        [chain2.tripId]
      );
      expect(String(tripRows[0].vehicle_id)).toBe(String(V3));
    });
  });
});
