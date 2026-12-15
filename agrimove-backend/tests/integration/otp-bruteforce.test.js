'use strict';

/**
 * OTP Brute-Force Protection — Integration Tests (PostgreSQL)
 *
 * Verifies that the OTP attempt tracking and lockout mechanism works correctly.
 * All DB operations use PostgreSQL repositories — no Mongoose.
 */

const request  = require('supertest');
const path     = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const app      = require('../../src/app');
const UserRepo = require('../../src/db/repositories/user.repository');
const config   = require('../../src/config/env');
const { validUserPayload } = require('../helpers/fixtures');
const { hashOTP, getOTPExpiry } = require('../../src/utils/generateOTP');

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Retrieve a user from PG with OTP fields included.
 */
const getTestUser = async (email) =>
  UserRepo.findByEmail(email, { withOTP: true });

/**
 * Registers a user and plants a known OTP directly in PG
 * (bypassing email delivery) so tests can control the OTP value.
 */
const registerWithKnownOTP = async (knownOTP) => {
  const payload = validUserPayload();

  const res = await request(app).post('/api/v1/auth/register').send(payload);
  expect(res.status).toBe(201);

  const hashedOTP = await hashOTP(knownOTP);
  const expiry    = getOTPExpiry();

  const pgUser = await UserRepo.findByEmail(payload.email);
  if (pgUser) {
    await UserRepo.updateById(pgUser.id, {
      email_otp_hash:     hashedOTP,
      email_otp_expiry:   expiry,
      email_otp_attempts: 0,
      otp_locked_until:   null,
    });
  }

  return { email: payload.email, password: payload.password, otp: knownOTP };
};

/**
 * Plants a known password-reset OTP for a verified user in PG.
 */
const plantPasswordResetOTP = async (email, knownOTP) => {
  const hashedOTP = await hashOTP(knownOTP);
  const expiry    = getOTPExpiry();

  const pgUser = await UserRepo.findByEmail(email);
  if (pgUser) {
    await UserRepo.updateById(pgUser.id, {
      password_reset_otp_hash:   hashedOTP,
      password_reset_otp_expiry: expiry,
      password_otp_attempts:     0,
      otp_locked_until:          null,
    });
  }
};

// ─── Email Verification OTP Tests ────────────────────────────────────────────

describe('Email Verification — OTP Brute-Force Protection', () => {

  it('verifies email successfully with correct OTP on first attempt', async () => {
    const CORRECT_OTP = '123456';
    const { email } = await registerWithKnownOTP(CORRECT_OTP);

    const res = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email, otp: CORRECT_OTP });

    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.success).toBe(true);
  });

  it('single wrong OTP increments attempt counter and returns 400', async () => {
    const { email } = await registerWithKnownOTP('111111');

    const res = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email, otp: '999999' });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/attempt|remaining/i);

    const user = await getTestUser(email);
    expect(user.emailOTPAttempts).toBe(1);
  });

  it('after max attempts, account is locked and returns 429', async () => {
    const CORRECT_OTP = '555555';
    const WRONG_OTP   = '000000';
    const maxAttempts = config.otp.maxAttempts;
    const { email }   = await registerWithKnownOTP(CORRECT_OTP);

    for (let i = 0; i < maxAttempts; i++) {
      await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ email, otp: WRONG_OTP });
    }

    const lockedRes = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email, otp: WRONG_OTP });

    expect(lockedRes.status).toBe(429);
    expect(lockedRes.body.message).toMatch(/locked|wait/i);

    const user = await getTestUser(email);
    expect(user.otpLockedUntil).not.toBeNull();
    expect(new Date(user.otpLockedUntil) > new Date()).toBe(true);
  });

  it('locked account rejects the CORRECT OTP until lock expires', async () => {
    const CORRECT_OTP = '777777';
    const WRONG_OTP   = '111111';
    const maxAttempts = config.otp.maxAttempts;
    const { email }   = await registerWithKnownOTP(CORRECT_OTP);

    for (let i = 0; i < maxAttempts; i++) {
      await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ email, otp: WRONG_OTP });
    }

    const res = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email, otp: CORRECT_OTP });

    expect(res.status).toBe(429);
    expect(res.body.message).toMatch(/locked|wait/i);
  });

  it('resending OTP resets attempt counter and clears the lock', async () => {
    const WRONG_OTP   = '000001';
    const maxAttempts = config.otp.maxAttempts;
    const { email }   = await registerWithKnownOTP('123456');

    for (let i = 0; i < maxAttempts; i++) {
      await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ email, otp: WRONG_OTP });
    }

    const lockedCheck = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email, otp: WRONG_OTP });
    expect(lockedCheck.status).toBe(429);

    // Expire the OTP so resend is permitted
    const pgUser = await UserRepo.findByEmail(email);
    if (pgUser) {
      await UserRepo.updateById(pgUser.id, {
        email_otp_expiry: new Date(Date.now() - 1000),
      });
    }

    const resendRes = await request(app)
      .post('/api/v1/auth/resend-otp')
      .send({ email });
    expect(resendRes.status).toBe(200);

    const user = await getTestUser(email);
    expect(user.emailOTPAttempts).toBe(0);
    expect(user.otpLockedUntil).toBeNull();
  });

  it('correct OTP after previous failures resets attempt counter', async () => {
    const CORRECT_OTP = '246810';
    const WRONG_OTP   = '135791';
    const { email }   = await registerWithKnownOTP(CORRECT_OTP);

    await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email, otp: WRONG_OTP });

    const res = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email, otp: CORRECT_OTP });

    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeDefined();

    const user = await getTestUser(email);
    expect(user.emailOTPAttempts).toBe(0);
    expect(user.otpLockedUntil).toBeNull();
  });

  it('expired OTP returns 422 and does not increment attempt counter', async () => {
    const { email } = await registerWithKnownOTP('999888');

    const pgUser = await UserRepo.findByEmail(email);
    if (pgUser) {
      await UserRepo.updateById(pgUser.id, {
        email_otp_expiry: new Date(Date.now() - 1000),
      });
    }

    const res = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email, otp: '999888' });

    expect(res.status).toBe(422);
    expect(res.body.message).toMatch(/expired/i);

    const user = await getTestUser(email);
    expect(user.emailOTPAttempts).toBe(0);
  });

  it('unknown email returns generic error without revealing account existence', async () => {
    const res = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email: 'nobody@nowhere.test', otp: '123456' });

    expect(res.status).toBe(400);
    expect(res.body.message).not.toMatch(/not found|no account/i);
    expect(res.body.success).toBe(false);
  });

  it('sensitive OTP fields are never exposed in any response', async () => {
    const { email } = await registerWithKnownOTP('654321');

    const res = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email, otp: '000000' });

    const body = JSON.stringify(res.body);
    expect(body).not.toMatch(/emailVerificationOTP/);
    expect(body).not.toMatch(/email_otp_hash/);
    expect(body).not.toMatch(/otpLockedUntil/);
    expect(body).not.toMatch(/\$2[ab]\$/);
  });
});

