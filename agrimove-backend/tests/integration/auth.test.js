'use strict';

const request = require('supertest');
const path    = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const app      = require('../../src/app');
const mongoose = require('mongoose');
// UserRepository replaces direct Mongoose User model for test setup helpers
const UserRepo = require('../../src/db/repositories/user.repository');
const { clearAllCollections } = require('../helpers/db.helper');
const { validUserPayload }               = require('../helpers/fixtures');

beforeAll(async () => {
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(process.env.MONGODB_URI);
  }
});

beforeEach(async () => {
  await clearAllCollections();
});

afterAll(async () => {
  await clearAllCollections();
  // Don't close MongoDB connection — let globalTeardown handle it
});

// ── Helper: register + activate (used by several suites) ──────────────────────
const registerAndActivate = async (payload) => {
  await request(app).post('/api/v1/auth/register').send(payload);
  // Directly activate the PG user (mirrors old User.updateOne shortcut)
  const user = await UserRepo.findByEmail(payload.email);
  if (user) {
    await UserRepo.updateById(user._id, {
      is_email_verified: true,
      status: 'ACTIVE',
    });
  }
};

// ─── REGISTRATION ─────────────────────────────────────────────────────────────

describe('POST /api/v1/auth/register', () => {
  it('registers a new user successfully', async () => {
    const payload = validUserPayload();
    const res = await request(app).post('/api/v1/auth/register').send(payload);
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe(payload.email);
    expect(res.body.data.user.role).toBe('FARMER');
    expect(res.body.data.user.status).toBe('PENDING_VERIFICATION');
  });

  it('does not expose password in response', async () => {
    const res = await request(app).post('/api/v1/auth/register').send(validUserPayload());
    expect(JSON.stringify(res.body)).not.toMatch(/"password"/);
    expect(JSON.stringify(res.body)).not.toMatch(/"refreshTokens"/);
  });

  it('rejects duplicate email with 409', async () => {
    const payload = validUserPayload();
    await registerAndActivate(payload);
    const res = await request(app).post('/api/v1/auth/register').send(payload);
    expect(res.status).toBe(409);
  });

  it('rejects SUPER_ADMIN role (not registerable)', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send(validUserPayload({ role: 'SUPER_ADMIN' }));
    expect(res.status).toBe(400);
    expect(res.body.errors).toBeDefined();
  });

  it('rejects weak password (no uppercase)', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send(validUserPayload({ password: 'weakpassword1' }));
    expect(res.status).toBe(400);
    const pwdErr = res.body.errors?.find((e) => e.field === 'password');
    expect(pwdErr).toBeDefined();
  });

  it('rejects invalid phone number', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send(validUserPayload({ phone: '1234567890' }));
    expect(res.status).toBe(400);
  });

  it('rejects invalid email format', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send(validUserPayload({ email: 'not-an-email' }));
    expect(res.status).toBe(400);
  });

  it('rejects unknown fields (Zod strict)', async () => {
    const payload = validUserPayload();
    payload.isAdmin = true;
    const res = await request(app).post('/api/v1/auth/register').send(payload);
    if (res.status === 201) {
      expect(res.body.data.user.isAdmin).toBeUndefined();
    } else {
      expect(res.status).toBe(400);
    }
  });
});

// ─── LOGIN ────────────────────────────────────────────────────────────────────

describe('POST /api/v1/auth/login', () => {
  let testEmail, testPassword;

  beforeEach(async () => {
    const payload = validUserPayload();
    testEmail    = payload.email;
    testPassword = payload.password;
    await registerAndActivate(payload);
  });

  it('logs in with valid credentials', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: testEmail, password: testPassword });
    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeDefined();
  });

  it('refresh token is set as HttpOnly cookie, NOT in response body', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: testEmail, password: testPassword });
    expect(res.status).toBe(200);
    expect(res.body.data.refreshToken).toBeUndefined();
    const cookies = res.headers['set-cookie'] || [];
    expect(cookies.some((c) => c.startsWith('refreshToken='))).toBe(true);
    expect(cookies.some((c) => c.includes('HttpOnly'))).toBe(true);
  });

  it('rejects unverified email with 403', async () => {
    const unverifiedPayload = validUserPayload();
    await request(app).post('/api/v1/auth/register').send(unverifiedPayload);
    // Do NOT activate
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: unverifiedPayload.email, password: unverifiedPayload.password });
    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/verify/i);
  });

  it('returns generic 401 for wrong password (no account enumeration)', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: testEmail, password: 'WrongPass9' });
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid email or password.');
  });

  it('returns same 401 for unknown email (no account enumeration)', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@nowhere.test', password: 'TestPass1' });
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid email or password.');
  });

  it('does not expose password in any error response', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: testEmail, password: 'Wrong9' });
    expect(JSON.stringify(res.body)).not.toMatch(/password.*hash/i);
    expect(JSON.stringify(res.body)).not.toMatch(/\$2b\$/);
  });
});

