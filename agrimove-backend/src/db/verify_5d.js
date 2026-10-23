'use strict';
/**
 * Step 5D verification — Crop / Provider / Driver PostgreSQL migration.
 *
 * Uses the shared app PG pool (src/config/postgres.js) — no extra credentials.
 * User creation order:
 *   1. Register as registerable role (FARMER/LP/DRIVER)
 *   2. Activate + set correct role in PG
 *   3. Re-login to get JWT that reflects the updated role
 * Provider creation order:
 *   1. Create LP profile (PENDING)
 *   2. Admin approves → VERIFIED
 *   3. Only then create driver (requires VERIFIED provider)
 */
require('dotenv').config();

const http      = require('http');
const { pgPool } = require('../config/postgres');

const PORT = parseInt(process.env.PORT || '5000', 10);

let failures = 0;
const pass = (msg) => console.log(`  ✓ ${msg}`);
const fail = (msg) => { console.error(`  ✗ FAIL: ${msg}`); failures++; };

// ── HTTP helper ───────────────────────────────────────────────────────────────
const apiReq = (method, path, body, token) => new Promise((resolve, reject) => {
  const data = body ? JSON.stringify(body) : null;
  const opts = {
    hostname: 'localhost', port: PORT,
    path: `/api/v1${path}`, method,
    headers: {
      'Content-Type':   'application/json',
      ...(data  ? { 'Content-Length': Buffer.byteLength(data) } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  };
  const r = http.request(opts, (res) => {
    let raw = '';
    res.on('data', c => raw += c);
    res.on('end', () => {
      try { resolve({ status: res.statusCode, body: JSON.parse(raw) }); }
      catch { resolve({ status: res.statusCode, body: raw }); }
    });
  });
  r.on('error', reject);
  if (data) {r.write(data);}
  r.end();
});

// ── User helpers ──────────────────────────────────────────────────────────────
const ts = () => Date.now();

/**
 * Register as a registerable role, activate + set desired PG role, re-login.
 * Returns { token, userId } with a JWT that reflects the desired role.
 */
async function createUser(email, phone, desiredRole) {
  // ADMIN/SUPER_ADMIN are not publicly registerable — register as FARMER first
  const registerRole = ['ADMIN','SUPER_ADMIN'].includes(desiredRole) ? 'FARMER' : desiredRole;

  const regRes = await apiReq('POST', '/auth/register', {
    fullName: 'Verify User', email, phone, password: 'TestPass1', role: registerRole,
  });
  if (regRes.status !== 201) {
    throw new Error(`Register failed for ${email}: ${regRes.status} ${regRes.body?.message}`);
  }

  // Activate and set desired role in PG
  await pgPool.query(
    `UPDATE users SET is_email_verified = TRUE, status = 'ACTIVE', role = $2 WHERE LOWER(email) = LOWER($1)`,
    [email, desiredRole]
  );

  // Re-login to get a JWT with the correct role
  const loginRes = await apiReq('POST', '/auth/login', { email, password: 'TestPass1' });
  if (loginRes.status !== 200) {
    throw new Error(`Login failed for ${email}: ${loginRes.status} ${loginRes.body?.message}`);
  }

  return {
    token:  loginRes.body?.data?.accessToken,
    userId: loginRes.body?.data?.user?._id,
  };
}

// ── Main ───────────────────────────────────────────────────────────────────────
async function run() {
  // Create test users once
  const adminEmail  = `adm5d.${ts()}@v.test`;
  const lpEmail     = `lp5d.${ts()}@v.test`;
  const farmerEmail = `fr5d.${ts()}@v.test`;
  const driverEmail = `dr5d.${ts()}@v.test`;

  const adminPhone  = `9${String(ts()  ).slice(-9)}`;
  const lpPhone     = `9${String(ts()+1).slice(-9)}`;
  const farmerPhone = `9${String(ts()+2).slice(-9)}`;
  const driverPhone = `9${String(ts()+3).slice(-9)}`;

  let adminToken, lpToken, farmerToken, driverToken;
  let lpUserId, driverUserId;

  try {
    ({ token: adminToken  } = await createUser(adminEmail,  adminPhone,  'ADMIN'));
    ({ token: lpToken, userId: lpUserId } = await createUser(lpEmail, lpPhone, 'LOGISTICS_PROVIDER'));
    ({ token: farmerToken } = await createUser(farmerEmail, farmerPhone, 'FARMER'));
    ({ token: driverToken, userId: driverUserId } = await createUser(driverEmail, driverPhone, 'DRIVER'));
  } catch (e) {
    fail(`User setup: ${e.message}`);
    console.error('\nCannot continue without test users.\n');
    return;
  }

  // ════════════════════════════════════════════════════════════════════════════
  console.log('\n━━ CROP ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  const cropName = `TestCrop${ts()}`;

  const c1 = await apiReq('POST', '/crops', {
    name: cropName, category: 'GRAIN', perishabilityLevel: 'LOW', requiresRefrigeration: false,
  }, adminToken);
  c1.status === 201 ? pass(`POST /crops → 201`) : fail(`POST /crops → ${c1.status}: ${c1.body?.message}`);
  const cropId = c1.body?.data?.crop?._id;
  cropId ? pass(`crop._id = ${cropId}`) : fail('no crop._id');

  if (cropId) {
    const { rows: cr } = await pgPool.query('SELECT id, name, category FROM crops WHERE id = $1', [cropId]);
    cr.length === 1           ? pass('crops PG row exists')    : fail('crops row not in PG');
    cr[0]?.name === cropName  ? pass('crops.name matches')      : fail(`crops.name: ${cr[0]?.name}`);
    cr[0]?.category === 'GRAIN' ? pass('crops.category = GRAIN') : fail(`crops.category: ${cr[0]?.category}`);
  }

  const c2 = await apiReq('GET', `/crops/${cropId || '00000000-0000-0000-0000-000000000000'}`, null, adminToken);
  c2.status === 200 ? pass('GET /crops/:id → 200') : fail(`GET /crops/:id → ${c2.status}`);

  const c3 = await apiReq('GET', '/crops', null, farmerToken);
  c3.status === 200 ? pass('GET /crops (farmer) → 200') : fail(`GET /crops → ${c3.status}`);

  if (cropId) {
    const c4 = await apiReq('PATCH', `/crops/${cropId}`, { isActive: false }, adminToken);
    c4.status === 200 ? pass('PATCH /crops/:id → 200') : fail(`PATCH /crops/:id → ${c4.status}: ${c4.body?.message}`);
    const { rows: cu } = await pgPool.query('SELECT is_active FROM crops WHERE id = $1', [cropId]);
    cu[0]?.is_active === false ? pass('crops.is_active = false in PG') : fail('crops.is_active not updated');
  }

  const c5 = await apiReq('POST', '/crops', { name: cropName, category: 'VEGETABLE', perishabilityLevel: 'MEDIUM' }, adminToken);
  c5.status === 409 ? pass('duplicate crop → 409') : fail(`duplicate crop → ${c5.status}`);

  const c6 = await apiReq('POST', '/crops', { name: `x${ts()}`, category: 'GRAIN', perishabilityLevel: 'LOW' }, farmerToken);
  c6.status === 403 ? pass('farmer cannot create crop → 403') : fail(`farmer RBAC → ${c6.status}`);

  // ════════════════════════════════════════════════════════════════════════════
  console.log('\n━━ LOGISTICS PROVIDER ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  const lp1 = await apiReq('POST', '/logistics-providers', {
    providerType: 'FLEET_OPERATOR',
    companyName:  `TestCo${ts()}`,
    ownerName:    'Test Owner',
    contactEmail: lpEmail,
    contactPhone: `9${String(ts()+10).slice(-9)}`,
    serviceZones: ['Pune','Nashik'],
  }, lpToken);
  lp1.status === 201 ? pass('POST /logistics-providers → 201') : fail(`POST /logistics-providers → ${lp1.status}: ${lp1.body?.message}`);
  const lpId = lp1.body?.data?.provider?._id;
  lpId ? pass(`provider._id = ${lpId}`) : fail('no provider._id');

  if (lpId) {
    const { rows: lr } = await pgPool.query('SELECT id, verification_status, user_id FROM logistics_providers WHERE id = $1', [lpId]);
    lr.length === 1 ? pass('logistics_providers PG row exists') : fail('providers row not in PG');
    lr[0]?.verification_status === 'PENDING' ? pass('verification_status = PENDING') : fail(`vs: ${lr[0]?.verification_status}`);
    String(lr[0]?.user_id) === String(lpUserId) ? pass('user_id FK correct') : fail(`user_id FK: ${lr[0]?.user_id} vs ${lpUserId}`);
  }

  const lp2 = await apiReq('GET', '/logistics-providers/me', null, lpToken);
  lp2.status === 200 ? pass('GET /logistics-providers/me → 200') : fail(`/me → ${lp2.status}`);

  const lp3 = await apiReq('PATCH', '/logistics-providers/me', { ownerName: 'Updated Owner' }, lpToken);
  lp3.status === 200 ? pass('PATCH /logistics-providers/me → 200') : fail(`PATCH /me → ${lp3.status}: ${lp3.body?.message}`);

  const lp4 = await apiReq('PATCH', '/logistics-providers/me/service-zones', { serviceZones: ['Mumbai','Delhi'] }, lpToken);
  lp4.status === 200 ? pass('PATCH service-zones → 200') : fail(`service-zones → ${lp4.status}`);
  if (lpId) {
    const { rows: szr } = await pgPool.query('SELECT service_zones FROM logistics_providers WHERE id = $1', [lpId]);
    JSON.stringify(szr[0]?.service_zones) === '["Mumbai","Delhi"]'
      ? pass('service_zones updated in PG')
      : fail(`service_zones: ${JSON.stringify(szr[0]?.service_zones)}`);
  }

  // Non-admin cannot see PENDING provider
  const lp5 = await apiReq('GET', '/logistics-providers', null, farmerToken);
  lp5.status === 200 ? pass('GET /logistics-providers (farmer) → 200') : fail(`list → ${lp5.status}`);
  const lpList = lp5.body?.data?.data || [];
  !lpList.find(p => p._id === lpId)
    ? pass('PENDING provider hidden from farmer')
    : fail('PENDING provider visible to farmer');

  // Admin approves
  let approveOk = false;
  if (lpId) {
    const lp6 = await apiReq('PATCH', `/admin/logistics-providers/${lpId}/approve`, null, adminToken);
    lp6.status === 200 ? (pass('PATCH /approve → 200'), approveOk = true) : fail(`approve → ${lp6.status}: ${lp6.body?.message}`);
    if (approveOk) {
      const { rows: vr } = await pgPool.query('SELECT verification_status, is_active FROM logistics_providers WHERE id = $1', [lpId]);
      vr[0]?.verification_status === 'VERIFIED' ? pass('verification_status = VERIFIED') : fail(`vs after approve: ${vr[0]?.verification_status}`);
      vr[0]?.is_active === true ? pass('is_active = true after approve') : fail('is_active not true');
    }
  } else {
    fail('skipped approve (no lpId)');
  }

  // Admin suspend
  if (lpId && approveOk) {
    const lp7 = await apiReq('PATCH', `/admin/logistics-providers/${lpId}/suspend`, { reason: 'test suspension' }, adminToken);
    lp7.status === 200 ? pass('PATCH /suspend → 200') : fail(`suspend → ${lp7.status}`);
    // Re-approve for driver tests
    const lp8 = await apiReq('PATCH', `/admin/logistics-providers/${lpId}/approve`, null, adminToken);
    lp8.status === 200 ? pass('Re-approve after suspend → 200') : fail(`re-approve → ${lp8.status}: ${lp8.body?.message}`);
  }

  // ════════════════════════════════════════════════════════════════════════════
  console.log('\n━━ DRIVER ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  let driverId;
  const canCreateDriver = lpId && approveOk;
  if (!canCreateDriver) {
    fail('skipped driver tests (provider not verified)');
  } else {
    const licNum = `MH${String(ts()).slice(-13)}`;
    const d1 = await apiReq('POST', '/drivers', {
      userId: driverUserId, licenseNumber: licNum,
      licenseType: 'HMV',
      licenseExpiry: new Date(Date.now() + 365*24*3600*1000).toISOString(),
    }, lpToken);
    d1.status === 201 ? pass('POST /drivers → 201') : fail(`POST /drivers → ${d1.status}: ${d1.body?.message}`);
    driverId = d1.body?.data?.driver?._id;
    driverId ? pass(`driver._id = ${driverId}`) : fail('no driver._id');

    if (driverId) {
      const { rows: dr } = await pgPool.query('SELECT id, license_number, provider_id, user_id, availability FROM drivers WHERE id = $1', [driverId]);
      dr.length === 1 ? pass('drivers PG row exists') : fail('drivers row not in PG');
      dr[0]?.availability === 'AVAILABLE' ? pass('availability = AVAILABLE') : fail(`avail: ${dr[0]?.availability}`);
      String(dr[0]?.provider_id) === String(lpId) ? pass('provider_id FK correct') : fail(`provider_id: ${dr[0]?.provider_id} vs ${lpId}`);
      String(dr[0]?.user_id) === String(driverUserId) ? pass('user_id FK correct') : fail(`user_id: ${dr[0]?.user_id} vs ${driverUserId}`);

      const d2 = await apiReq('GET', `/drivers/${driverId}`, null, lpToken);
      d2.status === 200 ? pass('GET /drivers/:id → 200') : fail(`GET /drivers/:id → ${d2.status}`);

      const d3 = await apiReq('GET', '/drivers/me', null, driverToken);
      d3.status === 200 ? pass('GET /drivers/me → 200') : fail(`GET /drivers/me → ${d3.status}`);

      const d4 = await apiReq('PATCH', `/drivers/${driverId}/availability`, { availability: 'OFF_DUTY' }, lpToken);
      d4.status === 200 ? pass('PATCH availability → 200') : fail(`avail update → ${d4.status}: ${d4.body?.message}`);
      const { rows: ar } = await pgPool.query('SELECT availability FROM drivers WHERE id = $1', [driverId]);
      ar[0]?.availability === 'OFF_DUTY' ? pass('availability = OFF_DUTY in PG') : fail(`avail in PG: ${ar[0]?.availability}`);

      const d5 = await apiReq('GET', '/providers/me/drivers', null, lpToken);
      d5.status === 200 ? pass('GET /providers/me/drivers → 200') : fail(`/me/drivers → ${d5.status}`);

      // Soft delete
      // First set availability to AVAILABLE (OFF_DUTY would block delete)
      await apiReq('PATCH', `/drivers/${driverId}/availability`, { availability: 'AVAILABLE' }, lpToken);
      const d6 = await apiReq('DELETE', `/drivers/${driverId}`, null, lpToken);
      d6.status === 200 ? pass('DELETE /drivers/:id → 200') : fail(`DELETE driver → ${d6.status}: ${d6.body?.message}`);
      const { rows: sr } = await pgPool.query('SELECT is_deleted, is_active FROM drivers WHERE id = $1', [driverId]);
      sr[0]?.is_deleted === true  ? pass('driver is_deleted = true in PG')  : fail('driver not soft-deleted');
      sr[0]?.is_active  === false ? pass('driver is_active = false in PG') : fail('driver is_active not false');
    } else {
      fail('skipped driver subtests (no driverId)');
    }
  }

  // ── Cleanup ────────────────────────────────────────────────────────────────
  console.log('\n━━ Cleanup ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  if (driverId) {await pgPool.query('DELETE FROM drivers WHERE id = $1', [driverId]);}
  if (lpId)     {await pgPool.query('DELETE FROM logistics_providers WHERE id = $1', [lpId]);}
  if (cropId)   {await pgPool.query('DELETE FROM crops WHERE id = $1', [cropId]);}
  for (const em of [adminEmail, lpEmail, farmerEmail, driverEmail]) {
    await pgPool.query('DELETE FROM user_refresh_tokens WHERE user_id IN (SELECT id FROM users WHERE LOWER(email)=LOWER($1))', [em]);
    await pgPool.query('DELETE FROM users WHERE LOWER(email) = LOWER($1)', [em]);
  }
  pass('cleanup complete');

  console.log('\n' + '━'.repeat(60));
  if (failures === 0) { console.log('✓ ALL STEP 5D CHECKS PASSED\n'); process.exit(0); }
  else                { console.error(`✗ ${failures} CHECK(S) FAILED\n`); process.exit(1); }
}

// Wait for pg pool to be ready before running
pgPool.query('SELECT 1').then(() => {
  run().catch(err => {
    console.error('Fatal:', err.message);
    process.exit(1);
  });
}).catch(err => {
  console.error('PG connection failed:', err.message);
  process.exit(1);
});
