'use strict';

/**
 * scripts/run-verify-5d.js — Step 5D Verification Launcher
 *
 * Pattern identical to run-sprint4-test.js:
 *   1. Spawn server.js (inherits process.env which has .env loaded)
 *   2. Wait for /health
 *   3. Seed test users IN THE SERVER PROCESS via a one-shot admin HTTP call
 *      OR via a direct setup module loaded in this process (which ALSO inherits .env)
 *   4. Spawn verify-step-5d.js with V5D_* credentials in env
 *   5. Kill server, exit with test code
 *
 * This process inherits the parent terminal's env (which has PG_PASSWORD etc.)
 * so both server.js and the setup helper can connect to PG.
 */

const { spawn } = require('child_process');
const http      = require('http');
const path      = require('path');
const bcrypt    = require('bcryptjs');

const ROOT = path.resolve(__dirname, '..');

// Load .env from disk — it has PG_PASSWORD and BCRYPT_SALT_ROUNDS
require('dotenv').config({ path: path.join(ROOT, '.env') });

// ── Test credentials ──────────────────────────────────────────────────────────
const TS           = Date.now();
const TEST_PASS    = 'TestPass5D1';
// ADMIN_EMAIL/ADMIN_PASSWORD may not be in .env — seed a fresh admin test user instead
const ADMIN_EMAIL  = `adm5d.${TS}@v.test`;
const ADMIN_PASS   = TEST_PASS;

const LP_EMAIL     = `lp5d.${TS}@v.test`;
const FARMER_EMAIL = `fr5d.${TS}@v.test`;
const DRIVER_EMAIL = `dr5d.${TS}@v.test`;
const LP_PHONE     = `9${String(TS).slice(-9)}`;
const FR_PHONE     = `9${String(TS+1).slice(-9)}`;
const DR_PHONE     = `9${String(TS+2).slice(-9)}`;

// ── 1. Start server ───────────────────────────────────────────────────────────
const server = spawn(
  process.execPath,
  ['server.js'],
  {
    cwd:   ROOT,
    env:   { ...process.env, NODE_ENV: 'test' },
    stdio: 'inherit',
  }
);
server.on('error', (err) => { console.error('[launcher] server error:', err.message); process.exit(1); });

// ── 2. Poll /health ────────────────────────────────────────────────────────────
function pollHealth(resolve, reject, elapsed = 0) {
  const MAX = 20000, INTERVAL = 400;
  http.get('http://localhost:5000/health', (res) => {
    res.statusCode === 200 ? resolve() : scheduleRetry(resolve, reject, elapsed, MAX, INTERVAL);
    res.resume();
  }).on('error', () => scheduleRetry(resolve, reject, elapsed, MAX, INTERVAL));
}
function scheduleRetry(resolve, reject, elapsed, MAX, INTERVAL) {
  elapsed + INTERVAL >= MAX
    ? reject(new Error('Server did not become ready in time'))
    : setTimeout(() => pollHealth(resolve, reject, elapsed + INTERVAL), INTERVAL);
}

const serverReady = new Promise((res, rej) => setTimeout(() => pollHealth(res, rej), 400));

// ── 3. Seed test users via PG (this process has .env loaded) ──────────────────
async function seedUsers() {
  // Use the app's shared pool — same credentials as the server
  const { pgPool } = require('../src/config/postgres');
  const saltRounds = parseInt(process.env.BCRYPT_SALT_ROUNDS, 10) || 4; // fast for tests
  const hash = await bcrypt.hash(TEST_PASS, saltRounds);

  // Helper: insert user row
  const insertUser = async (email, phone, role) => {
    const { rows } = await pgPool.query(
      `INSERT INTO users (full_name, email, phone, password_hash, role, status, is_email_verified)
       VALUES ($1, $2, $3, $4, $5, 'ACTIVE', TRUE)
       ON CONFLICT DO NOTHING
       RETURNING id`,
      [`Test ${role}`, email, phone, hash, role]
    );
    return rows[0]?.id || null;
  };

  await insertUser(LP_EMAIL,     LP_PHONE, 'LOGISTICS_PROVIDER');
  await insertUser(FARMER_EMAIL, FR_PHONE, 'FARMER');
  await insertUser(DRIVER_EMAIL, DR_PHONE, 'DRIVER');
  await insertUser(ADMIN_EMAIL,  `9${String(TS+3).slice(-9)}`, 'ADMIN');

  console.log('[launcher] Test users seeded in PostgreSQL');
}

// ── 4. Run verification script ────────────────────────────────────────────────
serverReady
  .then(async () => {
    console.log('[launcher] Server ready — seeding users...');
    await seedUsers();
    console.log('[launcher] Running verify-step-5d.js\n');

    const test = spawn(
      process.execPath,
      [path.join(__dirname, 'verify-step-5d.js')],
      {
        cwd:  ROOT,
        env:  {
          ...process.env,
          V5D_ADMIN_EMAIL:    ADMIN_EMAIL,
          V5D_ADMIN_PASSWORD: ADMIN_PASS,
          V5D_LP_EMAIL:       LP_EMAIL,
          V5D_LP_PASSWORD:    TEST_PASS,
          V5D_DRIVER_EMAIL:   DRIVER_EMAIL,
          V5D_FARMER_EMAIL:   FARMER_EMAIL,
        },
        stdio: 'inherit',
      }
    );
    test.on('error', (err) => { console.error('[launcher] test error:', err.message); cleanup(1); });
    test.on('exit',  (code) => cleanup(code ?? 1));
  })
  .catch((err) => { console.error('[launcher]', err.message); cleanup(1); });

// ── 5. Cleanup ────────────────────────────────────────────────────────────────
let cleanedUp = false;
function cleanup(exitCode) {
  if (cleanedUp) return;
  cleanedUp = true;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      server.kill('SIGTERM');
    }
  } catch (_) {}
  process.exit(exitCode);
}
process.on('SIGINT',  () => cleanup(130));
process.on('SIGTERM', () => cleanup(143));
