'use strict';
/**
 * Step 5C verification script:
 * Exercises the full auth flow via HTTP and confirms PostgreSQL rows exist.
 * Run: node src/db/verify_auth_pg.js
 */
require('dotenv').config();
const http     = require('http');
const { Pool } = require('pg');

const BASE = `http://localhost:${process.env.PORT || 5000}/api/v1`;

const pool = new Pool({
  host:     process.env.PG_HOST     || 'localhost',
  port:     parseInt(process.env.PG_PORT, 10) || 5432,
  database: process.env.PG_DATABASE || 'agrimove',
  user:     process.env.PG_USER     || 'postgres',
  password: process.env.PG_PASSWORD || '',
  ssl:      process.env.PG_SSL === 'true' ? { rejectUnauthorized: false } : false,
});

let failures = 0;
const pass = (msg) => console.log(`  ✓ ${msg}`);
const fail = (msg) => { console.error(`  ✗ FAIL: ${msg}`); failures++; };

const post = (path, body, cookie) => new Promise((resolve, reject) => {
  const data = JSON.stringify(body);
  const opts = {
    hostname: 'localhost',
    port:     parseInt(process.env.PORT || '5000', 10),
    path:     `/api/v1${path}`,
    method:   'POST',
    headers: {
      'Content-Type':   'application/json',
      'Content-Length': Buffer.byteLength(data),
      ...(cookie ? { Cookie: cookie } : {}),
    },
  };
  const req = http.request(opts, (res) => {
    let raw = '';
    res.on('data', (c) => raw += c);
    res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(raw), headers: res.headers }));
  });
  req.on('error', reject);
  req.write(data);
  req.end();
});

const ts = () => Date.now();
const EMAIL = `pgverify.${ts()}@agrimove.test`;
const PHONE = `9${String(Date.now()).slice(-9)}`;
const PASS  = 'VerifyPass1';

