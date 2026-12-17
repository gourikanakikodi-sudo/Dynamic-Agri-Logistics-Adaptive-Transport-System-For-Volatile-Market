'use strict';

/**
 * Integration Tests — Tracking Flow (Phase 7)
 *
 * Exercises the tracking module end-to-end against PostgreSQL:
 *
 *   Write path (driver is the actor)
 *     - POST /tracking records EN_ROUTE → PICKED_UP → IN_TRANSIT in valid order
 *     - each event persists its coordinates in tracking_events
 *     - GPS in the event synchronises drivers.current_location_*
 *     - an invalid event transition (PICKED_UP → DELIVERED) is rejected 422
 *
 *   Read path (stakeholder visibility)
 *     - GET /tracking/trip/:id returns the trip timeline ascending
 *     - GET /tracking/trip/:id/latest returns the newest event plus the
 *       driver's live GPS location
 *     - a non-stakeholder farmer is denied (403)
 *
 *   Mutation path
 *     - PATCH /tracking/:id by the recording driver updates notes
 *     - PATCH by another stakeholder (the provider) is denied (403) because
 *       only the recorder may edit an event
 */

const request  = require('supertest');
const path     = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const app      = require('../../src/app');
const { pgPool } = require('../../src/config/postgres');
const UserRepo     = require('../../src/db/repositories/user.repository');
const { ensureCrop } = require('../helpers/crop.helper');

const ts = Date.now().toString().slice(-8);
let seq = 0;
const nextPhone   = () => `9${String(700000000 + (++seq * 7)).slice(0, 9)}`;
const nextLicense = () => `MH${ts}${String(1000 + (++seq)).slice(-4)}`;

