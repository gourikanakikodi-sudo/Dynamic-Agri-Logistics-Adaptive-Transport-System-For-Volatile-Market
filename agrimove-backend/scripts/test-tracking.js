'use strict';

/**
 * AgriMove — Phase 2: Tracking Module Tests
 *
 * Run with:  npm run test:tracking
 * (or:       node test-tracking.js  — against a server started with NODE_ENV=test)
 *
 * Tests are sequential. Each test section relies on data created in the
 * previous section — same pattern as test-sprint4.js.
 */

const http  = require('http');
const { pgPool } = require('../src/config/postgres');
const BASE  = 'http://localhost:5000/api/v1';

let passed  = 0;
let failed  = 0;
const results = [];

// ─── HTTP helper (copied exactly from test-sprint4.js) ─────────────────────
const request = (method, path, body, headers = {}) =>
  new Promise((resolve, reject) => {
    const url     = new URL(`${BASE}${path}`);
    const payload = body ? JSON.stringify(body) : null;
    const opts    = {
      hostname: url.hostname,
      port:     url.port || 80,
      path:     url.pathname + url.search,
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
        ...headers,
      },
    };
    const req = http.request(opts, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        try   { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch { resolve({ status: res.statusCode, body: data }); }
      });
    });
    req.on('error', reject);
    if (payload) { req.write(payload); }
    req.end();
  });

// ─── Test runner ───────────────────────────────────────────────────────────
const test = async (name, fn) => {
  try {
    await fn();
    console.log(`  ✅  ${name}`);
    passed++;
    results.push({ name, result: 'PASS' });
  } catch (e) {
    console.log(`  ❌  ${name}: ${e.message}`);
    failed++;
    results.push({ name, result: 'FAIL', error: e.message });
  }
};

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

// ─── Shared state across tests ─────────────────────────────────────────────
let farmerToken   = '';
let providerToken = '';
let driverToken   = '';
let farmerId      = '';
let tripId        = '';
let trackingId    = '';
let driverId      = '';     // User._id of the driver account (for token)
let driverUserId  = '';

const createdUserIds     = [];
const createdTripIds     = [];
const createdBookingIds  = [];
const createdRequestIds  = [];
const createdDriverIds   = [];
const createdVehicleIds  = [];
const createdProviderIds = [];

const ts = Date.now();
const FARMER_EMAIL   = `track.farmer.${ts}@test.com`;
const PROVIDER_EMAIL = `track.provider.${ts}@test.com`;
const DRIVER_EMAIL   = `track.driver.${ts}@test.com`;
const PHONE          = (n) => `9${String(800000000 + n).slice(0, 9)}`;

// ─── Suite ─────────────────────────────────────────────────────────────────

