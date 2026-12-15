'use strict';
/**
 * scripts/run-tracking-test.js
 *
 * Same pattern as run-sprint4-test.js.
 * Starts server with NODE_ENV=test, waits for /health, then runs test-tracking.js.
 */

const { spawn } = require('child_process');
const http      = require('http');
const path      = require('path');

const ROOT = path.resolve(__dirname, '..');

const server = spawn(
  process.execPath,
  ['server.js'],
  {
    cwd:  ROOT,
    env:  { ...process.env, NODE_ENV: 'test' },
    stdio: 'inherit',
  }
);

server.on('error', (err) => {
  console.error('[launcher] Failed to start server:', err.message);
  process.exit(1);
});

const HEALTH_URL  = 'http://localhost:5000/health';
const POLL_MS     = 300;
const MAX_WAIT_MS = 15_000;

function pollHealth(resolve, reject, elapsed = 0) {
  http.get(HEALTH_URL, (res) => {
    if (res.statusCode === 200) { resolve(); } else { scheduleRetry(resolve, reject, elapsed); }
    res.resume();
  }).on('error', () => scheduleRetry(resolve, reject, elapsed));
}
function scheduleRetry(resolve, reject, elapsed) {
  if (elapsed + POLL_MS >= MAX_WAIT_MS) {
    reject(new Error(`Server did not become ready within ${MAX_WAIT_MS / 1000} s`));
  } else {
    setTimeout(() => pollHealth(resolve, reject, elapsed + POLL_MS), POLL_MS);
  }
}

const serverReady = new Promise((resolve, reject) => {
  setTimeout(() => pollHealth(resolve, reject), POLL_MS);
});

serverReady
  .then(() => {
    console.log('[launcher] Server ready — running test-tracking.js\n');
    const test = spawn(
      process.execPath,
      [path.join(__dirname, 'test-tracking.js')],
      { cwd: ROOT, env: { ...process.env, NODE_ENV: 'test' }, stdio: 'inherit' }
    );
    test.on('error', (err) => { console.error('[launcher]', err.message); cleanup(1); });
    test.on('exit', (code) => { cleanup(code ?? 1); });
  })
  .catch((err) => { console.error('[launcher]', err.message); cleanup(1); });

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
