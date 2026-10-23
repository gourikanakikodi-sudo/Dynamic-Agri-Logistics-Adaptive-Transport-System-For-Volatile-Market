'use strict';
/**
 * testAuthFlow.js — End-to-end auth test for all registerable roles.
 *
 * Flow per role:
 *   1. Register via POST /auth/register
 *   2. Verify password is bcrypt-hashed in MongoDB
 *   3. Activate account (bypass OTP — same pattern as Jest test suite)
 *   4. Login via POST /auth/login
 *   5. Confirm accessToken is returned
 *   6. Confirm role matches what was registered
 *   7. Show which Flutter dashboard would be selected
 *
 * Also verifies:
 *   - Wrong password → 401
 *   - Nonexistent user → 401
 *
 * Usage:
 *   node src/utils/testAuthFlow.js
 *
 * Requires the backend server to be running on localhost:5000.
 */

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const http     = require('http');
const mongoose = require('mongoose');

// ── HTTP helper ───────────────────────────────────────────────────────────────

function post(urlPath, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req  = http.request(
      {
        hostname: 'localhost',
        port:     5000,
        path:     urlPath,
        method:   'POST',
        headers:  {
          'Content-Type':   'application/json',
          'Content-Length': Buffer.byteLength(data),
        },
      },
      (res) => {
        let b = '';
        res.on('data', (d) => { b += d; });
        res.on('end', () => {
          try { resolve({ status: res.statusCode, body: JSON.parse(b) }); }
          catch (e) { resolve({ status: res.statusCode, body: {} }); }
        });
      }
    );
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

// ── Flutter dashboard mapping ─────────────────────────────────────────────────
// Mirrors _roleToRoute() in lib/core/auth_service.dart

function dashboardFor(role) {
  return {
    FARMER:             '/farmer   → FarmerDashboard',
    BUYER:              '/farmer   → FarmerDashboard (shared with FARMER)',
    LOGISTICS_PROVIDER: '/logistics → LogisticsDashboard',
    DRIVER:             '/driver   → DriverDashboard',
    ADMIN:              '/admin    → AdminDashboard',
    SUPER_ADMIN:        '/admin    → AdminDashboard',
  }[role] || 'UNKNOWN';
}

// ── Test cases ────────────────────────────────────────────────────────────────

const ts    = Date.now();
const rndPh = () => '9' + String(Math.floor(100000000 + Math.random() * 900000000));

const TEST_ROLES = [
  { role: 'FARMER',             email: `farmer.${ts}@agrimove.test`,   password: 'TestPass1', phone: rndPh() },
  { role: 'BUYER',              email: `buyer.${ts}@agrimove.test`,    password: 'TestPass1', phone: rndPh() },
  { role: 'LOGISTICS_PROVIDER', email: `provider.${ts}@agrimove.test`, password: 'TestPass1', phone: rndPh() },
  { role: 'DRIVER',             email: `driver.${ts}@agrimove.test`,   password: 'TestPass1', phone: rndPh() },
];

// ── Main ──────────────────────────────────────────────────────────────────────

(async () => {
  console.log('\n=== AgriMove Auth Flow Test ===');
  console.log('Backend: http://localhost:5000\n');

  // Check server is reachable first
  try {
    await post('/api/v1/auth/login', { email: 'probe@probe.test', password: 'probe' });
  } catch (err) {
    console.error('✗  Cannot reach server on localhost:5000. Is it running?');
    console.error('   Run: node server.js');
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGODB_URI);
  const User = require('../modules/users/user.model');

  const results = [];

  for (const u of TEST_ROLES) {
    const row = {
      role:      u.role,
      register:  '—',
      dbHashed:  '—',
      activated: '—',
      login:     '—',
      hasToken:  '—',
      roleBack:  '—',
      dashboard: '—',
    };

    try {
      // ── 1. Register ──────────────────────────────────────────────────────
      const reg = await post('/api/v1/auth/register', {
        fullName: `Test ${u.role}`,
        email:    u.email,
        phone:    u.phone,
        password: u.password,
        role:     u.role,
      });

      if (reg.status === 201) {
        row.register = 'PASS (201)';
      } else {
        row.register = `FAIL (${reg.status}: ${reg.body.message || JSON.stringify(reg.body.errors)})`;
        results.push(row);
        continue; // Can't continue without a user doc
      }

      // ── 2. Verify password is bcrypt-hashed in DB ─────────────────────
      const doc = await User.findOne({ email: u.email }).select('+password').lean();
      const pwd = doc ? (doc.password || '') : '';
      const isBcrypt = pwd.startsWith('$2a$') || pwd.startsWith('$2b$');
      row.dbHashed = isBcrypt ? `PASS (len=${pwd.length})` : `FAIL (value="${pwd.substring(0, 12)}...")`;

      // ── 3. Activate account (bypass OTP — same as Jest suite) ─────────
      await User.updateOne(
        { email: u.email },
        { $set: { isEmailVerified: true, status: 'ACTIVE' } }
      );
      row.activated = 'PASS';

      // ── 4. Login ─────────────────────────────────────────────────────────
      const log = await post('/api/v1/auth/login', {
        email:    u.email,
        password: u.password,
      });

      if (log.status === 200) {
        row.login = 'PASS (200)';
      } else {
        row.login = `FAIL (${log.status}: ${log.body.message})`;
        results.push(row);
        continue;
      }

      // ── 5. Access token present ───────────────────────────────────────────
      const token       = log.body.data && log.body.data.accessToken;
      const returnedUser = log.body.data && log.body.data.user;
      row.hasToken = token ? `PASS (${String(token).substring(0, 12)}...)` : 'FAIL (no token)';

      // ── 6. Role matches ────────────────────────────────────────────────────
      const returnedRole = returnedUser && returnedUser.role;
      row.roleBack = returnedRole === u.role ? `PASS (${returnedRole})` : `FAIL (got: ${returnedRole})`;

      // ── 7. Flutter dashboard ──────────────────────────────────────────────
      row.dashboard = dashboardFor(returnedRole);

    } catch (err) {
      row.register = `ERROR: ${err.message}`;
    }

    results.push(row);
  }

  // ── Print results table ─────────────────────────────────────────────────────
  const pad = (s, n) => String(s || '').padEnd(n);

  console.log(
    pad('ROLE', 22) +
    pad('REGISTER', 14) +
    pad('DB HASH', 22) +
    pad('ACTIVATED', 12) +
    pad('LOGIN', 14) +
    pad('TOKEN', 22) +
    pad('ROLE BACK', 28) +
    'FLUTTER DASHBOARD'
  );
  console.log('─'.repeat(160));

  for (const r of results) {
    console.log(
      pad(r.role, 22) +
      pad(r.register, 14) +
      pad(r.dbHashed, 22) +
      pad(r.activated, 12) +
      pad(r.login, 14) +
      pad(r.hasToken, 22) +
      pad(r.roleBack, 28) +
      r.dashboard
    );
  }

  // ── Security checks ─────────────────────────────────────────────────────────
  console.log('\n─── Security Checks ───────────────────────────────────────────────────────');

  const wrongPw = await post('/api/v1/auth/login', {
    email:    TEST_ROLES[0].email,
    password: 'WrongPass99',
  });
  console.log(
    `Wrong password rejected:     ${wrongPw.status === 401 ? 'PASS' : 'FAIL'} ` +
    `(HTTP ${wrongPw.status} — "${wrongPw.body.message}")`
  );

  const noUser = await post('/api/v1/auth/login', {
    email:    'nobody@nowhere.invalid',
    password: 'TestPass1',
  });
  console.log(
    `Nonexistent user rejected:   ${noUser.status === 401 ? 'PASS' : 'FAIL'} ` +
    `(HTTP ${noUser.status} — "${noUser.body.message}")`
  );

  // Unverified email check — register without activating
  const unverified = await post('/api/v1/auth/register', {
    fullName: 'Unverified User',
    email:    `unverified.${ts}@agrimove.test`,
    phone:    rndPh(),
    password: 'TestPass1',
    role:     'FARMER',
  });
  const unvLog = await post('/api/v1/auth/login', {
    email:    `unverified.${ts}@agrimove.test`,
    password: 'TestPass1',
  });
  console.log(
    `Unverified email blocked:    ${unvLog.status === 403 ? 'PASS' : 'FAIL'} ` +
    `(HTTP ${unvLog.status} — "${unvLog.body.message}")`
  );

  // ── Summary ─────────────────────────────────────────────────────────────────
  console.log('\n─── Summary ────────────────────────────────────────────────────────────────');
  const allPassed = results.every(
    r => r.register.startsWith('PASS') &&
         r.dbHashed.startsWith('PASS') &&
         r.activated === 'PASS' &&
         r.login.startsWith('PASS') &&
         r.hasToken.startsWith('PASS') &&
         r.roleBack.startsWith('PASS')
  );
  console.log(allPassed
    ? '✓  All role flows PASSED'
    : '✗  One or more checks FAILED — see table above');
  console.log('');

  await mongoose.disconnect();
  process.exit(0);
})().catch((err) => {
  console.error('Test script crashed:', err);
  process.exit(1);
});
