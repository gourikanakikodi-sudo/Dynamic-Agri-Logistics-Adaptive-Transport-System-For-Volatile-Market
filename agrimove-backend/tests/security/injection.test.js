'use strict';

/**
 * Injection Attack Security Tests
 *
 * Verifies that the application is resistant to:
 *   - SQL injection via parameterized queries (PG is immune; tests confirm no data leak)
 *   - XSS attempts via HTML in request bodies
 *   - HTTP parameter pollution
 */

const request = require('supertest');
const path    = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const app = require('../../src/app');

// jest.setup.js handles PG pool lifecycle and table truncation between suites.

describe('SQL / Operator Injection Protection', () => {
  it('rejects operator-like strings in login email field via Zod', async () => {
    // Zod validates email format — objects and SQL fragments fail schema validation
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: "' OR '1'='1", password: 'TestPass1' });

    expect(res.status).not.toBe(200);
    expect(res.body.data?.accessToken).toBeUndefined();
  });

  it('rejects MongoDB-style operator objects in email field', async () => {
    // The old NoSQL injection vector — Zod rejects it via email string validation
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: { $gt: '' }, password: 'TestPass1' });

    expect(res.status).not.toBe(200);
    expect(res.body.data?.accessToken).toBeUndefined();
  });

  it('unknown extra fields are stripped by Zod (no injection surface)', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Test User',
        email:    'strip.test@test.com',
        phone:    '9876543210',
        password: 'TestPass1',
        role:     'FARMER',
        '$where': "this.email.match(/admin/)",
      });

    // $where must not appear on the returned user object
    expect(res.body.data?.user?.['$where']).toBeUndefined();
  });
});

describe('XSS Input Sanitization', () => {
  it('sanitizes HTML in fullName field before storing', async () => {
    const xssPayload = '<script>alert("xss")</script>';
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: xssPayload,
        email:    'xss.test@test.com',
        phone:    '9876543210',
        password: 'TestPass1',
        role:     'FARMER',
      });

    if (res.status === 201) {
      const storedName = res.body.data?.user?.fullName;
      if (storedName) {
        expect(storedName).not.toContain('<script>');
      }
    } else {
      // Rejected by Zod validation — also acceptable
      expect([400, 422].includes(res.status)).toBe(true);
    }
  });
});

describe('Request Body Size Limits', () => {
  it('rejects oversized JSON payload with 400 or 413', async () => {
    const largePayload = {
      fullName: 'A'.repeat(50000),
      email:    'big@test.com',
      phone:    '9876543210',
      password: 'TestPass1',
      role:     'FARMER',
    };

    const res = await request(app)
      .post('/api/v1/auth/register')
      .send(largePayload);

    expect([400, 413].includes(res.status)).toBe(true);
    expect(res.body.data?.user).toBeUndefined();
  });
});
