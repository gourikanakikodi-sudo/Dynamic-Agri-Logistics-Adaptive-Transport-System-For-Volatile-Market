'use strict';

/**
 * Business-Flow Test Helper — PostgreSQL integration fixtures
 *
 * Builds complete, independently-owned request/vehicle/booking/trip chains
 * through the real HTTP APIs so invoice, trip and quotation suites exercise
 * the actual service layers (validation, RBAC, transactions) rather than
 * seeding end-state rows directly. Status flips that have no HTTP surface yet
 * (e.g. tripping a booking's trip to DELIVERED for invoice tests) use
 * parameterized SQL against the test database only.
 */

const request      = require('supertest');
const { pgPool }   = require('../../src/config/postgres');
const UserRepo     = require('../../src/db/repositories/user.repository');
const {
  createTestUser,
  createTestProvider,
  authHeader,
} = require('./auth.helper');
const { validVehiclePayload } = require('./fixtures');
const { ensureCrop } = require('./crop.helper');

const ts = Date.now().toString().slice(-8);
let seq = 0;
const nextPhone   = () => `9${String(700000000 + (++seq * 7)).slice(0, 9)}`;
const nextLicense = () => `FL${ts}${String(1000 + (++seq)).slice(-4)}`;
const nextReg     = () => `BFV${ts}${String(1000 + (++seq)).slice(-4)}`;

/** Creates an OPEN transport request owned by `farmerToken`. */
const createOpenRequest = async (app, farmerToken, cropId, overrides = {}) => {
  const res = await request(app)
    .post('/api/v1/transport-requests')
    .set('Authorization', authHeader(farmerToken))
    .send({
      cropId,
      quantityTonnes:     10,
      pickupLocation: {
        address: 'Flow Farm Road', city: 'Pune', state: 'Maharashtra',
        coordinates: [73.8567, 18.5204],
      },
      destination: {
        address: 'Flow Market Road', city: 'Mumbai', state: 'Maharashtra',
        coordinates: [72.8777, 19.0760],
      },
      requestedPickupTime: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      deliveryDeadline:    new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
      ...overrides,
    });
  if (res.status !== 201) {
    throw new Error(`open-request create failed (${res.status}): ${JSON.stringify(res.body)}`);
  }
  const requestId = res.body.data?.request?.id || res.body.data?.transportRequest?.id;
  // Service persists DRAFT; downstream flows require OPEN.
  await pgPool.query("UPDATE transport_requests SET status = 'OPEN' WHERE id = $1", [requestId]);
  return requestId;
};

/** Provisions a fresh AVAILABLE vehicle owned by the given verified provider. */
const createVehicleFor = async (app, providerToken) => {
  const payload = validVehiclePayload();
  payload.registrationNumber = nextReg();
  const res = await request(app)
    .post('/api/v1/vehicles')
    .set('Authorization', authHeader(providerToken))
    .send(payload);
  if (res.status !== 201) {
    throw new Error(`vehicle create failed (${res.status}): ${JSON.stringify(res.body)}`);
  }
  return res.body.data.vehicle.id || res.body.data.vehicle._id;
};

/** Books `vehicleId` on `requestId`, then the owning provider CONFIRMs it. */
const createConfirmedBooking = async (app, { farmerToken, providerToken, requestId, vehicleId }) => {
  const bookingRes = await request(app)
    .post('/api/v1/bookings')
    .set('Authorization', authHeader(farmerToken))
    .send({ requestId, vehicleId, matchingMode: 'MANUAL' });
  if (bookingRes.status !== 201) {
    throw new Error(`booking create failed (${bookingRes.status}): ${JSON.stringify(bookingRes.body)}`);
  }
  const bookingId = bookingRes.body.data.booking.id || bookingRes.body.data.booking._id;

  const confirmRes = await request(app)
    .post(`/api/v1/bookings/${bookingId}/confirm`)
    .set('Authorization', authHeader(providerToken));
  if (confirmRes.status !== 200) {
    throw new Error(`booking confirm failed (${confirmRes.status}): ${JSON.stringify(confirmRes.body)}`);
  }
  return bookingId;
};

/** Inserts an AVAILABLE driver row owned by `providerProfileId`; returns {driverId, driverToken}. */
const createDriverForProvider = async (app, providerProfileId) => {
  const { accessToken, user } = await createTestUser(app, { role: 'DRIVER', fullName: 'Flow Driver' });
  const { rows } = await pgPool.query(
    `INSERT INTO drivers (
       user_id, provider_id, license_number, license_type, license_expiry,
       availability, verification_status, is_active
     ) VALUES ($1,$2,$3,'HMV', CURRENT_DATE + INTERVAL '2 years','AVAILABLE','VERIFIED',TRUE)
     RETURNING id`,
    [user.id, providerProfileId, nextLicense()]
  );
  return { driverId: rows[0].id, driverToken: accessToken };
};

/** Creates a trip from a CONFIRMED booking (driver optional) via the HTTP API. */
const createTripFromBooking = async (app, { bookingId, providerToken, driverId = null }) => {
  const res = await request(app)
    .post(`/api/v1/trips/from-booking/${bookingId}`)
    .set('Authorization', authHeader(providerToken))
    .send(driverId ? { driverId } : {});
  if (res.status !== 201) {
    throw new Error(`trip create failed (${res.status}): ${JSON.stringify(res.body)}`);
  }
  return res.body.data.trip.id || res.body.data.trip._id;
};

/**
 * Full chain: farmer + verified provider + crop + OPEN request + fresh vehicle +
 * CONFIRMED booking (+ optional trip). Each call returns ids the scenario owns.
 */
const buildFlowChain = async (app, { withTrip = false, tripDriver = false } = {}) => {
  const cropId  = await ensureCrop({ name: 'Wheat', category: 'GRAIN', perishability: 'LOW' });
  const farmer  = await createTestUser(app, { fullName: 'Flow Farmer' });
  const prov    = await createTestProvider(app, { verified: true });

  const requestId  = await createOpenRequest(app, farmer.accessToken, cropId);
  const vehicleId   = await createVehicleFor(app, prov.accessToken);
  const bookingId   = await createConfirmedBooking(app, {
    farmerToken: farmer.accessToken,
    providerToken: prov.accessToken,
    requestId,
    vehicleId,
  });

  const chain = {
    cropId,
    farmerToken: farmer.accessToken,
    farmerId: farmer.user.id,
    providerToken: prov.accessToken,
    providerProfileId: prov.provider.id || prov.provider._id,
    requestId,
    vehicleId,
    bookingId,
  };

  if (withTrip) {
    let driver = null;
    if (tripDriver) {
      driver = await createDriverForProvider(app, chain.providerProfileId);
      chain.driverId    = driver.driverId;
      chain.driverToken = driver.driverToken;
    }
    chain.tripId = await createTripFromBooking(app, {
      bookingId,
      providerToken: prov.accessToken,
      driverId: driver ? driver.driverId : null,
    });
  }

  return chain;
};

/** Test-database-only status flip for flows without an HTTP transition surface. */
const setTripStatus = async (tripId, status) => {
  await pgPool.query('UPDATE trips SET status = $2::trip_status WHERE id = $1', [tripId, status]);
};

module.exports = {
  buildFlowChain,
  createOpenRequest,
  createVehicleFor,
  createConfirmedBooking,
  createDriverForProvider,
  createTripFromBooking,
  setTripStatus,
  nextPhone,
  nextLicense,
};
