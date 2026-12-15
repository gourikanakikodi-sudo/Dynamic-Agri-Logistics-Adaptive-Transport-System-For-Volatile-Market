'use strict';
/**
 * scripts/run-sprint4-test.js
 *
 * Windows-compatible launcher for the Sprint 4 integration test.
 *
 * Steps:
 *   1. Spawn server.js with NODE_ENV=test so the rate-limiter skip() fires.
 *   2. Poll GET /health until the server is ready (max 15 s).
 *   3. Spawn test-sprint4.js.
 *   4. Exit this process with test-sprint4's exit code.
 *   5. Kill the server child process on exit (regardless of outcome).
 *
 * No external packages required — uses only Node built-ins (child_process, http).
 */

const { spawn } = require('child_process');
const http      = require('http');
const path      = require('path');

const ROOT = path.resolve(__dirname, '..');

// ── 1. Start server with NODE_ENV=test ────────────────────────────────────────
const server = spawn(
  process.execPath,           // node executable — works on any OS
  ['server.js'],
  {
    cwd:   ROOT,
    env:   { ...process.env, NODE_ENV: 'test' },
    stdio: 'inherit',         // Server logs go to this terminal
  }
);

server.on('error', (err) => {
  console.error('[launcher] Failed to start server:', err.message);
  process.exit(1);
});

// ── 2. Poll /health until ready ───────────────────────────────────────────────
const HEALTH_URL  = 'http://localhost:5000/health';
const POLL_MS     = 300;
const MAX_WAIT_MS = 15_000;

function pollHealth(resolve, reject, elapsed = 0) {
  http.get(HEALTH_URL, (res) => {
    if (res.statusCode === 200) {
      resolve();
    } else {
      scheduleRetry(resolve, reject, elapsed);
    }
    // Drain response so the socket closes cleanly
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
  // Give the server a moment to start listening before the first poll
  setTimeout(() => pollHealth(resolve, reject), POLL_MS);
});

// ── 3. Run test-sprint4.js once the server is ready ───────────────────────────
serverReady
  .then(() => {
    console.log('[launcher] Server ready — running test-sprint4.js\n');

    const test = spawn(
      process.execPath,
      [path.join(__dirname, 'test-sprint4.js')],
      {
        cwd:   ROOT,
        env:   { ...process.env, NODE_ENV: 'test' },
        stdio: 'inherit',
      }
    );

    test.on('error', (err) => {
      console.error('[launcher] Failed to start test runner:', err.message);
      cleanup(1);
    });

    test.on('exit', (code) => {
      cleanup(code ?? 1);
    });
  })
  .catch((err) => {
    console.error('[launcher]', err.message);
    cleanup(1);
  });

// ── 4 & 5. Cleanup — kill server and exit with the test's code ────────────────
let cleanedUp = false;
function cleanup(exitCode) {
  if (cleanedUp) return;
  cleanedUp = true;

  // Kill the server process tree.  SIGTERM on Unix; taskkill on Windows.
  try {
    if (process.platform === 'win32') {
      // /T kills the process AND its entire child tree (important for nodemon etc.)
      // /F forces termination without waiting.
      spawn('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      server.kill('SIGTERM');
    }
  } catch (_) { /* server may have already exited */ }

  process.exit(exitCode);
}

// Also clean up if this launcher itself is interrupted (Ctrl+C)
process.on('SIGINT',  () => cleanup(130));
process.on('SIGTERM', () => cleanup(143));
