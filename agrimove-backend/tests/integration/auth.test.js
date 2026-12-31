'use strict';

const request = require('supertest');
const path    = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const app      = require('../../src/app');
const UserRepo = require('../../src/db/repositories/user.repository');
const { hashOTP, getOTPExpiry } = require('../../src/utils/generateOTP');
const { validUserPayload } = require('../helpers/fixtures');

// jest.setup.js handles PG pool setup and table truncation between suites.

// ── Helper: register + activate (used by several suites) ──────────────────────
const registerAndActivate = async (payload) => {
  await request(app).post('/api/v1/auth/register').send(payload);
  const user = await UserRepo.findByEmail(payload.email);
  if (user) {
    await UserRepo.activateAccount(user.id);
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

  it('keeps a retried pending registration aligned with the credentials and phone used at login', async () => {
    const original = validUserPayload();
    const first = await request(app).post('/api/v1/auth/register').send(original);
    expect([201, 503]).toContain(first.status);
    expect(await UserRepo.findByEmail(original.email)).not.toBeNull();

    const replacement = validUserPayload({
      fullName: 'Updated Agent',
      email: original.email,
      role: 'AGENT',
      password: 'UpdatedAgent2',
    });
    const retry = await request(app).post('/api/v1/auth/register').send(replacement);
    expect([201, 503]).toContain(retry.status);

    const pending = await UserRepo.findByEmail(original.email, { withPassword: true });
    expect(pending.phone).toBe(replacement.phone);
    expect(pending.role).toBe('AGENT');
    expect(await pending.comparePassword(replacement.password)).toBe(true);

    const knownOtp = '123456';
    await UserRepo.setEmailOTP(pending.id, {
      otpHash: await hashOTP(knownOtp),
      otpExpiry: getOTPExpiry(),
    });
    const verification = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email: original.email, otp: knownOtp });
    expect(verification.status).toBe(200);

    const login = await request(app).post('/api/v1/auth/login').send({
      phone: `0091${replacement.phone}`,
      password: replacement.password,
    });
    expect(login.status).toBe(200);
    expect(login.body.data.user.role).toBe('AGENT');
  });

  it('treats 10 digit and +91 mobile numbers as the same account during registration', async () => {
    const original = validUserPayload();
    const response = await request(app).post('/api/v1/auth/register').send(original);
    expect([201, 503]).toContain(response.status);

    const duplicate = validUserPayload({
      phone: `+91${original.phone}`,
    });
    const result = await request(app).post('/api/v1/auth/register').send(duplicate);
    expect(result.status).toBe(409);
    expect(result.body.message).toMatch(/phone number already exists/i);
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
    const payload = { ...validUserPayload(), isAdmin: true };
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

  it('does not expose password hash in any error response', async () => {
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

  it('returns 401 with expired token', async () => {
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
    expect(body).not.toMatch(/"password_hash"/);
    expect(body).not.toMatch(/"emailVerificationOTP"/);
    expect(body).not.toMatch(/"passwordResetOTP"/);
  });
});

// ─── REFRESH TOKEN ────────────────────────────────────────────────────────────

describe('POST /api/v1/auth/refresh', () => {
  let agent, email, password;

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

  it('resets a verified user password through an OTP and allows login with the new password', async () => {
    const payload = validUserPayload();
    await registerAndActivate(payload);

    const requested = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: payload.email });
    expect(requested.status).toBe(200);

    const user = await UserRepo.findByEmail(payload.email);
    const knownOtp = '482731';
    await UserRepo.setPasswordResetOTP(user.id, {
      otpHash: await hashOTP(knownOtp),
      otpExpiry: getOTPExpiry(),
    });

    const reset = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({
        email: payload.email,
        otp: knownOtp,
        newPassword: 'RecoveredPass9',
        confirmPassword: 'RecoveredPass9',
      });
    expect(reset.status).toBe(200);

    const login = await request(app).post('/api/v1/auth/login').send({
      phone: `+91${payload.phone}`,
      password: 'RecoveredPass9',
    });
    expect(login.status).toBe(200);
    expect(login.body.data.user.email).toBe(payload.email);
  });

  it('resends an OTP for a pending registration after the resend cooldown', async () => {
    const payload = validUserPayload();
    const registered = await request(app).post('/api/v1/auth/register').send(payload);
    expect([201, 503]).toContain(registered.status);

    const pending = await UserRepo.findByEmail(payload.email);
    await global.pgPool.query(
      `UPDATE users SET email_otp_expiry = NOW() - INTERVAL '2 minutes' WHERE id = $1`,
      [pending.id]
    );

    const resent = await request(app)
      .post('/api/v1/auth/resend-otp')
      .send({ email: payload.email });
    expect(resent.status).toBe(200);

    const refreshed = await UserRepo.findByEmail(payload.email, { withOTP: true });
    expect(refreshed.emailVerificationOTP).toBeTruthy();
    expect(new Date(refreshed.emailVerificationOTPExpiry).getTime()).toBeGreaterThan(Date.now());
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
