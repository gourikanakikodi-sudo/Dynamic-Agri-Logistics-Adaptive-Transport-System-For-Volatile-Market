'use strict';

const request = require('supertest');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const app = require('../../src/app');
const mongoose = require('mongoose');

beforeAll(async () => {
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(process.env.MONGODB_URI);
  }
});

afterAll(async () => {
  // Don't close connection — let globalTeardown handle it
});

describe('GET /health', () => {
  it('returns 200 with healthy status', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.status).toBe('healthy');
    expect(res.body.service).toBe('AgriMove API');
    expect(res.body.timestamp).toBeDefined();
    expect(res.body.uptime).toBeGreaterThanOrEqual(0);
  });

  it('includes X-Request-Id header in response', async () => {
    const res = await request(app).get('/health');
    expect(res.headers['x-request-id']).toBeDefined();
    expect(res.headers['x-request-id']).toMatch(/^agrimove-/);
  });

  it('accepts and echoes X-Request-Id from upstream proxy', async () => {
    const upstreamId = 'upstream-proxy-id-abc123';
    const res = await request(app)
      .get('/health')
      .set('X-Request-Id', upstreamId);
    expect(res.headers['x-request-id']).toBe(upstreamId);
  });
});

describe('GET /ready', () => {
  it('returns 200 with ready status when DB is connected', async () => {
    const res = await request(app).get('/ready');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.status).toBe('ready');
    expect(res.body.database).toBe('connected');
  });
});

describe('GET /api/v1', () => {
  it('returns 200 with route info', async () => {
    const res = await request(app).get('/api/v1');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.modules).toBeDefined();
  });
});

describe('404 — Unknown Routes', () => {
  it('returns 404 for an unregistered route', async () => {
    const res = await request(app).get('/nonexistent-route-agrimove');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  it('includes requestId in 404 error response', async () => {
    const res = await request(app).get('/this/does/not/exist');
    expect(res.status).toBe(404);
    expect(res.body.requestId).toBeDefined();
  });
});

describe('Security Headers', () => {
  it('has X-Content-Type-Options: nosniff', async () => {
    const res = await request(app).get('/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('has X-Frame-Options header', async () => {
    const res = await request(app).get('/health');
    expect(res.headers['x-frame-options']).toBeDefined();
  });
});