// ─── Password Reset OTP Tests ─────────────────────────────────────────────────

describe('Password Reset — OTP Brute-Force Protection', () => {

  const createVerifiedUser = async () => {
    const payload = validUserPayload();
    await request(app).post('/api/v1/auth/register').send(payload);
    const pgUser = await UserRepo.findByEmail(payload.email);
    if (pgUser) {
      await UserRepo.activateAccount(pgUser.id);
    }
    return payload;
  };

  it('resets password with correct OTP on first attempt', async () => {
    const { email } = await createVerifiedUser();
    const CORRECT_OTP = '112233';
    await plantPasswordResetOTP(email, CORRECT_OTP);

    const res = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({
        email,
        otp:             CORRECT_OTP,
        newPassword:     'NewSecurePass1',
        confirmPassword: 'NewSecurePass1',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('wrong password-reset OTP increments passwordOTPAttempts', async () => {
    const { email } = await createVerifiedUser();
    await plantPasswordResetOTP(email, '998877');

    const res = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({
        email,
        otp:             '000001',
        newPassword:     'NewSecurePass1',
        confirmPassword: 'NewSecurePass1',
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/attempt|remaining/i);

    const user = await getTestUser(email);
    expect(user.passwordOTPAttempts).toBe(1);
  });

  it('password reset OTP locks account after max attempts', async () => {
    const WRONG_OTP   = '000002';
    const VALID_PASS  = 'NewSecurePass1';
    const maxAttempts = config.otp.maxAttempts;
    const { email }   = await createVerifiedUser();
    await plantPasswordResetOTP(email, '998877');

    for (let i = 0; i < maxAttempts; i++) {
      await request(app)
        .post('/api/v1/auth/reset-password')
        .send({ email, otp: WRONG_OTP, newPassword: VALID_PASS, confirmPassword: VALID_PASS });
    }

    const lockedRes = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ email, otp: WRONG_OTP, newPassword: VALID_PASS, confirmPassword: VALID_PASS });

    expect(lockedRes.status).toBe(429);
    expect(lockedRes.body.message).toMatch(/locked|wait/i);
  });

  it('forgot-password clears lock and resets passwordOTPAttempts', async () => {
    const WRONG_OTP   = '000003';
    const VALID_PASS  = 'NewSecurePass1';
    const maxAttempts = config.otp.maxAttempts;
    const { email }   = await createVerifiedUser();
    await plantPasswordResetOTP(email, '998877');

    for (let i = 0; i < maxAttempts; i++) {
      await request(app)
        .post('/api/v1/auth/reset-password')
        .send({ email, otp: WRONG_OTP, newPassword: VALID_PASS, confirmPassword: VALID_PASS });
    }

    // Expire the existing OTP so forgot-password allows a new one
    const pgUser = await UserRepo.findByEmail(email);
    if (pgUser) {
      await UserRepo.updateById(pgUser.id, {
        password_reset_otp_expiry: new Date(Date.now() - 1000),
      });
    }

    const forgotRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email });
    expect(forgotRes.status).toBe(200);

    const user = await getTestUser(email);
    expect(user.passwordOTPAttempts).toBe(0);
    expect(user.otpLockedUntil).toBeNull();
  });
});