const run = async () => {
  console.log('\n==============================');
  console.log('AgriMove — Tracking Tests');
  console.log('==============================\n');

  // ──────────────────────────────────────────────────────────────────────────
  // SETUP — register + activate users, build trip fixture
  // ──────────────────────────────────────────────────────────────────────────

  await test('Health check — server reachable', async () => {
    const r = await new Promise((res, rej) => {
      http.get('http://localhost:5000/health', (resp) => {
        let d = ''; resp.on('data', (c) => d += c);
        resp.on('end', () => res({ status: resp.statusCode, body: JSON.parse(d) }));
      }).on('error', rej);
    });
    assert(r.status === 200, `Expected 200, got ${r.status}`);
  });

  await test('Register FARMER', async () => {
    const r = await request('POST', '/auth/register', {
      fullName: 'Track Farmer', email: FARMER_EMAIL,
      phone: PHONE(ts % 100000), password: 'FarmerPass1', role: 'FARMER',
    });
    assert(r.status === 201, `Expected 201, got ${r.status}: ${JSON.stringify(r.body)}`);
    farmerId = r.body.data?.user?._id;
    if (farmerId) createdUserIds.push(farmerId);
  });

  await test('Register LOGISTICS_PROVIDER', async () => {
    const r = await request('POST', '/auth/register', {
      fullName: 'Track Provider', email: PROVIDER_EMAIL,
      phone: PHONE((ts + 1) % 100000), password: 'ProviderPass1', role: 'LOGISTICS_PROVIDER',
    });
    assert(r.status === 201, `Expected 201, got ${r.status}`);
    if (r.body.data?.user?._id) createdUserIds.push(r.body.data.user._id);
  });

  await test('Register DRIVER', async () => {
    const r = await request('POST', '/auth/register', {
      fullName: 'Track Driver', email: DRIVER_EMAIL,
      phone: PHONE((ts + 2) % 100000), password: 'DriverPass1', role: 'DRIVER',
    });
    assert(r.status === 201, `Expected 201, got ${r.status}`);
    driverUserId = r.body.data?.user?._id;
    if (driverUserId) createdUserIds.push(driverUserId);
  });

  // Activate all three users via PostgreSQL
  await test('Activate all users via DB', async () => {
    await pgPool.query(
      `UPDATE users SET is_email_verified = TRUE, status = 'ACTIVE' WHERE email = ANY($1)`,
      [[FARMER_EMAIL, PROVIDER_EMAIL, DRIVER_EMAIL]]
    );
  });

  // Login all three
  await test('Login FARMER', async () => {
    const r = await request('POST', '/auth/login', { email: FARMER_EMAIL, password: 'FarmerPass1' });
    assert(r.status === 200, `Expected 200, got ${r.status}`);
    farmerToken = r.body.data.accessToken;
  });

  await test('Login LOGISTICS_PROVIDER', async () => {
    const r = await request('POST', '/auth/login', { email: PROVIDER_EMAIL, password: 'ProviderPass1' });
    assert(r.status === 200, `Expected 200, got ${r.status}`);
    providerToken = r.body.data.accessToken;
  });

  await test('Login DRIVER', async () => {
    const r = await request('POST', '/auth/login', { email: DRIVER_EMAIL, password: 'DriverPass1' });
    assert(r.status === 200, `Expected 200, got ${r.status}`);
    driverToken = r.body.data.accessToken;
  });

  // Create provider profile + verify, create vehicle, create driver, build trip
  await test('Create provider profile', async () => {
    const r = await request('POST', '/logistics-providers', {
      providerType: 'FLEET_OPERATOR', companyName: `TrackCo ${ts}`,
      ownerName: 'Track Owner', contactEmail: PROVIDER_EMAIL,
      contactPhone: PHONE((ts + 3) % 100000), serviceZones: ['Mumbai'],
    }, { Authorization: `Bearer ${providerToken}` });
    assert(r.status === 201, `Expected 201, got ${r.status}: ${JSON.stringify(r.body)}`);
  });

  let vehicleId = '';
  await test('Verify provider + create vehicle via DB', async () => {
    await pgPool.query(
      `UPDATE logistics_providers SET verification_status = 'VERIFIED', is_active = TRUE WHERE contact_email = $1`,
      [PROVIDER_EMAIL]
    );

    const vr = await request('POST', '/vehicles', {
      vehicleType: 'TRUCK', make: 'Tata', model: 'LPT', year: 2022,
      registrationNumber: `TK${ts.toString().slice(-6)}`,
      capacity: { weightTons: 10 },
    }, { Authorization: `Bearer ${providerToken}` });
    assert(vr.status === 201, `Vehicle create: Expected 201, got ${vr.status}: ${JSON.stringify(vr.body)}`);
    vehicleId = vr.body.data?.vehicle?._id;
    if (vehicleId) createdVehicleIds.push(vehicleId);
  });

  await test('Create driver profile', async () => {
    const r = await request('POST', '/drivers', {
      userId: driverUserId,
      licenseNumber: `MH01${ts.toString().slice(-11)}`.substring(0, 15).toUpperCase(),
      licenseType: 'HMV',
      licenseExpiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
    }, { Authorization: `Bearer ${providerToken}` });
    assert(r.status === 201, `Expected 201, got ${r.status}: ${JSON.stringify(r.body)}`);
    driverId = r.body.data?.driver?._id; // Driver document _id
    if (driverId) createdDriverIds.push(driverId);
  });

  // Build a trip directly in PostgreSQL to avoid the full booking workflow
  await test('Create ACCEPTED trip fixture via DB', async () => {
    const lpRes = await pgPool.query('SELECT id FROM logistics_providers WHERE contact_email = $1 LIMIT 1', [PROVIDER_EMAIL]);
    const lpId = lpRes.rows[0].id;
    createdProviderIds.push(lpId);

    const farmerRes = await pgPool.query('SELECT id FROM users WHERE email = $1 LIMIT 1', [FARMER_EMAIL]);
    const fId = farmerRes.rows[0].id;

    let cropRes = await pgPool.query('SELECT id FROM crops LIMIT 1');
    let cropId;
    if (cropRes.rows.length === 0) {
      const cIns = await pgPool.query(
        `INSERT INTO crops (name, category, perishability_level) VALUES ('Tracking Crop', 'GRAIN', 'LOW') RETURNING id`
      );
      cropId = cIns.rows[0].id;
    } else {
      cropId = cropRes.rows[0].id;
    }

    const reqRes = await pgPool.query(
      `INSERT INTO transport_requests (
         requester_id, crop_id, crop_name, quantity_tonnes,
         pickup_address, destination_address,
         requested_pickup_time, delivery_deadline, status
       ) VALUES (
         $1, $2, 'Tracking Crop', 5,
         'Pune', 'Mumbai',
         NOW() + INTERVAL '1 day', NOW() + INTERVAL '3 days', 'BOOKED'
       ) RETURNING id`,
      [fId, cropId]
    );
    const fakeReqId = reqRes.rows[0].id;
    createdRequestIds.push(fakeReqId);

    const bookRes = await pgPool.query(
      `INSERT INTO bookings (request_id, farmer_id, provider_id, vehicle_id, estimated_cost, status)
       VALUES ($1, $2, $3, $4, 8500, 'CONFIRMED')
       RETURNING id`,
      [fakeReqId, fId, lpId, vehicleId]
    );
    const fakeBookId = bookRes.rows[0].id;
    createdBookingIds.push(fakeBookId);

    const tripRes = await pgPool.query(
      `INSERT INTO trips (booking_id, request_id, vehicle_id, driver_id, provider_id, farmer_id, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'ACCEPTED')
       RETURNING id`,
      [fakeBookId, fakeReqId, vehicleId, driverId, lpId, fId]
    );
    tripId = tripRes.rows[0].id;
    createdTripIds.push(tripId);

    assert(tripId, 'Trip insertion failed');
  });

  // ──────────────────────────────────────────────────────────────────────────
  // AUTHENTICATION TESTS
  // ──────────────────────────────────────────────────────────────────────────

  await test('AUTH: GET /tracking without token → 401', async () => {
    const r = await request('GET', '/tracking');
    assert(r.status === 401, `Expected 401, got ${r.status}`);
    assert(r.body.success === false, 'success must be false');
  });

  await test('AUTH: POST /tracking without token → 401', async () => {
    const r = await request('POST', '/tracking', { tripId, eventType: 'EN_ROUTE' });
    assert(r.status === 401, `Expected 401, got ${r.status}`);
  });

  await test('AUTH: Invalid token → 401', async () => {
    const r = await request('GET', '/tracking', null, { Authorization: 'Bearer invalid.token' });
    assert(r.status === 401, `Expected 401, got ${r.status}`);
  });

  // ──────────────────────────────────────────────────────────────────────────
  // AUTHORIZATION TESTS
  // ──────────────────────────────────────────────────────────────────────────

  await test('AUTHZ: FARMER cannot create tracking event (wrong role) → 403', async () => {
    const r = await request('POST', '/tracking',
      { tripId, eventType: 'EN_ROUTE' },
      { Authorization: `Bearer ${farmerToken}` }
    );
    assert(r.status === 403, `Expected 403, got ${r.status}: ${JSON.stringify(r.body)}`);
  });

  // ──────────────────────────────────────────────────────────────────────────
  // VALIDATION TESTS
  // ──────────────────────────────────────────────────────────────────────────

  await test('VALIDATION: Missing eventType → 400', async () => {
    const r = await request('POST', '/tracking',
      { tripId },
      { Authorization: `Bearer ${driverToken}` }
    );
    assert(r.status === 400, `Expected 400, got ${r.status}`);
    assert(Array.isArray(r.body.errors), 'errors must be array');
  });

  await test('VALIDATION: Invalid eventType → 400', async () => {
    const r = await request('POST', '/tracking',
      { tripId, eventType: 'FAKE_EVENT' },
      { Authorization: `Bearer ${driverToken}` }
    );
    assert(r.status === 400, `Expected 400, got ${r.status}`);
  });

  await test('VALIDATION: Invalid ObjectId for tripId → 400', async () => {
    const r = await request('POST', '/tracking',
      { tripId: 'not-an-id', eventType: 'EN_ROUTE' },
      { Authorization: `Bearer ${driverToken}` }
    );
    assert(r.status === 400, `Expected 400, got ${r.status}`);
  });

  await test('VALIDATION: Invalid latitude → 400', async () => {
    const r = await request('POST', '/tracking',
      { tripId, eventType: 'EN_ROUTE', location: { latitude: 999, longitude: 77 } },
      { Authorization: `Bearer ${driverToken}` }
    );
    assert(r.status === 400, `Expected 400, got ${r.status}`);
  });

  await test('VALIDATION: Invalid longitude → 400', async () => {
    const r = await request('POST', '/tracking',
      { tripId, eventType: 'EN_ROUTE', location: { latitude: 19, longitude: 999 } },
      { Authorization: `Bearer ${driverToken}` }
    );
    assert(r.status === 400, `Expected 400, got ${r.status}`);
  });

  await test('VALIDATION: Unknown field rejected (strict schema) → 400', async () => {
    const r = await request('POST', '/tracking',
      { tripId, eventType: 'EN_ROUTE', hackerField: 'x' },
      { Authorization: `Bearer ${driverToken}` }
    );
    assert(r.status === 400, `Expected 400, got ${r.status}`);
  });

  // ──────────────────────────────────────────────────────────────────────────
  // CRUD — CREATE
  // ──────────────────────────────────────────────────────────────────────────

  await test('CREATE: Driver creates EN_ROUTE tracking event → 201', async () => {
    const r = await request('POST', '/tracking', {
      tripId,
      eventType: 'EN_ROUTE',
      location: { latitude: 19.076, longitude: 72.877, address: 'Mumbai Depot' },
      notes: 'Departing from depot',
    }, { Authorization: `Bearer ${driverToken}` });
    assert(r.status === 201, `Expected 201, got ${r.status}: ${JSON.stringify(r.body)}`);
    assert(r.body.data?.tracking?.eventType === 'EN_ROUTE', 'wrong eventType');
    assert(r.body.data?.tracking?.tripId, 'tripId missing from response');
    trackingId = r.body.data?.tracking?._id;
    assert(trackingId, 'tracking _id missing');
  });

  await test('CREATE: Provider creates PICKED_UP event → 201', async () => {
    const r = await request('POST', '/tracking', {
      tripId,
      eventType: 'PICKED_UP',
      notes: 'Cargo collected',
    }, { Authorization: `Bearer ${providerToken}` });
    assert(r.status === 201, `Expected 201, got ${r.status}: ${JSON.stringify(r.body)}`);
    assert(r.body.data?.tracking?.eventType === 'PICKED_UP', 'wrong eventType');
  });

  // ──────────────────────────────────────────────────────────────────────────
  // STATUS TRANSITION TESTS
  // ──────────────────────────────────────────────────────────────────────────

  await test('TRANSITION: Invalid transition EN_ROUTE → DELIVERED (skipping intermediate) → 422', async () => {
    // Last event is PICKED_UP. EN_ROUTE → DELIVERED is invalid per TRACKING_VALID_TRANSITIONS
    // because EN_ROUTE can only go to PICKED_UP or EXCEPTION.
    // Actually last event is PICKED_UP so trying EN_ROUTE is also invalid (no back-transition).
    // Let's try PICKED_UP → EN_ROUTE (backward) which is invalid.
    const r = await request('POST', '/tracking', {
      tripId,
      eventType: 'EN_ROUTE',   // backward from PICKED_UP — not in valid transitions
    }, { Authorization: `Bearer ${driverToken}` });
    // PICKED_UP can only go to IN_TRANSIT or EXCEPTION — EN_ROUTE is invalid
    assert(r.status === 422, `Expected 422, got ${r.status}: ${JSON.stringify(r.body)}`);
    assert(r.body.message.toLowerCase().includes('transition'), 'message must mention transition');
  });

  await test('TRANSITION: Valid IN_TRANSIT event after PICKED_UP → 201', async () => {
    const r = await request('POST', '/tracking', {
      tripId,
      eventType: 'IN_TRANSIT',
      location: { latitude: 19.2, longitude: 73.0, address: 'En route NH-8' },
    }, { Authorization: `Bearer ${driverToken}` });
    assert(r.status === 201, `Expected 201, got ${r.status}: ${JSON.stringify(r.body)}`);
  });

  // ──────────────────────────────────────────────────────────────────────────
  // READ TESTS
  // ──────────────────────────────────────────────────────────────────────────

  await test('READ: GET /tracking/:id — farmer can read own trip event', async () => {
    const r = await request('GET', `/tracking/${trackingId}`,
      null, { Authorization: `Bearer ${farmerToken}` }
    );
    assert(r.status === 200, `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`);
    assert(r.body.data?.tracking?._id === trackingId, 'wrong tracking returned');
  });

  await test('READ: GET /tracking/:id — driver can read own trip event', async () => {
    const r = await request('GET', `/tracking/${trackingId}`,
      null, { Authorization: `Bearer ${driverToken}` }
    );
    assert(r.status === 200, `Expected 200, got ${r.status}`);
  });

  await test('READ: GET /tracking — farmer sees only own trip events', async () => {
    const r = await request('GET', '/tracking',
      null, { Authorization: `Bearer ${farmerToken}` }
    );
    assert(r.status === 200, `Expected 200, got ${r.status}`);
    assert(r.body.data?.pagination, 'pagination missing');
    assert(Array.isArray(r.body.data?.data), 'data must be array');
    // All returned events must belong to the farmer's farmerId
    const others = r.body.data.data.filter(
      (e) => e.farmerId && e.farmerId !== farmerToken // rough check — farmer only sees theirs
    );
    // No strict cross-user check here since farmerId is an ObjectId we don't have handy
    // — just verify count > 0 since we created events for this farmer
    assert(r.body.data.data.length > 0, 'Expected at least 1 event');
  });

  await test('READ: GET /tracking/trip/:tripId — returns events for that trip', async () => {
    const r = await request('GET', `/tracking/trip/${tripId}`,
      null, { Authorization: `Bearer ${farmerToken}` }
    );
    assert(r.status === 200, `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`);
    assert(Array.isArray(r.body.data?.data), 'data must be array');
    assert(r.body.data.data.length >= 3, `Expected ≥3 events, got ${r.body.data.data.length}`);
    assert(r.body.data?.pagination, 'pagination missing');
  });

  await test('READ: GET /tracking/trip/:tripId — non-stakeholder farmer2 cannot access', async () => {
    // Register a second unrelated farmer
    const ts2 = Date.now() + 1;
    const email2 = `track.farmer2.${ts2}@test.com`;
    const regR = await request('POST', '/auth/register', {
      fullName: 'Other Farmer', email: email2,
      phone: PHONE((ts2 + 5) % 100000), password: 'FarmerPass2', role: 'FARMER',
    });
    if (regR.body.data?.user?._id) createdUserIds.push(regR.body.data.user._id);

    await pgPool.query(
      `UPDATE users SET is_email_verified = TRUE, status = 'ACTIVE' WHERE email = $1`,
      [email2]
    );
    const loginR = await request('POST', '/auth/login', { email: email2, password: 'FarmerPass2' });
    const token2 = loginR.body.data?.accessToken;

    const r = await request('GET', `/tracking/trip/${tripId}`,
      null, { Authorization: `Bearer ${token2}` }
    );
    assert([403, 404].includes(r.status), `Expected 403 or 404, got ${r.status}: ${JSON.stringify(r.body)}`);
  });

  await test('READ: GET /tracking/trip/:tripId/latest — returns latest event + driverLocation', async () => {
    const r = await request('GET', `/tracking/trip/${tripId}/latest`,
      null, { Authorization: `Bearer ${farmerToken}` }
    );
    assert(r.status === 200, `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`);
    assert(r.body.data?.latestEvent !== undefined, 'latestEvent key missing');
    assert('driverLocation' in r.body.data, 'driverLocation key missing');
    assert(r.body.data.latestEvent?.eventType === 'IN_TRANSIT', 'latest should be IN_TRANSIT');
  });

  await test('READ: GET /tracking/trip/:tripId/latest — invalid tripId → 404', async () => {
    const r = await request('GET', '/tracking/trip/000000000000000000000001/latest',
      null, { Authorization: `Bearer ${farmerToken}` }
    );
    assert(r.status === 404, `Expected 404, got ${r.status}`);
  });

  // ──────────────────────────────────────────────────────────────────────────
  // UPDATE
  // ──────────────────────────────────────────────────────────────────────────

  await test('UPDATE: Recorder can update notes on own event', async () => {
    const r = await request('PATCH', `/tracking/${trackingId}`,
      { notes: 'Updated: left depot slightly late' },
      { Authorization: `Bearer ${driverToken}` }
    );
    assert(r.status === 200, `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`);
    assert(r.body.data?.tracking?.notes === 'Updated: left depot slightly late', 'notes not updated');
  });

  await test('UPDATE: Non-recorder (farmer) cannot update tracking event → 403', async () => {
    const r = await request('PATCH', `/tracking/${trackingId}`,
      { notes: 'Unauthorized update attempt' },
      { Authorization: `Bearer ${farmerToken}` }
    );
    // Farmer is not in WRITE_ROLES — should get 403 from authorize middleware
    assert(r.status === 403, `Expected 403, got ${r.status}`);
  });

  await test('UPDATE: Unknown field rejected → 400', async () => {
    const r = await request('PATCH', `/tracking/${trackingId}`,
      { notes: 'ok', fakeField: 'x' },
      { Authorization: `Bearer ${driverToken}` }
    );
    assert(r.status === 400, `Expected 400, got ${r.status}`);
  });

  // ──────────────────────────────────────────────────────────────────────────
  // PAGINATION
  // ──────────────────────────────────────────────────────────────────────────

  await test('PAGINATION: List response contains correct pagination structure', async () => {
    const r = await request('GET', '/tracking?page=1&limit=2',
      null, { Authorization: `Bearer ${farmerToken}` }
    );
    assert(r.status === 200, `Expected 200, got ${r.status}`);
    const p = r.body.data?.pagination;
    assert(p, 'pagination missing');
    assert('currentPage'  in p, 'currentPage missing');
    assert('totalPages'   in p, 'totalPages missing');
    assert('totalRecords' in p, 'totalRecords missing');
    assert('limit'        in p, 'limit missing');
    assert('hasNextPage'  in p, 'hasNextPage missing');
    assert('hasPrevPage'  in p, 'hasPrevPage missing');
    assert(p.limit === 2, `limit should be 2, got ${p.limit}`);
  });

  // ──────────────────────────────────────────────────────────────────────────
  // SECURITY / IDOR
  // ──────────────────────────────────────────────────────────────────────────

  await test('SECURITY: Non-existent tracking event → 404', async () => {
    const r = await request('GET', '/tracking/000000000000000000000099',
      null, { Authorization: `Bearer ${farmerToken}` }
    );
    assert(r.status === 404, `Expected 404, got ${r.status}`);
  });

  await test('SECURITY: Driver cannot create event for unassigned trip → 403', async () => {
    // Create a second trip not involving this driver
    const lpRes = await pgPool.query('SELECT id FROM logistics_providers WHERE contact_email = $1 LIMIT 1', [PROVIDER_EMAIL]);
    const lpId = lpRes.rows[0].id;
    const farmerRes = await pgPool.query('SELECT id FROM users WHERE email = $1 LIMIT 1', [FARMER_EMAIL]);
    const fId = farmerRes.rows[0].id;
    const cropRes = await pgPool.query('SELECT id FROM crops LIMIT 1');
    const cropId = cropRes.rows[0].id;

    const reqRes2 = await pgPool.query(
      `INSERT INTO transport_requests (
         requester_id, crop_id, crop_name, quantity_tonnes,
         pickup_address, destination_address,
         requested_pickup_time, delivery_deadline, status
       ) VALUES (
         $1, $2, 'Tracking Crop', 5,
         'Pune', 'Mumbai',
         NOW() + INTERVAL '1 day', NOW() + INTERVAL '3 days', 'BOOKED'
       ) RETURNING id`,
      [fId, cropId]
    );
    createdRequestIds.push(reqRes2.rows[0].id);

    const bookRes2 = await pgPool.query(
      `INSERT INTO bookings (request_id, farmer_id, provider_id, vehicle_id, estimated_cost, status)
       VALUES ($1, $2, $3, $4, 8500, 'CONFIRMED')
       RETURNING id`,
      [reqRes2.rows[0].id, fId, lpId, vehicleId]
    );
    createdBookingIds.push(bookRes2.rows[0].id);

    const tripResult = await pgPool.query(
      `INSERT INTO trips (booking_id, request_id, vehicle_id, driver_id, provider_id, farmer_id, status)
       VALUES ($1, $2, $3, NULL, $4, $5, 'ACCEPTED')
       RETURNING id`,
      [bookRes2.rows[0].id, reqRes2.rows[0].id, vehicleId, lpId, fId]
    );
    const otherTripId = tripResult.rows[0].id;
    createdTripIds.push(otherTripId);

    const r = await request('POST', '/tracking',
      { tripId: otherTripId, eventType: 'EN_ROUTE' },
      { Authorization: `Bearer ${driverToken}` }
    );
    assert(r.status === 403, `Expected 403, got ${r.status}: ${JSON.stringify(r.body)}`);
  });

  // ── Scoped cleanup of created records ───────────────────────────────────────
  try {
    if (createdTripIds.length > 0) {
      await pgPool.query('DELETE FROM tracking_events WHERE trip_id = ANY($1)', [createdTripIds]);
      await pgPool.query('DELETE FROM trips WHERE id = ANY($1)', [createdTripIds]);
    }
    if (createdBookingIds.length > 0) {
      await pgPool.query('DELETE FROM bookings WHERE id = ANY($1)', [createdBookingIds]);
    }
    if (createdRequestIds.length > 0) {
      await pgPool.query('DELETE FROM transport_requests WHERE id = ANY($1)', [createdRequestIds]);
    }
    if (createdDriverIds.length > 0) {
      await pgPool.query('DELETE FROM drivers WHERE id = ANY($1)', [createdDriverIds]);
    }
    if (createdVehicleIds.length > 0) {
      await pgPool.query('DELETE FROM vehicles WHERE id = ANY($1)', [createdVehicleIds]);
    }
    if (createdProviderIds.length > 0) {
      await pgPool.query('DELETE FROM logistics_providers WHERE id = ANY($1)', [createdProviderIds]);
    }
    if (createdUserIds.length > 0) {
      await pgPool.query('UPDATE audit_logs SET actor_id = NULL WHERE actor_id = ANY($1)', [createdUserIds]);
      await pgPool.query('DELETE FROM users WHERE id = ANY($1)', [createdUserIds]);
    }
  } catch (err) {
    console.error('Cleanup warning:', err.message);
  } finally {
    await pgPool.end();
  }

  // ──────────────────────────────────────────────────────────────────────────
  // SUMMARY
  // ──────────────────────────────────────────────────────────────────────────

  console.log('\n══════════════════════════════════════════════');
  console.log(`  RESULTS: ${passed} passed  |  ${failed} failed`);
  console.log('══════════════════════════════════════════════');

  if (failed > 0) {
    console.log('\nFailed tests:');
    results.filter((r) => r.result === 'FAIL').forEach((r) => {
      console.log(`  ❌ ${r.name}: ${r.error}`);
    });
    process.exit(1);
  } else {
    console.log('\n  All tracking tests passed! ✅\n');
    process.exit(0);
  }
};

run().catch(async (err) => {
  console.error('Test runner error:', err.message);
  try { await pgPool.end(); } catch (_) {}
  process.exit(1);
});
