'use strict';
/**
 * Invoice + Analytics verification test.
 * Run against a server started with NODE_ENV=test.
 * Uses PostgreSQL authoritative repository & database connection.
 */
const http   = require('http');
const bcrypt = require('bcryptjs');
const { pgPool } = require('../src/config/postgres');

const BASE  = 'http://localhost:5000/api/v1';
let passed = 0, failed = 0;

const req = (method, path, body, headers = {}) => new Promise((res, rej) => {
  const url  = new URL(`${BASE}${path}`);
  const data = body ? JSON.stringify(body) : null;
  const r = http.request({
    hostname: url.hostname, port: url.port || 80,
    path: url.pathname + url.search, method,
    headers: { 'Content-Type': 'application/json',
      ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}), ...headers },
  }, (resp) => {
    let d = ''; resp.on('data', c => d += c);
    resp.on('end', () => { try { res({ status: resp.statusCode, body: JSON.parse(d) }); } catch { res({ status: resp.statusCode, body: d }); } });
  });
  r.on('error', rej);
  if (data) r.write(data);
  r.end();
});

const test = async (name, fn) => {
  try { await fn(); console.log(`  ✅  ${name}`); passed++; }
  catch (e) { console.log(`  ❌  ${name}: ${e.message}`); failed++; }
};
const assert = (c, m) => { if (!c) throw new Error(m); };

const ts = Date.now();
const ADMIN_EMAIL    = `inv.admin.${ts}@test.com`;
const ADMIN_PASS     = 'Admin@1234';
const FARMER_EMAIL   = `inv.farmer.${ts}@test.com`;
const PROVIDER_EMAIL = `inv.provider.${ts}@test.com`;
const FARMER2_EMAIL  = `inv.farmer2.${ts}@test.com`;
const phone = (n) => `9${String(700000000 + n).slice(0,9)}`;

let adminToken = '', farmerToken = '', providerToken = '';
let tripId = '', invoiceId = '', bookingId = '', requestId = '', vehicleId = '', lpId = '', farmerId = '';
const createdUserIds = [];

