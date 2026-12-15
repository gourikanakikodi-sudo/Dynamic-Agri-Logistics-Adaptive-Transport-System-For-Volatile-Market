'use strict';
/**
 * Integrated test runner:
 *   1. Start server.js as child process (NODE_ENV=test)
 *   2. Wait for /health
 *   3. Seed test users
 *   4. Run verify-step-5d.js with env vars
 *   5. Kill server
 * 
 * Run from project root: node scripts/run-full-test.js
 */
require('dotenv').config();
const { spawn } = require('child_process');
const http      = require('http');
const path      = require('path');
const fs        = require('fs');
const bcrypt    = require('bcryptjs');

const ROOT = path.resolve(__dirname, '..');

// ─── 1. Start server ──────────────────────────────────────────────────────────
const server = spawn(process.execPath, ['server.js'], {
  cwd: ROOT,
  env: { ...process.env, NODE_ENV: 'test' },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let serverOutput = '';
server.stdout.on('data', d => { serverOutput += d; process.stdout.write(d); });
server.stderr.on('data', d => { serverOutput += d; process.stderr.write(d); });
server.on('error', err => { console.error('[launcher] server error:', err.message); cleanup(1); });

// ─── 2. Poll /health ──────────────────────────────────────────────────────────
const MAX_WAIT = 25000;
const INTERVAL = 500;
const serverReady = new Promise((resolve, reject) => {
  let elapsed = 0;
  const poll = () => {
    http.get('http://localhost:5000/health', res => {
      res.resume();
      if (res.statusCode === 200) return resolve();
      schedule();
    }).on('error', () => schedule());
  };
  const schedule = () => {
    elapsed += INTERVAL;
    if (elapsed >= MAX_WAIT) return reject(new Error('Server not ready after ' + MAX_WAIT + 'ms'));
    setTimeout(poll, INTERVAL);
  };
  setTimeout(poll, INTERVAL);
});

// ─── 3. Seed users ────────────────────────────────────────────────────────────
const ts = String(Date.now());
const ADMIN_EMAIL  = `adm5dfull.${ts}@v.test`;
const LP_EMAIL     = `lp5dfull.${ts}@v.test`;
const FARMER_EMAIL = `fr5dfull.${ts}@v.test`;
const DRIVER_EMAIL = `dr5dfull.${ts}@v.test`;
const createdUserIds = [];

async function seedUsers() {
  const { pgPool } = require('../src/config/postgres');
  const hash = await bcrypt.hash('TestPass5D1', 4);
  const insertUser = async (email, phone, role) => {
    const { rows } = await pgPool.query(
      "INSERT INTO users(full_name,email,phone,password_hash,role,status,is_email_verified) VALUES($1,$2,$3,$4,$5,'ACTIVE',TRUE) RETURNING id",
      [`Test ${role}`, email, phone, hash, role]
    );
    if (rows[0]?.id) {
      createdUserIds.push(rows[0].id);
    }
  };

  await insertUser(ADMIN_EMAIL,  '9' + ts.slice(-9), 'ADMIN');
  await insertUser(LP_EMAIL,     '8' + ts.slice(-9), 'LOGISTICS_PROVIDER');
  await insertUser(FARMER_EMAIL, '7' + ts.slice(-9), 'FARMER');
  await insertUser(DRIVER_EMAIL, '6' + ts.slice(-9), 'DRIVER');
  console.log('[launcher] Test users seeded\n');
}

// ─── 4. Run verify script ──────────────────────────────────────────────────────
serverReady
  .then(async () => {
    console.log('[launcher] Server ready — seeding users...');
    await seedUsers();

    const outPath = path.join(ROOT, 'verify-output.txt');
    const outStream = fs.createWriteStream(outPath);

    const test = spawn(process.execPath, [path.join(__dirname, 'verify-step-5d.js')], {
      cwd: ROOT,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        V5D_ADMIN_EMAIL:    ADMIN_EMAIL,
        V5D_ADMIN_PASSWORD: 'TestPass5D1',
        V5D_LP_EMAIL:       LP_EMAIL,
        V5D_LP_PASSWORD:    'TestPass5D1',
        V5D_DRIVER_EMAIL:   DRIVER_EMAIL,
        V5D_FARMER_EMAIL:   FARMER_EMAIL,
        V5D_FARMER_PASSWORD:'TestPass5D1',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    test.stdout.on('data', d => { process.stdout.write(d); outStream.write(d); });
    test.stderr.on('data', d => { process.stderr.write(d); outStream.write(d); });
    test.on('exit', code => {
      outStream.end(async () => {
        console.log(`\n[launcher] Tests done — exit code ${code}`);
        console.log(`[launcher] Output written to ${outPath}`);
        await cleanup(code ?? 1);
      });
    });
    test.on('error', async err => { console.error('[launcher] test error:', err.message); await cleanup(1); });
  })
  .catch(async err => { console.error('[launcher]', err.message); await cleanup(1); });

// ─── Cleanup ──────────────────────────────────────────────────────────────────
let done = false;
async function cleanup(code) {
  if (done) return;
  done = true;

  if (createdUserIds.length > 0) {
    try {
      const { pgPool } = require('../src/config/postgres');
      await pgPool.query(`
        DELETE FROM driver_locations WHERE driver_id IN (SELECT id FROM drivers WHERE user_id = ANY($1));
        DELETE FROM tracking_events WHERE trip_id IN (
          SELECT t.id FROM trips t
          JOIN bookings b ON t.booking_id = b.id
          JOIN transport_requests r ON b.request_id = r.id
          WHERE r.requester_id = ANY($1)
        );
        DELETE FROM invoices WHERE trip_id IN (
          SELECT t.id FROM trips t
          JOIN bookings b ON t.booking_id = b.id
          JOIN transport_requests r ON b.request_id = r.id
          WHERE r.requester_id = ANY($1)
        );
        DELETE FROM trips WHERE booking_id IN (
          SELECT b.id FROM bookings b
          JOIN transport_requests r ON b.request_id = r.id
          WHERE r.requester_id = ANY($1)
        );
        DELETE FROM quotations WHERE request_id IN (
          SELECT id FROM transport_requests WHERE requester_id = ANY($1)
        ) OR provider_id IN (
          SELECT id FROM logistics_providers WHERE user_id = ANY($1)
        );
        DELETE FROM bookings WHERE request_id IN (
          SELECT id FROM transport_requests WHERE requester_id = ANY($1)
        );
        DELETE FROM transport_requests WHERE requester_id = ANY($1);
        DELETE FROM vehicles WHERE provider_id IN (
          SELECT id FROM logistics_providers WHERE user_id = ANY($1)
        );
        DELETE FROM drivers WHERE user_id = ANY($1);
        DELETE FROM provider_documents WHERE provider_id IN (
          SELECT id FROM logistics_providers WHERE user_id = ANY($1)
        );
        DELETE FROM logistics_providers WHERE user_id = ANY($1);
        DELETE FROM audit_logs WHERE actor_id = ANY($1);
        DELETE FROM users WHERE id = ANY($1);
      `, [createdUserIds]);
    } catch (_) {}
  }

  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      server.kill('SIGTERM');
    }
  } catch (_) {}
  setTimeout(() => process.exit(code ?? 1), 500);
}
process.on('SIGINT',  () => cleanup(130));
process.on('SIGTERM', () => cleanup(143));