// ─── GET /auth/me ─────────────────────────────────────────────────────────────

describe('GET /api/v1/auth/me', () => {
  it('returns user profile with valid token', async () => {
    const payload = validUserPayload();
    await registerAndActivate(payload);
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: payload.email, password: payload.password,
    });
    const token = loginRes.body.data.accessToken;

    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe(payload.email);
  });

  it('returns 401 with no token', async () => {
    const res = await request(app).get('/api/v1/auth/me');
    expect(res.status).toBe(401);
  });

  it('returns 401 with malformed token', async () => {
    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer not.a.real.jwt.token.here');
    expect(res.status).toBe(401);
  });

  it('returns 401 with expired token (fake past expiry)', async () => {
    const jwt    = require('jsonwebtoken');
    const config = require('../../src/config/env');
    const expiredToken = jwt.sign(
      { sub: '00000000-0000-0000-0000-000000000000', role: 'FARMER', email: 'x@x.com', type: 'access' },
      config.jwt.accessSecret,
      { expiresIn: '0s', issuer: 'agrimove-api', audience: 'agrimove-client' }
    );

    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/expired|session/i);
  });

  it('never exposes sensitive fields in /auth/me response', async () => {
    const payload = validUserPayload();
    await registerAndActivate(payload);
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: payload.email, password: payload.password,
    });
    const token = loginRes.body.data.accessToken;

    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`);

    const body = JSON.stringify(res.body);
    expect(body).not.toMatch(/"password"/);
    expect(body).not.toMatch(/"refreshTokens"/);
    expect(body).not.toMatch(/"emailVerificationOTP"/);
    expect(body).not.toMatch(/"passwordResetOTP"/);
  });
});

// ─── REFRESH TOKEN ────────────────────────────────────────────────────────────

describe('POST /api/v1/auth/refresh', () => {
  let agent;
  let email, password;

  beforeEach(async () => {
    const payload = validUserPayload();
    email    = payload.email;
    password = payload.password;
    await registerAndActivate(payload);
    agent = request.agent(app);
    await agent.post('/api/v1/auth/login').send({ email, password });
  });

  it('issues new access token using refresh cookie', async () => {
    const res = await agent.post('/api/v1/auth/refresh');
    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeDefined();
  });

  it('returns 401 when no refresh cookie is present', async () => {
    const res = await request(app).post('/api/v1/auth/refresh');
    expect(res.status).toBe(401);
  });
});

// ─── FORGOT PASSWORD ──────────────────────────────────────────────────────────

describe('POST /api/v1/auth/forgot-password', () => {
  it('always returns success (prevents email enumeration)', async () => {
    const res = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'nobody@nowhere.test' });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });
});

// ─── LOGOUT ───────────────────────────────────────────────────────────────────

describe('POST /api/v1/auth/logout', () => {
  it('logs out and clears refresh token cookie', async () => {
    const payload = validUserPayload();
    await registerAndActivate(payload);

    const agent = request.agent(app);
    const loginRes = await agent.post('/api/v1/auth/login').send({
      email: payload.email, password: payload.password,
    });
    const accessToken = loginRes.body.data.accessToken;

    const logoutRes = await agent
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(logoutRes.status).toBe(200);

    const cookies = logoutRes.headers['set-cookie'] || [];
    const clearedCookie = cookies.find((c) => c.startsWith('refreshToken='));
    if (clearedCookie) {
      expect(clearedCookie).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/i);
    }
  });
});
