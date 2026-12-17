# AgriMove — Testing Guide

## Test Infrastructure

| Tool | Purpose |
|---|---|
| Jest | Test runner, assertions, mocking |
| Supertest | HTTP integration testing against the Express app |
| PostgreSQL (`agrimove_test`) | Real database for integration/security tests |

## Test Structure

```
tests/
├── unit/
│   ├── vehicleModel.test.js   → Vehicle year / capacity validation (Zod)
│   └── tokenUtils.test.js     → JWT generation, verification, rotation
├── integration/
│   ├── auth.test.js           → Registration, login, OTP, refresh, logout
│   ├── health.test.js         → /health, /ready (PG), requestId, security headers
│   ├── otp-bruteforce.test.js → OTP attempt limits and lockout (PG)
│   └── socket.test.js         → Socket.IO JWT authentication (PG)
├── security/
│   ├── idor.test.js           → Cross-provider IDOR, RBAC, unauthenticated access
│   └── injection.test.js      → Injection attempts, XSS, body size limits
├── helpers/
│   ├── auth.helper.js         → createTestUser(), createTestProvider(), authHeader()
│   ├── db.helper.js           → clearTables(), clearAllTables()
│   └── fixtures.js            → Valid test payloads
└── setup/
    ├── globalSetup.js         → Runs once before all suites: load .env.test, verify PG DB name, run migrations
    ├── globalTeardown.js      → Runs once after all suites: close PG pool
    └── jest.setup.js          → Runs before/after each test file: truncate all tables
```

## Prerequisites

1. PostgreSQL running locally (or via Docker)
2. Create the test database:
   ```sql
   CREATE DATABASE agrimove_test;
   ```
3. Copy `.env.test` and set `PG_PASSWORD` if your local Postgres requires one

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

- Tests use `.env.test` — committed, safe placeholder values, **no real secrets**
- Test database: `PG_DATABASE=agrimove_test` — the global setup **refuses to run** against any DB whose name doesn't contain "test"
- `BCRYPT_SALT_ROUNDS=4` in tests (real bcrypt, just faster)
- Rate limits set high (1000/100) in `.env.test` so tests are never blocked
- **Never** let tests connect to the production `agrimove` database
- Table data is wiped via `TRUNCATE ... RESTART IDENTITY CASCADE` in `jest.setup.js` after each suite

## Writing New Tests

### Integration Test Template

```js
'use strict';

const request  = require('supertest');
const path     = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const app      = require('../../src/app');
const UserRepo = require('../../src/db/repositories/user.repository');

// jest.setup.js (via setupFilesAfterEnv) handles PG pool lifecycle
// and table truncation — no manual beforeAll/afterAll needed.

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

## Coverage

```bash
npm run test:cover   # full suite with coverage (local)
npm run test:ci      # serialized run with coverage — same command CI uses
```

Jest writes `coverage/lcov.info`, `coverage/coverage-summary.json` and an HTML
report. The CI coverage job prints the statement/branch/function/line totals and
uploads them as the `backend-coverage` artifact.

Minimum coverage thresholds (from `jest.config.js`):

| Metric | Threshold |
|---|---|
| Branches | 60% |
| Functions | 60% |
| Lines | 60% |
| Statements | 60% |

Coverage targets will increase as more phases are delivered.

## CI Integration

Tests run automatically on every push and pull request via `.github/workflows/ci.yml`.
The pipeline spins up a PostgreSQL service, runs unit tests, integration tests, and
security tests in separate jobs, then executes the full serialized suite with coverage.
A failing test or a coverage threshold breach blocks the merge.
