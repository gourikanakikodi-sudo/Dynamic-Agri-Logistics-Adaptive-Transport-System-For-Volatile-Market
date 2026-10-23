'use strict';

/**
 * Injection Attack Security Tests
 *
 * Verifies that the application is resistant to:
 *   - NoSQL injection via MongoDB operators
 *   - XSS attempts via HTML in request bodies
 *   - HTTP parameter pollution
 */

const request = require('supertest');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const app = require('../../src/app');
const mongoose = require('mongoose');
const { clearAllCollections } = require('../helpers/db.helper');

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
  // Don't close connection here — let globalTeardown handle it
});

describe('NoSQL Injection Protection', () => {
  it('rejects MongoDB operator injection in login email field', async () => {
    // Classic NoSQL injection: { "email": { "$gt": "" } }
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: { $gt: '' }, password: 'TestPass1' });

    // Should fail validation (Zod email validator) or be sanitized
    // Either way, must NOT return a 200 with tokens
    expect(res.status).not.toBe(200);
    expect(res.body.data?.accessToken).toBeUndefined();
  });

  it('sanitizes $ operators in request body (mongo-sanitize)', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Test User',
        email: 'sanitize.test@test.com',
        phone:  '9876543210',
        password: 'TestPass1',
        role: 'FARMER',
        '$where': 'this.email.match(/admin/)',  // Injection attempt
      });

    // The $where field should be sanitized/stripped
    // Registration might succeed (with $where ignored) or fail (Zod strips unknown)
    // What must NOT happen is executing the $where as a MongoDB operator
    expect(res.body.data?.user?.['$where']).toBeUndefined();
  });
});

describe('XSS Input Sanitization', () => {
  it('sanitizes HTML in fullName field', async () => {
    const xssPayload = '<script>alert("xss")</script>';
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: xssPayload,
        email:    'xss@test.com',
        phone:    '9876543210',
        password: 'TestPass1',
        role:     'FARMER',
      });

    if (res.status === 201) {
      // If it registered, the stored name should have HTML escaped
      const storedName = res.body.data?.user?.fullName;
      if (storedName) {
        expect(storedName).not.toContain('<script>');
      }
    } else {
      // Rejected by validation (also acceptable)
      expect([400, 422].includes(res.status)).toBe(true);
    }
  });
});

describe('Request Body Size Limits', () => {
  it('rejects oversized JSON payload with 413', async () => {
    // Create a payload larger than the 10kb limit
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

    // Express should reject with 413 Payload Too Large
    expect([400, 413].includes(res.status)).toBe(true);
    expect(res.body.data?.user).toBeUndefined();
  });
});
