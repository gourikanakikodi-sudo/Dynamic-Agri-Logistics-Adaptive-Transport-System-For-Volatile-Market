'use strict';

/**
 * DEF-002 Regression Test — Socket.IO Authentication (PostgreSQL)
 *
 * Verifies that socket.js uses the PostgreSQL UserRepository (not Mongoose)
 * to authenticate connections.
 *
 * Test matrix:
 *   ✓ Valid PG user → connection accepted, `authenticated` event emitted
 *   ✓ Valid PG user → joins only their private user:{id} room
 *   ✓ No token → connection rejected
 *   ✓ Malformed / invalid-signature token → connection rejected
 *   ✓ Expired token → connection rejected with expiry message
 *   ✓ Token sub = unknown UUID (no PG row) → connection rejected
 *   ✓ Suspended user → connection rejected
 *   ✓ Inactive user → connection rejected
 *   ✓ Unverified email → connection rejected
 *
 * Setup strategy:
 *   - Creates a real HTTP server on a random port (avoids port conflicts).
 *   - Attaches the real Socket.IO instance (same as production).
 *   - Uses UserRepo + UserRepo.updateById to create/mutate PG users directly,
 *     bypassing the email-OTP flow (same pattern as auth.test.js).
 *   - Cleans up created PG rows in afterAll.
 */

const http    = require('http');
const jwt     = require('jsonwebtoken');
const { io: ioClient } = require('socket.io-client');
const { Server: SocketIOServer } = require('socket.io');
const path    = require('path');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const app             = require('../../src/app');
const { initSocketIO } = require('../../src/config/socket');
const UserRepo        = require('../../src/db/repositories/user.repository');
const { validUserPayload } = require('../helpers/fixtures');
const request         = require('supertest');
const config          = require('../../src/config/env');
const { clearAllCollections } = require('../helpers/db.helper');

// ─── Server lifecycle ─────────────────────────────────────────────────────────

let httpServer;
let io;
let serverPort;

/** Tracked PG user IDs for cleanup */
const pgUserIds = [];

beforeAll(async () => {
  // Connect MongoDB (required by globalSetup pattern)
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(process.env.MONGODB_URI);
  }

  // Create a real HTTP server on a random OS-assigned port
  httpServer = http.createServer(app);

  io = new SocketIOServer(httpServer, {
    cors: { origin: '*' },
    pingTimeout:  5000,
    pingInterval: 2000,
  });

  initSocketIO(io);

  await new Promise((resolve) => httpServer.listen(0, resolve));
  serverPort = httpServer.address().port;
});

afterAll(async () => {
  // Clean up PG users created during these tests
  for (const userId of pgUserIds) {
    try {
      await UserRepo.clearAllRefreshTokens(userId);
      await UserRepo.updateById(userId, { is_deleted: true });
    } catch (_) { /* best-effort */ }
  }

  // Close Socket.IO and HTTP server
  await new Promise((resolve) => io.close(resolve));
  await new Promise((resolve) => httpServer.close(resolve));

  // Clean MongoDB collections (same pattern as auth.test.js)
  await clearAllCollections();
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

const SOCKET_URL = () => `http://localhost:${serverPort}`;

/**
 * Connect a socket.io-client and wait for connect/connect_error.
 * Resolves with { socket, error } — caller must disconnect the socket.
 */
function connectSocket(opts = {}) {
  return new Promise((resolve) => {
    const socket = ioClient(SOCKET_URL(), {
      transports:       ['websocket'],
      reconnection:     false,
      forceNew:         true,
      timeout:          5000,
      ...opts,
    });

    const timer = setTimeout(() => {
      resolve({ socket, error: new Error('connection timeout') });
    }, 5000);

    socket.on('connect', () => {
      clearTimeout(timer);
      resolve({ socket, error: null });
    });

    socket.on('connect_error', (err) => {
      clearTimeout(timer);
      resolve({ socket, error: err });
    });
  });
}

/**
 * Register via API, activate in PG (bypass email OTP), login, return accessToken + userId.
 */
async function createActivePgUser(overrides = {}) {
  const payload = validUserPayload(overrides);

  const regRes = await request(app)
    .post('/api/v1/auth/register')
    .send(payload);

  if (regRes.status !== 201) {
    throw new Error(`Registration failed: ${JSON.stringify(regRes.body)}`);
  }

  // Activate in PG (mirrors registerAndActivate in auth.test.js)
  const user = await UserRepo.findByEmail(payload.email);
  if (!user) throw new Error('User not found in PG after registration');

  await UserRepo.updateById(user._id, {
    is_email_verified: true,
    status:            'ACTIVE',
  });
  pgUserIds.push(user._id);

  // Login to get a real JWT
  const loginRes = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: payload.email, password: payload.password });

  if (loginRes.status !== 200) {
    throw new Error(`Login failed: ${JSON.stringify(loginRes.body)}`);
  }

  return {
    userId:      user._id,
    accessToken: loginRes.body.data.accessToken,
    email:       payload.email,
  };
}

