'use strict';

/**
 * OTP Brute-Force Protection — Integration Tests
 *
 * Verifies that the OTP attempt tracking and lockout mechanism works correctly.
 * These tests manipulate the OTP config via environment variables set in .env.test.
 *
 * Test scenarios:
 *   1. Correct OTP on first attempt → succeeds, clears attempts
 *   2. Wrong OTP increments attempt counter
 *   3. After max attempts, account is locked
 *   4. Locked account rejects further attempts (even correct OTP)
 *   5. Generating a new OTP (resend/forgot-password) clears lock + resets counter
 *   6. Expired OTP returns appropriate error (not locked)
 *   7. Unknown email is handled without enumeration
 *   8. Password reset OTP brute-force is also protected
 */

const request  = require('supertest');
const path     = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const app      = require('../../src/app');
const mongoose = require('mongoose');
const User     = require('../../src/modules/users/user.model');
const UserRepo = require('../../src/db/repositories/user.repository');
const config   = require('../../src/config/env');
const { clearAllCollections, waitForConnection } = require('../helpers/db.helper');
const { validUserPayload } = require('../helpers/fixtures');
const { hashOTP, getOTPExpiry } = require('../../src/utils/generateOTP');

// ─── Helpers ──────────────────────────────────────────────────────────────────

const getTestUser = async (email) => {
  const pgUser = await UserRepo.findByEmail(email, { withOTP: true });
  if (pgUser) {
    return pgUser;
  }
  return User.findOne({ email }).select('+emailOTPAttempts +otpLockedUntil +passwordOTPAttempts').lean();
};

/**
 * Registers a user and plants a known OTP directly in the DB
 * (bypassing email delivery) so tests can control the OTP value.
 */
const registerWithKnownOTP = async (knownOTP) => {
  const payload = validUserPayload();

  // Register via API
  const res = await request(app).post('/api/v1/auth/register').send(payload);
  expect(res.status).toBe(201);

  const hashedOTP = await hashOTP(knownOTP);
  const expiry    = getOTPExpiry();

  // Overwrite the OTP with our known value and reset attempt counters in PG and Mongo
  const pgUser = await UserRepo.findByEmail(payload.email);
  if (pgUser) {
    await UserRepo.updateById(pgUser.id, {
      email_otp_hash:     hashedOTP,
      email_otp_expiry:   expiry,
      email_otp_attempts: 0,
      otp_locked_until:   null,
    });
  }

  await User.updateOne(
    { email: payload.email },
    {
      $set: {
        emailVerificationOTP:       hashedOTP,
        emailVerificationOTPExpiry: expiry,
        emailOTPAttempts:           0,
        otpLockedUntil:             null,
      },
    }
  );

  return { email: payload.email, password: payload.password, otp: knownOTP };
};