(async () => {
  console.log('\n===== Invoice + Analytics Tests =====\n');

  // Seed dedicated admin in PostgreSQL
  await test('Seed test admin in PostgreSQL', async () => {
    const saltRounds = parseInt(process.env.BCRYPT_SALT_ROUNDS, 10) || 4;
    const adminHash = await bcrypt.hash(ADMIN_PASS, saltRounds);
    const { rows } = await pgPool.query(
      `INSERT INTO users (full_name, email, phone, password_hash, role, status, is_email_verified)
       VALUES ('Test Admin', $1, $2, $3, 'ADMIN', 'ACTIVE', TRUE)
       RETURNING id`,
      [ADMIN_EMAIL, phone(ts % 100000), adminHash]
    );
    assert(rows[0]?.id, 'failed to seed admin');
    createdUserIds.push(rows[0].id);
  });

  // Login as admin
  await test('Admin login', async () => {
    const r = await req('POST', '/auth/login', { email: ADMIN_EMAIL, password: ADMIN_PASS });
    assert(r.status === 200, `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`);
    adminToken = r.body.data.accessToken;
  });

  // Register farmer + provider
  await test('Register farmer', async () => {
    const r = await req('POST', '/auth/register', { fullName:'Inv Farmer', email:FARMER_EMAIL, phone:phone((ts+1)%100000), password:'FarmerPass1', role:'FARMER' });
    assert(r.status === 201, `${r.status}`);
    if (r.body.data?.user?._id) createdUserIds.push(r.body.data.user._id);
  });
  await test('Register provider', async () => {
    const r = await req('POST', '/auth/register', { fullName:'Inv Provider', email:PROVIDER_EMAIL, phone:phone((ts+2)%100000), password:'ProviderPass1', role:'LOGISTICS_PROVIDER' });
    assert(r.status === 201, `${r.status}`);
    if (r.body.data?.user?._id) createdUserIds.push(r.body.data.user._id);
  });

  // Activate both in PostgreSQL
  await test('Activate users via DB', async () => {
    await pgPool.query(
      `UPDATE users SET is_email_verified = TRUE, status = 'ACTIVE' WHERE email = ANY($1)`,
      [[FARMER_EMAIL, PROVIDER_EMAIL]]
    );
  });

  await test('Login farmer', async () => {
    const r = await req('POST', '/auth/login', { email: FARMER_EMAIL, password: 'FarmerPass1' });
    assert(r.status === 200, `${r.status}`); farmerToken = r.body.data.accessToken;
  });
  await test('Login provider', async () => {
    const r = await req('POST', '/auth/login', { email: PROVIDER_EMAIL, password: 'ProviderPass1' });
    assert(r.status === 200, `${r.status}`); providerToken = r.body.data.accessToken;
  });

  // Build provider profile + verify + create trip fixture in PostgreSQL
  await test('Create provider profile', async () => {
    const r = await req('POST', '/logistics-providers', {
      providerType:'FLEET_OPERATOR', companyName:`InvCo ${ts}`, ownerName:'Inv Owner',
      contactEmail: PROVIDER_EMAIL, contactPhone: phone((ts+3)%100000), serviceZones:['Pune'],
    }, { Authorization: `Bearer ${providerToken}` });
    assert(r.status === 201, `${r.status}: ${JSON.stringify(r.body)}`);
  });

  await test('Create vehicle + verify provider via DB, then create DELIVERED trip fixture', async () => {
    await pgPool.query(
      `UPDATE logistics_providers SET verification_status = 'VERIFIED', is_active = TRUE WHERE contact_email = $1`,
      [PROVIDER_EMAIL]
    );
    const lpRes = await pgPool.query(
      `SELECT id FROM logistics_providers WHERE contact_email = $1 LIMIT 1`,
      [PROVIDER_EMAIL]
    );
    lpId = lpRes.rows[0].id;

    const farmerRes = await pgPool.query(
      `SELECT id FROM users WHERE email = $1 LIMIT 1`,
      [FARMER_EMAIL]
    );
    farmerId = farmerRes.rows[0].id;

    // Ensure crop exists
    let cropRes = await pgPool.query(`SELECT id FROM crops LIMIT 1`);
    let cropId;
    if (cropRes.rows.length === 0) {
      cropRes = await pgPool.query(
        `INSERT INTO crops (name, category, perishability_level)
         VALUES ('Wheat', 'GRAIN', 'LOW') RETURNING id`
      );
    }
    cropId = cropRes.rows[0].id;

    const vehRes = await pgPool.query(
      `INSERT INTO vehicles (
         provider_id, vehicle_type, make, model_name, year,
         registration_number, capacity_weight_tons, status
       ) VALUES ($1, 'TRUCK', 'Tata', 'Prima', 2022, $2, 10, 'AVAILABLE')
       RETURNING id`,
      [lpId, `MH-12-IN-${ts % 10000}`]
    );
    vehicleId = vehRes.rows[0].id;

    const reqRes = await pgPool.query(
      `INSERT INTO transport_requests (
         requester_id, crop_id, crop_name, quantity_tonnes,
         pickup_address, destination_address,
         requested_pickup_time, delivery_deadline, status
       ) VALUES (
         $1, $2, 'Wheat', 5,
         'Pune Farm, Maharashtra', 'Mumbai APMC Market, Maharashtra',
         NOW() + INTERVAL '1 day', NOW() + INTERVAL '3 days', 'BOOKED'
       ) RETURNING id`,
      [farmerId, cropId]
    );
    requestId = reqRes.rows[0].id;

    const bookRes = await pgPool.query(
      `INSERT INTO bookings (request_id, farmer_id, provider_id, vehicle_id, estimated_cost, status)
       VALUES ($1, $2, $3, $4, 8500, 'CONFIRMED')
       RETURNING id`,
      [requestId, farmerId, lpId, vehicleId]
    );
    bookingId = bookRes.rows[0].id;

    const tripRes = await pgPool.query(
      `INSERT INTO trips (booking_id, request_id, vehicle_id, provider_id, farmer_id, status, delivered_at)
       VALUES ($1, $2, $3, $4, $5, 'DELIVERED', NOW())
       RETURNING id`,
      [bookingId, requestId, vehicleId, lpId, farmerId]
    );
    tripId = tripRes.rows[0].id;
    assert(tripId, 'no tripId');
  });

  // ── Invoice tests ───────────────────────────────────────────────────────────

  await test('AUTH: POST /invoices without token → 401', async () => {
    const r = await req('POST', '/invoices', { tripId, lineItems:[{description:'Transport',quantity:1,unitPrice:5000}] });
    assert(r.status === 401, `Expected 401, got ${r.status}`);
  });

  await test('AUTHZ: Farmer cannot create invoice → 403', async () => {
    const r = await req('POST', '/invoices', { tripId, lineItems:[{description:'Transport',quantity:1,unitPrice:5000}] }, { Authorization: `Bearer ${farmerToken}` });
    assert(r.status === 403, `Expected 403, got ${r.status}: ${JSON.stringify(r.body)}`);
  });

  await test('VALIDATION: Missing lineItems → 400', async () => {
    const r = await req('POST', '/invoices', { tripId }, { Authorization: `Bearer ${providerToken}` });
    assert(r.status === 400, `Expected 400, got ${r.status}`);
  });

  await test('CREATE: Provider creates invoice for DELIVERED trip → 201', async () => {
    const r = await req('POST', '/invoices', {
      tripId,
      lineItems: [
        { description: 'Transportation charge', quantity: 1, unitPrice: 8000 },
        { description: 'Fuel surcharge',        quantity: 1, unitPrice: 500  },
      ],
      taxRate: 18,
      notes: 'Payment due in 15 days',
      dueDate: new Date(Date.now() + 15 * 86400000).toISOString(),
    }, { Authorization: `Bearer ${providerToken}` });
    assert(r.status === 201, `Expected 201, got ${r.status}: ${JSON.stringify(r.body)}`);
    const inv = r.body.data.invoice;
    assert(inv._id || inv.id, 'no _id');
    assert(inv.invoiceNumber, 'no invoiceNumber');
    // Verify totals: subtotal=8500, tax=18%→1530, total=10030
    assert(inv.subtotal    === 8500,  `subtotal wrong: ${inv.subtotal}`);
    assert(inv.taxAmount   === 1530,  `taxAmount wrong: ${inv.taxAmount}`);
    assert(inv.totalAmount === 10030, `totalAmount wrong: ${inv.totalAmount}`);
    assert(inv.status === 'DRAFT', `status should be DRAFT, got ${inv.status}`);
    invoiceId = inv._id || inv.id;
  });

  await test('CONFLICT: Duplicate invoice for same trip → 409', async () => {
    const r = await req('POST', '/invoices', {
      tripId, lineItems:[{description:'Duplicate',quantity:1,unitPrice:1000}],
    }, { Authorization: `Bearer ${providerToken}` });
    assert(r.status === 409, `Expected 409, got ${r.status}`);
  });

  await test('GET: Provider reads own invoice → 200', async () => {
    const r = await req('GET', `/invoices/${invoiceId}`, null, { Authorization: `Bearer ${providerToken}` });
    assert(r.status === 200, `Expected 200, got ${r.status}`);
  });

  await test('GET: Farmer reads invoice for their trip → 200', async () => {
    const r = await req('GET', `/invoices/${invoiceId}`, null, { Authorization: `Bearer ${farmerToken}` });
    assert(r.status === 200, `Expected 200, got ${r.status}`);
  });

  await test('TRANSITION: Issue invoice DRAFT → ISSUED → 200', async () => {
    const r = await req('PATCH', `/invoices/${invoiceId}/status`, { status: 'ISSUED' }, { Authorization: `Bearer ${providerToken}` });
    assert(r.status === 200, `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`);
    assert(r.body.data.invoice.status === 'ISSUED', `expected ISSUED, got ${r.body.data.invoice.status}`);
  });

  await test('TRANSITION: Invalid ISSUED → DRAFT → 400 (DRAFT not a valid target status)', async () => {
    const r = await req('PATCH', `/invoices/${invoiceId}/status`, { status: 'DRAFT' }, { Authorization: `Bearer ${providerToken}` });
    assert(r.status === 400, `Expected 400, got ${r.status}`);
  });

  await test('TRANSITION: Mark invoice PAID (by farmer) → 200', async () => {
    const r = await req('PATCH', `/invoices/${invoiceId}/status`, { status: 'PAID' }, { Authorization: `Bearer ${farmerToken}` });
    assert(r.status === 200, `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`);
    assert(r.body.data.invoice.status === 'PAID', `expected PAID`);
    assert(r.body.data.invoice.paidAt, 'paidAt missing');
  });

  await test('LIST: Farmer sees own invoices → 200 with pagination', async () => {
    const r = await req('GET', '/invoices', null, { Authorization: `Bearer ${farmerToken}` });
    assert(r.status === 200, `Expected 200, got ${r.status}`);
    assert(r.body.data.pagination, 'pagination missing');
    assert(r.body.data.data.length > 0, 'expected at least 1 invoice');
  });

  await test('POD: Provider uploads proof of delivery → 200', async () => {
    const r = await req('POST', `/invoices/${invoiceId}/pod`,
      { podUrl: 'https://storage.example.com/pod/receipt.pdf' },
      { Authorization: `Bearer ${providerToken}` }
    );
    assert(r.status === 200, `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`);
    assert(r.body.data.invoice.podUrl, 'podUrl missing');
  });

  await test('SECURITY: Unrelated user cannot access invoice → 403/404', async () => {
    const regRes = await req('POST', '/auth/register', {
      fullName:'Other', email:FARMER2_EMAIL, phone:phone((ts+4)%100000), password:'FarmerPass1', role:'FARMER'
    });
    if (regRes.body.data?.user?._id) createdUserIds.push(regRes.body.data.user._id);
    await pgPool.query(
      `UPDATE users SET is_email_verified = TRUE, status = 'ACTIVE' WHERE email = $1`,
      [FARMER2_EMAIL]
    );
    const loginR = await req('POST', '/auth/login', { email:FARMER2_EMAIL, password:'FarmerPass1' });
    const tok2 = loginR.body.data?.accessToken;
    const r = await req('GET', `/invoices/${invoiceId}`, null, { Authorization: `Bearer ${tok2}` });
    assert([403, 404].includes(r.status), `Expected 403/404, got ${r.status}`);
  });

  // ── Analytics tests ─────────────────────────────────────────────────────────

  await test('AUTH: GET /admin/analytics/summary without token → 401', async () => {
    const r = await req('GET', '/admin/analytics/summary');
    assert(r.status === 401, `Expected 401, got ${r.status}`);
  });

  await test('AUTHZ: Farmer cannot access analytics → 403', async () => {
    const r = await req('GET', '/admin/analytics/summary', null, { Authorization: `Bearer ${farmerToken}` });
    assert(r.status === 403, `Expected 403, got ${r.status}`);
  });

  await test('Admin gets analytics summary → 200 with correct shape', async () => {
    const r = await req('GET', '/admin/analytics/summary', null, { Authorization: `Bearer ${adminToken}` });
    assert(r.status === 200, `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`);
    const d = r.body.data.summary;
    assert(d.users,       'users missing');
    assert(d.operations,  'operations missing');
    assert(d.financials,  'financials missing');
    assert(typeof d.financials.totalBilled  === 'number', 'totalBilled not a number');
    assert(typeof d.financials.totalPaid    === 'number', 'totalPaid not a number');
    assert(typeof d.financials.invoiceCount === 'number', 'invoiceCount not a number');
  });

  await test('Analytics with date range filter → 200', async () => {
    const from = new Date(Date.now() - 7 * 86400000).toISOString();
    const to   = new Date().toISOString();
    const r = await req('GET', `/admin/analytics/summary?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, null, { Authorization: `Bearer ${adminToken}` });
    assert(r.status === 200, `Expected 200, got ${r.status}`);
    assert(r.body.data.summary.range.from, 'range.from missing');
    assert(r.body.data.summary.range.to,   'range.to missing');
  });

  await test('Analytics invalid date → 400', async () => {
    const r = await req('GET', '/admin/analytics/summary?from=notadate', null, { Authorization: `Bearer ${adminToken}` });
    assert(r.status === 400, `Expected 400, got ${r.status}`);
  });

  // ── Scoped cleanup of created records ───────────────────────────────────────
  try {
    if (invoiceId) await pgPool.query('DELETE FROM invoices WHERE id = $1', [invoiceId]);
    if (tripId) await pgPool.query('DELETE FROM trips WHERE id = $1', [tripId]);
    if (bookingId) await pgPool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
    if (requestId) await pgPool.query('DELETE FROM transport_requests WHERE id = $1', [requestId]);
    if (vehicleId) await pgPool.query('DELETE FROM vehicles WHERE id = $1', [vehicleId]);
    if (lpId) await pgPool.query('DELETE FROM logistics_providers WHERE id = $1', [lpId]);
    if (createdUserIds.length > 0) {
      await pgPool.query('UPDATE audit_logs SET actor_id = NULL WHERE actor_id = ANY($1)', [createdUserIds]);
      await pgPool.query('DELETE FROM users WHERE id = ANY($1)', [createdUserIds]);
    }
  } catch (err) {
    console.error('Cleanup warning:', err.message);
  } finally {
    await pgPool.end();
  }

  // ── Summary ─────────────────────────────────────────────────────────────────
  console.log(`\n══════════════════════════════════════════════`);
  console.log(`  RESULTS: ${passed} passed  |  ${failed} failed`);
  console.log(`══════════════════════════════════════════════`);
  if (failed > 0) {
    process.exit(1);
  } else {
    console.log('\n  All invoice + analytics tests passed! ✅\n');
    process.exit(0);
  }
})().catch(async (e) => {
  console.error(e);
  try { await pgPool.end(); } catch (_) {}
  process.exit(1);
});