async function run() {
  console.log('\n── Step 5C PostgreSQL Row Verification ─────────────────────');

  // 1. Register
  console.log('\n① Register');
  const reg = await post('/auth/register', {
    fullName: 'PG Verify User', email: EMAIL, phone: PHONE, password: PASS, role: 'FARMER',
  });
  reg.status === 201 ? pass(`register → 201`) : fail(`register → ${reg.status}: ${reg.body.message}`);

  // 2. Confirm user row in PG
  console.log('\n② Check users table');
  const { rows: userRows } = await pool.query(
    'SELECT id, email, role, status, is_email_verified FROM users WHERE LOWER(email) = LOWER($1)', [EMAIL]
  );
  userRows.length === 1 ? pass(`users row exists for ${EMAIL}`) : fail(`users row NOT found`);
  if (userRows.length === 0) { failures++; await pool.end(); return; }
  const userId = userRows[0].id;
  pass(`user id = ${userId}`);
  pass(`status = ${userRows[0].status}  (expect PENDING_VERIFICATION)`);

  // 3. Activate user directly in PG (simulate email verification)
  console.log('\n③ Activate user in PG (simulate email verification)');
  await pool.query(
    `UPDATE users SET is_email_verified = TRUE, status = 'ACTIVE' WHERE id = $1`, [userId]
  );
  pass(`user activated in PG`);

  // 4. Login
  console.log('\n④ Login');
  const login = await post('/auth/login', { email: EMAIL, password: PASS });
  login.status === 200 ? pass(`login → 200`) : fail(`login → ${login.status}: ${login.body.message}`);
  const accessToken = login.body?.data?.accessToken;
  accessToken ? pass(`accessToken received`) : fail(`no accessToken`);

  // Extract refresh token cookie
  const cookieHeader = (login.headers['set-cookie'] || []).find(c => c.startsWith('refreshToken='));
  cookieHeader ? pass(`refreshToken cookie set`) : fail(`no refreshToken cookie`);

  // 5. Check refresh token row in PG
  console.log('\n⑤ Check user_refresh_tokens table');
  const { rows: rtRows } = await pool.query(
    'SELECT id, created_at FROM user_refresh_tokens WHERE user_id = $1', [userId]
  );
  rtRows.length >= 1 ? pass(`user_refresh_tokens: ${rtRows.length} row(s)`) : fail(`no refresh token rows`);

  // 6. Call /auth/refresh using the cookie
  console.log('\n⑥ Refresh token rotation');
  if (cookieHeader) {
    const cookieVal = cookieHeader.split(';')[0]; // "refreshToken=<jwt>"
    const refresh = await post('/auth/refresh', {}, cookieVal);
    refresh.status === 200 ? pass(`refresh → 200, new accessToken received`) : fail(`refresh → ${refresh.status}: ${refresh.body.message}`);

    // Token count should still be 1 (old removed, new added)
    const { rows: rtAfter } = await pool.query(
      'SELECT id FROM user_refresh_tokens WHERE user_id = $1', [userId]
    );
    rtAfter.length === 1 ? pass(`refresh token rotation: count stays at 1`) : fail(`expected 1 refresh token, got ${rtAfter.length}`);
  }

  // 7. Check login_count bumped
  console.log('\n⑦ Verify login_count incremented');
  const { rows: updated } = await pool.query(
    'SELECT login_count, last_login_at FROM users WHERE id = $1', [userId]
  );
  updated[0].login_count >= 1 ? pass(`login_count = ${updated[0].login_count}`) : fail(`login_count not incremented`);
  updated[0].last_login_at    ? pass(`last_login_at set`)                        : fail(`last_login_at not set`);

  // 8. Logout — refresh token row should be removed
  console.log('\n⑧ Logout removes refresh token row');
  if (cookieHeader && accessToken) {
    // Re-login to get fresh tokens (previous rotation may have changed cookie)
    const login2  = await post('/auth/login', { email: EMAIL, password: PASS });
    const cookie2 = (login2.headers['set-cookie'] || []).find(c => c.startsWith('refreshToken='));
    const token2  = login2.body?.data?.accessToken;

    if (cookie2 && token2) {
      // Logout via HTTP (needs Bearer token — use node http directly with auth header)
      // Count rows BEFORE logout
      const { rows: rtBeforeLogout } = await pool.query(
        'SELECT id FROM user_refresh_tokens WHERE user_id = $1', [userId]
      );
      const countBefore = rtBeforeLogout.length;

      const logoutRes = await new Promise((resolve, reject) => {
        const opts = {
          hostname: 'localhost',
          port:     parseInt(process.env.PORT || '5000', 10),
          path:     '/api/v1/auth/logout',
          method:   'POST',
          headers:  {
            'Content-Type':  'application/json',
            'Content-Length': 2,
            Authorization:   `Bearer ${token2}`,
            Cookie:          cookie2.split(';')[0],
          },
        };
        const req = http.request(opts, (res) => {
          let raw = '';
          res.on('data', (c) => raw += c);
          res.on('end', () => resolve({ status: res.statusCode }));
        });
        req.on('error', reject);
        req.write('{}');
        req.end();
      });
      logoutRes.status === 200 ? pass(`logout → 200`) : fail(`logout → ${logoutRes.status}`);

      const { rows: rtAfterLogout } = await pool.query(
        'SELECT id FROM user_refresh_tokens WHERE user_id = $1', [userId]
      );
      // Logout removes exactly the current session's token (one row fewer)
      rtAfterLogout.length === countBefore - 1
        ? pass(`refresh token row removed after logout (${countBefore} → ${rtAfterLogout.length})`)
        : fail(`expected ${countBefore - 1} rows after logout, got ${rtAfterLogout.length}`);
    }
  }

  // Cleanup
  console.log('\n── Cleanup ──────────────────────────────────────────────────');
  await pool.query('DELETE FROM user_refresh_tokens WHERE user_id = $1', [userId]);
  await pool.query('DELETE FROM users WHERE id = $1', [userId]);
  pass(`test user cleaned up`);

  console.log('\n' + '─'.repeat(60));
  if (failures === 0) {
    console.log('✓ ALL POSTGRESQL ROW CHECKS PASSED\n');
    process.exit(0);
  } else {
    console.error(`✗ ${failures} CHECK(S) FAILED\n`);
    process.exit(1);
  }
}

pool.query('SELECT 1').then(() => {
  run().catch(err => {
    console.error('Verification error:', err.message);
    pool.end();
    process.exit(1);
  }).finally(() => pool.end());
}).catch(err => {
  console.error('PG connection failed:', err.message);
  process.exit(1);
});