/**
 * Plants a known password-reset OTP for a verified user.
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

  await User.updateOne(
    { email },
    {
      $set: {
        passwordResetOTP:       hashedOTP,
        passwordResetOTPExpiry: expiry,
        passwordOTPAttempts:    0,
        otpLockedUntil:         null,
      },
    }
  );
};

// ─── Setup / Teardown ─────────────────────────────────────────────────────────

beforeAll(async () => {
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(process.env.MONGODB_URI);
  }
  await waitForConnection();
});

beforeEach(async () => {
  await clearAllCollections();
});

afterAll(async () => {
  await clearAllCollections();
});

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
    expect(res.body.success).toBe(false);
    // Should mention remaining attempts
    expect(res.body.message).toMatch(/attempt|remaining/i);

    // Verify counter was incremented in DB
    const user = await getTestUser(email);
    expect(user.emailOTPAttempts).toBe(1);
  });

  it('after max attempts, account is locked and returns 429', async () => {
    const CORRECT_OTP    = '555555';
    const WRONG_OTP      = '000000';
    const maxAttempts    = config.otp.maxAttempts; // 5 in test env
    const { email }      = await registerWithKnownOTP(CORRECT_OTP);

    // Exhaust all attempts
    for (let i = 0; i < maxAttempts; i++) {
      const res = await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ email, otp: WRONG_OTP });
      // Last attempt should still get 429 on or after the threshold
      if (i < maxAttempts - 1) {
        expect(res.status).toBe(400);
      }
    }

    // Now account should be locked
    const lockedRes = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email, otp: WRONG_OTP });

    expect(lockedRes.status).toBe(429);
    expect(lockedRes.body.message).toMatch(/locked|wait/i);

    // Verify lock is set in DB
    const user = await getTestUser(email);
    expect(user.otpLockedUntil).not.toBeNull();
    expect(new Date(user.otpLockedUntil) > new Date()).toBe(true);
  });

  it('locked account rejects the CORRECT OTP until lock expires', async () => {
    const CORRECT_OTP = '777777';
    const WRONG_OTP   = '111111';
    const maxAttempts = config.otp.maxAttempts;
    const { email }   = await registerWithKnownOTP(CORRECT_OTP);

    // Lock the account
    for (let i = 0; i < maxAttempts; i++) {
      await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ email, otp: WRONG_OTP });
    }

    // Even the correct OTP should be rejected while locked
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

    // Lock the account
    for (let i = 0; i < maxAttempts; i++) {
      await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ email, otp: WRONG_OTP });
    }

    // Confirm locked
    const lockedCheck = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email, otp: WRONG_OTP });
    expect(lockedCheck.status).toBe(429);

    // Force OTP to be expired so resend is permitted
    const pgUser = await UserRepo.findByEmail(email);
    if (pgUser) {
      await UserRepo.updateById(pgUser.id, {
        email_otp_expiry: new Date(Date.now() - 1000),
      });
    }
    await User.updateOne(
      { email },
      { $set: { emailVerificationOTPExpiry: new Date(Date.now() - 1000) } }
    );

    // Resend OTP — this should clear the lock
    const resendRes = await request(app)
      .post('/api/v1/auth/resend-otp')
      .send({ email });
    expect(resendRes.status).toBe(200);

    // Verify DB — counter and lock should be cleared
    const user = await getTestUser(email);
    expect(user.emailOTPAttempts).toBe(0);
    expect(user.otpLockedUntil).toBeNull();
  });

  it('correct OTP after previous failures resets attempt counter', async () => {
    const CORRECT_OTP = '246810';
    const WRONG_OTP   = '135791';
    const { email }   = await registerWithKnownOTP(CORRECT_OTP);

    // One failed attempt
    await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email, otp: WRONG_OTP });

    // Now succeed
    const res = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email, otp: CORRECT_OTP });

    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeDefined();

    // Counter should be cleared
    const user = await getTestUser(email);
    expect(user.emailOTPAttempts).toBe(0);
    expect(user.otpLockedUntil).toBeNull();
  });

  it('expired OTP returns 422 (not 429) and does not count as failed attempt', async () => {
    const { email } = await registerWithKnownOTP('999888');

    // Expire the OTP
    const pgUser = await UserRepo.findByEmail(email);
    if (pgUser) {
      await UserRepo.updateById(pgUser.id, {
        email_otp_expiry: new Date(Date.now() - 1000),
      });
    }
    await User.updateOne(
      { email },
      { $set: { emailVerificationOTPExpiry: new Date(Date.now() - 1000) } }
    );

    const res = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email, otp: '999888' });

    expect(res.status).toBe(422);
    expect(res.body.message).toMatch(/expired/i);

    // Attempt counter should not have been incremented for an expiry check
    const user = await getTestUser(email);
    expect(user.emailOTPAttempts).toBe(0);
  });

  it('unknown email returns a generic error without revealing account existence', async () => {
    const res = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email: 'nobody@nowhere.test', otp: '123456' });

    expect(res.status).toBe(400);
    // Must not say "account not found" or "no account" — prevents enumeration
    expect(res.body.message).not.toMatch(/not found|no account/i);
    expect(res.body.success).toBe(false);
  });

  it('sensitive OTP fields are never exposed in any response', async () => {
    const { email } = await registerWithKnownOTP('654321');

    const res = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email, otp: '000000' }); // wrong OTP

    const body = JSON.stringify(res.body);
    expect(body).not.toMatch(/emailVerificationOTP/);
    expect(body).not.toMatch(/emailOTPAttempts/);
    expect(body).not.toMatch(/otpLockedUntil/);
    expect(body).not.toMatch(/passwordOTPAttempts/);
    expect(body).not.toMatch(/\$2[ab]\$/);  // bcrypt hash pattern
  });
});

// ─── Password Reset OTP Tests ─────────────────────────────────────────────────

describe('Password Reset — OTP Brute-Force Protection', () => {

  // Helper: create a verified user
  const createVerifiedUser = async () => {
    const payload = validUserPayload();
    await request(app).post('/api/v1/auth/register').send(payload);
    const pgUser = await UserRepo.findByEmail(payload.email);
    if (pgUser) {
      await UserRepo.activateAccount(pgUser.id);
    }
    await User.updateOne(
      { email: payload.email },
      { $set: { isEmailVerified: true, status: 'ACTIVE' } }
    );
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
    const WRONG_OTP      = '000002';
    const VALID_PASSWORD = 'NewSecurePass1';   // meets zPassword: 8+ chars, upper+lower+digit
    const maxAttempts    = config.otp.maxAttempts;
    const { email }      = await createVerifiedUser();
    await plantPasswordResetOTP(email, '998877');

    for (let i = 0; i < maxAttempts; i++) {
      await request(app)
        .post('/api/v1/auth/reset-password')
        .send({ email, otp: WRONG_OTP, newPassword: VALID_PASSWORD, confirmPassword: VALID_PASSWORD });
    }

    const lockedRes = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ email, otp: WRONG_OTP, newPassword: VALID_PASSWORD, confirmPassword: VALID_PASSWORD });

    expect(lockedRes.status).toBe(429);
    expect(lockedRes.body.message).toMatch(/locked|wait/i);
  });

  it('forgot-password clears lock and resets passwordOTPAttempts', async () => {
    const WRONG_OTP      = '000003';
    const VALID_PASSWORD = 'NewSecurePass1';
    const maxAttempts    = config.otp.maxAttempts;
    const { email }      = await createVerifiedUser();
    await plantPasswordResetOTP(email, '998877');

    // Lock via failed attempts
    for (let i = 0; i < maxAttempts; i++) {
      await request(app)
        .post('/api/v1/auth/reset-password')
        .send({ email, otp: WRONG_OTP, newPassword: VALID_PASSWORD, confirmPassword: VALID_PASSWORD });
    }

    // Force existing OTP to expire so forgot-password allows a new OTP
    const pgUser = await UserRepo.findByEmail(email);
    if (pgUser) {
      await UserRepo.updateById(pgUser.id, {
        password_reset_otp_expiry: new Date(Date.now() - 1000),
      });
    }
    await User.updateOne(
      { email },
      { $set: { passwordResetOTPExpiry: new Date(Date.now() - 1000) } }
    );

    // Request a new OTP
    const forgotRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email });
    expect(forgotRes.status).toBe(200);

    // Verify DB — counter and lock cleared
    const user = await getTestUser(email);
    expect(user.passwordOTPAttempts).toBe(0);
    expect(user.otpLockedUntil).toBeNull();
  });
});
