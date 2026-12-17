'use strict';

/**
 * Jest Configuration — AgriMove Backend
 *
 * Test environment isolation:
 *   - Uses .env.test for all test runs (not .env, never production)
 *   - Tests run against PostgreSQL database PG_DATABASE=agrimove_test
 *   - globalSetup refuses any database whose name lacks "test" and applies
 *     all pending migrations before the first suite
 *   - Rate limiting is configured for high throughput in tests via .env.test
 *   - BCRYPT_SALT_ROUNDS=4 in tests for speed (still uses real bcrypt)
 *
 * Test structure:
 *   tests/
 *   ├── unit/          → Service logic, validators, utilities
 *   ├── integration/   → API endpoints via Supertest + real PostgreSQL
 *   ├── security/      → IDOR, auth bypass, injection attempts
 *   ├── helpers/       → Reusable factories and auth helpers
 *   └── setup/         → Global Jest setup/teardown
 */

module.exports = {
  // Use Node.js environment (not jsdom — this is a backend project)
  testEnvironment: 'node',

  // Test file discovery — include all test files recursively
  testMatch: [
    '<rootDir>/tests/**/*.test.js',
    '<rootDir>/tests/**/*.spec.js',
  ],

  // Global setup/teardown
  globalSetup:    '<rootDir>/tests/setup/globalSetup.js',
  globalTeardown: '<rootDir>/tests/setup/globalTeardown.js',
  setupFilesAfterEnv: ['<rootDir>/tests/setup/jest.setup.js'],

  // Timeout — 30s for integration tests that do DB operations + email/OTP flows
  testTimeout: 30000,

  // Coverage configuration
  collectCoverageFrom: [
    'src/**/*.js',
    '!src/config/logger.js',   // Winston config — no unit test value
    '!src/config/morgan.js',   // HTTP logger — tested via integration
    '!src/**/*.constants.js',  // Constants — no logic to test
    '!src/archive/**',         // Archived Mongo-era code — not runtime, never imported
    '!src/db/migrate.js',      // CLI runner — executed as a subprocess (globalSetup/CI), invisible to Istanbul
    '!src/db/verify_5d.js',    // Dead ad-hoc checker — referenced nowhere
    '!src/db/verify_auth_pg.js', // Dead ad-hoc checker — referenced nowhere
  ],
  coverageThreshold: {
    global: {
      branches:   60,
      functions:  60,
      lines:      60,
      statements: 60,
    },
  },
  coverageReporters: ['text', 'text-summary', 'lcov', 'html', 'json-summary'],

  // Verbose output for CI clarity
  verbose: true,

  // Force exit after all tests complete (avoids hanging async operations)
  forceExit: true,

  // Detect open handles (useful for diagnosing test hangs)
  detectOpenHandles: true,

  // Module name mapping (if needed for path aliases)
  // moduleNameMapper: {},
};
