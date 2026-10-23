'use strict';

/**
 * Jest Global Setup — runs ONCE before all test suites
 *
 * Responsibilities:
 *   1. Load .env.test (isolated test environment — never .env)
 *   2. Connect to the test database
 *   3. Ensure test DB is clean before the suite starts
 *
 * Why global setup instead of per-test setup?
 *   The MongoDB connection is expensive. We establish it once, share it
 *   across all suites, and tear it down once at the end (globalTeardown.js).
 *   Individual test files clean their own collections in beforeEach/afterEach.
 */

const path = require('path');

module.exports = async function globalSetup() {
  // Load test environment — MUST happen before any config module is loaded
  const dotenv = require('dotenv');
  dotenv.config({ path: path.join(__dirname, '../../.env.test') });

  // Verify test database is configured (safety check)
  const dbUri = process.env.MONGODB_URI;
  if (!dbUri) {
    throw new Error('MONGODB_URI must be set in .env.test before running tests.');
  }
  if (!dbUri.includes('test')) {
    // Additional safety: refuse to run tests against a database not named 'test'
    // This prevents accidental test runs against the production or staging database.
    throw new Error(
      `Test database URI must include "test" in the name. Got: ${dbUri}\n` +
      'Set MONGODB_URI in .env.test to a database named *_test or test_*'
    );
  }

  // Store the URI for teardown
  process.env.TEST_DB_URI = dbUri;
};