const registerAndActivate = async (overrides = {}) => {
  const payload = {
    fullName: 'Tracking User',
    email:    `tracking.${ts}.${Math.floor(Math.random() * 9999)}@agrimove.test`,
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

// Destination is deliberately near the final IN_TRANSIT ping so the
// proximity branch of the tracking service is exercised.
const DEST = { lng: 72.8800, lat: 19.0700 };
const PINGS = {
  enRoute:   { latitude: 18.6200, longitude: 73.8000 },
  pickedUp:  { latitude: 18.6300, longitude: 73.8100 },
  inTransit: { latitude: 19.0600, longitude: 72.8750 }, // ~1.2 km from destination
};

describe('Tracking flow against PostgreSQL', () => {
  let farmer, provider, driver, outsider;
  let tripId, driverRowId;
  let enRouteEventId;

  beforeAll(async () => {
    farmer    = await registerAndActivate({ fullName: 'Tracking Farmer' });
    outsider  = await registerAndActivate({ fullName: 'Tracking Outsider' });
    provider  = await registerAndActivate({ role: 'LOGISTICS_PROVIDER', fullName: 'Tracking Provider' });
    driver    = await registerAndActivate({ role: 'DRIVER', fullName: 'Tracking Driver' });

    // Provider profile (verified) bound to the provider user
    const { rows: [prov] } = await pgPool.query(
      `INSERT INTO logistics_providers (
         user_id, provider_type, company_name, owner_name,
         contact_email, contact_phone, address_city,
         verification_status, is_active
       ) VALUES ($1,'FLEET_OPERATOR','Tracking Logistics','Owner',$2,$3,'Pune','VERIFIED',TRUE)
       RETURNING id`,
      [provider.userId, `tracking.prov.${ts}@prov.test`, nextPhone()]
    );

    // Driver row bound to the driver user
    const { rows: [driverRow] } = await pgPool.query(
      `INSERT INTO drivers (
         user_id, provider_id, license_number, license_type, license_expiry,
         availability, verification_status, is_active
       ) VALUES ($1,$2,$3,'HMV', CURRENT_DATE + INTERVAL '2 years','ON_TRIP','VERIFIED',TRUE)
       RETURNING id`,
      [driver.userId, prov.id, nextLicense()]
    );
    driverRowId = driverRow.id;

    // Vehicle + request + confirmed booking + ACCEPTED trip
    const { rows: [vehicle] } = await pgPool.query(
      `INSERT INTO vehicles (
         provider_id, vehicle_type, make, model_name, year,
         registration_number, capacity_weight_tons, status, assigned_driver_id
       ) VALUES ($1,'TRUCK','Tata','LPT',2022,$2,12,'ASSIGNED',$3)
       RETURNING id`,
      [prov.id, `TRK${ts}${++seq}`, driverRowId]
    );

    // Crop row first — transport_requests.crop_id is NOT NULL
    const cropId = await ensureCrop({
      name: 'Tomato', category: 'VEGETABLE', perishability: 'HIGH', shelfLifeHours: 72,
    });

    const { rows: [tr] } = await pgPool.query(
      `INSERT INTO transport_requests (
         requester_id, crop_id, crop_name, crop_category, perishability_level,
         quantity_tonnes, unit,
         pickup_address, pickup_city, pickup_state, pickup_lng, pickup_lat,
         destination_address, destination_city, destination_state, destination_lng, destination_lat,
         requested_pickup_time, delivery_deadline, status
       ) VALUES (
         $1,$2,'Tomato','VEGETABLE','HIGH',8,'TONNE',
         'Farm','Pune','MH',73.8567,18.5204,
         'Mandi','Mumbai','MH',$3,$4,
         NOW() - INTERVAL '2 hours', NOW() + INTERVAL '24 hours', 'IN_TRANSIT'
       )
       RETURNING id`,
      [farmer.userId, cropId, DEST.lng, DEST.lat]
    );

    const { rows: [booking] } = await pgPool.query(
      `INSERT INTO bookings (
         request_id, farmer_id, vehicle_id, provider_id,
         estimated_cost, base_price, dynamic_multiplier, status, confirmed_at, matching_mode
       ) VALUES ($1,$2,$3,$4,5000,4800,1.05,'CONFIRMED',NOW(),'MULTIFACTOR')
       RETURNING id`,
      [tr.id, farmer.userId, vehicle.id, prov.id]
    );

    const { rows: [trip] } = await pgPool.query(
      `INSERT INTO trips (booking_id, request_id, vehicle_id, driver_id, provider_id, farmer_id, status)
       VALUES ($1,$2,$3,$4,$5,$6,'ACCEPTED')
       RETURNING id`,
      [booking.id, tr.id, vehicle.id, driverRowId, prov.id, farmer.userId]
    );
    tripId = trip.id;
  });

  // ── Write path ─────────────────────────────────────────────────────────────

  describe('POST /api/v1/tracking (driver actor)', () => {
    it('records the EN_ROUTE event with coordinates', async () => {
      const res = await request(app)
        .post('/api/v1/tracking')
        .set('Authorization', `Bearer ${driver.accessToken}`)
        .send({
          tripId,
          eventType: 'EN_ROUTE',
          location: PINGS.enRoute,
          notes: 'Heading to the farm',
        });
      expect(res.status).toBe(201);
      expect(res.body.data.tracking.eventType).toBe('EN_ROUTE');
      enRouteEventId = res.body.data.tracking.id || res.body.data.tracking._id;

      const { rows } = await pgPool.query(
        'SELECT location_lat, location_lng FROM tracking_events WHERE id = $1',
        [enRouteEventId]
      );
      expect(parseFloat(rows[0].location_lat)).toBeCloseTo(PINGS.enRoute.latitude, 4);
      expect(parseFloat(rows[0].location_lng)).toBeCloseTo(PINGS.enRoute.longitude, 4);
    });

    it('synchronises the assigned driver GPS from the event', async () => {
      const { rows } = await pgPool.query(
        'SELECT current_location_lat, current_location_lng FROM drivers WHERE id = $1',
        [driverRowId]
      );
      expect(parseFloat(rows[0].current_location_lat)).toBeCloseTo(PINGS.enRoute.latitude, 4);
      expect(parseFloat(rows[0].current_location_lng)).toBeCloseTo(PINGS.enRoute.longitude, 4);
    });

    it('records PICKED_UP as a valid follow-up event', async () => {
      const res = await request(app)
        .post('/api/v1/tracking')
        .set('Authorization', `Bearer ${driver.accessToken}`)
        .send({ tripId, eventType: 'PICKED_UP', location: PINGS.pickedUp, notes: 'Cargo loaded' });
      expect(res.status).toBe(201);
    });

    it('rejects an invalid transition (PICKED_UP → DELIVERED) with 422', async () => {
      const res = await request(app)
        .post('/api/v1/tracking')
        .set('Authorization', `Bearer ${driver.accessToken}`)
        .send({ tripId, eventType: 'DELIVERED', location: PINGS.inTransit });
      expect(res.status).toBe(422);
    });

    it('records IN_TRANSIT near the destination without error', async () => {
      const res = await request(app)
        .post('/api/v1/tracking')
        .set('Authorization', `Bearer ${driver.accessToken}`)
        .send({ tripId, eventType: 'IN_TRANSIT', location: PINGS.inTransit, notes: 'Final leg' });
      expect(res.status).toBe(201);
    });

    it('keeps the driver GPS aligned with the newest ping', async () => {
      const { rows } = await pgPool.query(
        'SELECT current_location_lat FROM drivers WHERE id = $1',
        [driverRowId]
      );
      expect(parseFloat(rows[0].current_location_lat)).toBeCloseTo(PINGS.inTransit.latitude, 4);
    });
  });

  // ── Read path ──────────────────────────────────────────────────────────────

  describe('stakeholder reads', () => {
    it('returns the ascending trip timeline for the farmer', async () => {
      const res = await request(app)
        .get(`/api/v1/tracking/trip/${tripId}`)
        .set('Authorization', `Bearer ${farmer.accessToken}`)
        .query({ order: 'asc' });
      expect(res.status).toBe(200);

      const events = res.body.data.data;
      expect(events).toHaveLength(3);
      expect(events.map((e) => e.eventType)).toEqual(['EN_ROUTE', 'PICKED_UP', 'IN_TRANSIT']);
      expect(events[0].location.latitude).toBeCloseTo(PINGS.enRoute.latitude, 4);
    });

    it('returns the latest event plus live driver location', async () => {
      const res = await request(app)
        .get(`/api/v1/tracking/trip/${tripId}/latest`)
        .set('Authorization', `Bearer ${farmer.accessToken}`);
      expect(res.status).toBe(200);

      const { latestEvent, driverLocation } = res.body.data;
      expect(latestEvent.eventType).toBe('IN_TRANSIT');
      expect(driverLocation).not.toBeNull();
      expect(driverLocation.coordinates[1]).toBeCloseTo(PINGS.inTransit.latitude, 4);
      expect(driverLocation.coordinates[0]).toBeCloseTo(PINGS.inTransit.longitude, 4);
    });

    it('denies a non-stakeholder farmer access to the timeline (403)', async () => {
      const res = await request(app)
        .get(`/api/v1/tracking/trip/${tripId}`)
        .set('Authorization', `Bearer ${outsider.accessToken}`);
      expect(res.status).toBe(403);
    });
  });

  // ── Mutation path ──────────────────────────────────────────────────────────

  describe('PATCH /api/v1/tracking/:id', () => {
    it('lets the recording driver amend notes', async () => {
      const res = await request(app)
        .patch(`/api/v1/tracking/${enRouteEventId}`)
        .set('Authorization', `Bearer ${driver.accessToken}`)
        .send({ notes: 'Heading to the farm (updated ETA)' });
      expect(res.status).toBe(200);
      expect(res.body.data.tracking.notes).toContain('updated ETA');
    });

    it('denies the provider from editing an event it did not record (403)', async () => {
      const res = await request(app)
        .patch(`/api/v1/tracking/${enRouteEventId}`)
        .set('Authorization', `Bearer ${provider.accessToken}`)
        .send({ notes: 'provider rewrite attempt' });
      expect(res.status).toBe(403);
    });
  });
});