/** Mint a JWT with the test secret (does NOT require a real PG user). */
function mintToken(sub, extraClaims = {}, signOpts = {}) {
  return jwt.sign(
    { sub, role: 'FARMER', email: 'test@x.com', type: 'access', ...extraClaims },
    config.jwt.accessSecret,
    { expiresIn: '15m', issuer: 'agrimove-api', audience: 'agrimove-client', ...signOpts }
  );
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('Socket.IO Authentication — DEF-002 (PostgreSQL)', () => {

  // ── Successful connection ───────────────────────────────────────────────────

  describe('valid PostgreSQL-backed user', () => {
    let userId, accessToken, socket;

    beforeAll(async () => {
      ({ userId, accessToken } = await createActivePgUser());
    });

    afterEach(() => {
      if (socket && socket.connected) socket.disconnect();
    });

    it('accepts connection with a valid JWT for a PG user', async () => {
      const { socket: s, error } = await connectSocket({
        auth: { token: accessToken },
      });
      socket = s;
      expect(error).toBeNull();
      expect(socket.connected).toBe(true);
    });

    it('emits `authenticated` event with correct userId and role', async () => {
      const authPayload = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('authenticated timeout')), 5000);
        const s = ioClient(SOCKET_URL(), {
          transports: ['websocket'], reconnection: false, forceNew: true,
          auth: { token: accessToken },
        });
        socket = s;
        s.on('authenticated', (payload) => { clearTimeout(timer); resolve(payload); });
        s.on('connect_error', (err) => { clearTimeout(timer); reject(err); });
      });

      expect(authPayload.userId).toBe(userId);
      expect(authPayload.role).toBe('FARMER');
      expect(authPayload.message).toMatch(/authenticated/i);
    });

    it('user is in their private room user:{userId} after connection', async () => {
      const expectedRoom = `user:${userId}`;

      // Connect and wait for authenticated event, then inspect server-side rooms
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('timeout')), 5000);
        const s = ioClient(SOCKET_URL(), {
          transports: ['websocket'], reconnection: false, forceNew: true,
          auth: { token: accessToken },
        });
        socket = s;

        s.on('authenticated', async () => {
          clearTimeout(timer);
          try {
            // Give the server a tick to complete socket.join()
            await new Promise((r) => setTimeout(r, 50));
            const sockets = await io.in(expectedRoom).fetchSockets();
            const inRoom  = sockets.some((srv) => srv.id === s.id);
            expect(inRoom).toBe(true);
            resolve();
          } catch (e) { reject(e); }
        });

        s.on('connect_error', (err) => { clearTimeout(timer); reject(err); });
      });
    });

    it('user is NOT placed in another user\'s room', async () => {
      const otherUserId = '00000000-0000-0000-0000-000000000099';
      const otherRoom   = `user:${otherUserId}`;

      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('timeout')), 5000);
        const s = ioClient(SOCKET_URL(), {
          transports: ['websocket'], reconnection: false, forceNew: true,
          auth: { token: accessToken },
        });
        socket = s;

        s.on('authenticated', async () => {
          clearTimeout(timer);
          try {
            await new Promise((r) => setTimeout(r, 50));
            const sockets = await io.in(otherRoom).fetchSockets();
            const inOther = sockets.some((srv) => srv.id === s.id);
            expect(inOther).toBe(false);
            resolve();
          } catch (e) { reject(e); }
        });

        s.on('connect_error', (err) => { clearTimeout(timer); reject(err); });
      });
    });
  });

  // ── Rejection cases ─────────────────────────────────────────────────────────

  describe('connection rejected — no token', () => {
    it('rejects connection when no auth token is provided', async () => {
      const { socket, error } = await connectSocket({
        auth: {},  // explicitly empty auth
      });
      expect(error).not.toBeNull();
      expect(error.message).toMatch(/authentication required|no token/i);
      socket.disconnect();
    });
  });

  describe('connection rejected — malformed token', () => {
    it('rejects a token with an invalid signature', async () => {
      const { socket, error } = await connectSocket({
        auth: { token: 'not.a.real.jwt' },
      });
      expect(error).not.toBeNull();
      expect(error.message).toMatch(/invalid token/i);
      socket.disconnect();
    });

    it('rejects a token signed with a different secret', async () => {
      const wrongToken = jwt.sign(
        { sub: '00000000-0000-0000-0000-000000000001', role: 'FARMER', type: 'access' },
        'completely_wrong_secret_that_does_not_match',
        { expiresIn: '15m', issuer: 'agrimove-api', audience: 'agrimove-client' }
      );
      const { socket, error } = await connectSocket({ auth: { token: wrongToken } });
      expect(error).not.toBeNull();
      expect(error.message).toMatch(/invalid token/i);
      socket.disconnect();
    });
  });

  describe('connection rejected — expired token', () => {
    it('rejects a token that has already expired', async () => {
      const expiredToken = mintToken(
        '00000000-0000-0000-0000-000000000002',
        {},
        { expiresIn: '0s' }   // expires immediately
      );

      const { socket, error } = await connectSocket({ auth: { token: expiredToken } });
      expect(error).not.toBeNull();
      // socket.js maps TokenExpiredError → "Token expired. Please refresh your session."
      expect(error.message).toMatch(/token expired|refresh/i);
      socket.disconnect();
    });
  });

  describe('connection rejected — token sub is an unknown UUID', () => {
    it('rejects when token sub does not match any PG user', async () => {
      // Valid signature, valid claims, but UUID not in PG users table
      const unknownToken = mintToken('00000000-0000-0000-0000-cafecafecafe');
      const { socket, error } = await connectSocket({ auth: { token: unknownToken } });
      expect(error).not.toBeNull();
      expect(error.message).toMatch(/not found/i);
      socket.disconnect();
    });
  });

  describe('connection rejected — account status', () => {
    it('rejects a SUSPENDED user', async () => {
      const { userId, accessToken } = await createActivePgUser();

      // Suspend the user in PG
      await UserRepo.updateById(userId, { status: 'SUSPENDED' });

      const { socket, error } = await connectSocket({ auth: { token: accessToken } });
      expect(error).not.toBeNull();
      expect(error.message).toMatch(/suspended/i);
      socket.disconnect();
    });

    it('rejects an INACTIVE user', async () => {
      const { userId, accessToken } = await createActivePgUser();

      // Deactivate the user in PG
      await UserRepo.updateById(userId, { status: 'INACTIVE' });

      const { socket, error } = await connectSocket({ auth: { token: accessToken } });
      expect(error).not.toBeNull();
      expect(error.message).toMatch(/inactive/i);
      socket.disconnect();
    });

    it('rejects a user with unverified email', async () => {
      // Register but do NOT activate (is_email_verified stays FALSE)
      const payload = validUserPayload();
      const regRes  = await request(app)
        .post('/api/v1/auth/register')
        .send(payload);
      expect(regRes.status).toBe(201);

      const user = await UserRepo.findByEmail(payload.email);
      pgUserIds.push(user._id);

      // Manually set ACTIVE but keep is_email_verified = FALSE
      await UserRepo.updateById(user._id, { status: 'ACTIVE' });

      // Mint a token directly (login would fail because email unverified)
      const unverifiedToken = mintToken(user._id);

      const { socket, error } = await connectSocket({ auth: { token: unverifiedToken } });
      expect(error).not.toBeNull();
      expect(error.message).toMatch(/email not verified/i);
      socket.disconnect();
    });
  });

  // ── Legacy query-param token ────────────────────────────────────────────────

  describe('legacy token delivery via query param', () => {
    it('accepts a valid token supplied as a query param', async () => {
      const { accessToken } = await createActivePgUser();
      const { socket, error } = await connectSocket({
        query: { token: accessToken },
        auth:  {},   // no auth object — forces the query-param path
      });
      expect(error).toBeNull();
      expect(socket.connected).toBe(true);
      socket.disconnect();
    });
  });
});
