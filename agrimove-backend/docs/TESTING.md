# AgriMove — Testing Guide

## Test Infrastructure

| Tool | Purpose |
|---|---|
| Jest | Test runner, assertions, mocking |
| Supertest | HTTP integration testing against the Express app |
| MongoDB (local) | Real database for integration/security tests |

## Test Structure

```
tests/
├── unit/
│   ├── vehicleModel.test.js   → Vehicle year validation, GeoJSON
│   └── tokenUtils.test.js     → JWT generation, verification, rotation
├── integration/
│   ├── auth.test.js           → Registration, login, OTP, refresh, logout
│   └── health.test.js         → /health, /ready, requestId, security headers
├── security/
│   ├── idor.test.js           → Cross-provider IDOR, RBAC, unauthenticated access
│   └── injection.test.js      → NoSQL injection, XSS, body size limits
├── helpers/
│   ├── auth.helper.js         → createTestUser(), createTestProvider(), authHeader()
│   ├── db.helper.js           → clearAllCollections(), waitForConnection()
│   └── fixtures.js            → Valid test payloads
└── setup/
    ├── globalSetup.js         → Runs once before all suites: load .env.test, verify DB name
    ├── globalTeardown.js      → Runs once after all suites: drop test DB
    └── jest.setup.js          → Runs before each test file: ensure DB connection
```

## Running Tests

```bash
# All tests
npm test

# Specific suites
npm run test:unit      # Unit tests only (fast, no DB required)
npm run test:int       # Integration tests
npm run test:sec       # Security/IDOR tests

# Coverage report
npm run test:cover
```

## Test Environment Isolation

- Tests use `.env.test` — committed, safe placeholder values
- Test database: `mongodb://127.0.0.1:27017/agrimove_test`
- The global setup **refuses to connect** to any database whose name doesn't contain "test"
- `BCRYPT_SALT_ROUNDS=4` in tests (real bcrypt, faster)
- Rate limits are set high (1000/100) in `.env.test` so tests are not blocked
- Never use `.env` (production config) during tests

## Writing New Tests

### Integration Test Template

```js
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
  await clearAllCollections(); // Start each test with clean DB
});

afterAll(async () => {
  await clearAllCollections();
  await mongoose.connection.close();
});

describe('My Feature', () => {
  it('does something', async () => {
    const res = await request(app)
      .post('/api/v1/some-endpoint')
      .send({ ... });
    expect(res.status).toBe(200);
  });
});
```

### Using Auth Helpers

```js
const { createTestUser, createTestProvider, authHeader } = require('../helpers/auth.helper');

it('authenticated endpoint works', async () => {
  const { accessToken } = await createTestUser(app, { role: 'FARMER' });
  const res = await request(app)
    .get('/api/v1/users/me')
    .set('Authorization', authHeader(accessToken));
  expect(res.status).toBe(200);
});
```

## Coverage Targets

Minimum coverage thresholds (from `jest.config.js`):

| Metric | Threshold |
|---|---|
| Branches | 60% |
| Functions | 60% |
| Lines | 60% |
| Statements | 60% |

Coverage targets will increase as the test suite grows through Sprint 5+.

## CI Integration

Tests run automatically on every push and pull request via `.github/workflows/ci.yml`.
The pipeline runs unit tests, integration tests, and security tests in separate jobs.
A failing test blocks the merge.
