'use strict';

/**
 * Database Helper — Test Utilities
 *
 * Provides fast, safe collection cleanup for integration tests.
 * Uses mongoose.connection.db directly — the connection is established
 * in jest.setup.js beforeAll and beforeEach simply waits for readyState.
 *
 * PostgreSQL cleanup is NOT performed here because the test process
 * cannot reliably obtain PG credentials (PG_PASSWORD lives only in
 * the application .env, which is not loaded by the test runner).
 * Auth tests use unique timestamps in email addresses (see fixtures.js)
 * so stale PG rows from prior runs do not cause duplicate-email conflicts.
 */

const mongoose = require('mongoose');

/**
 * Wait until mongoose is connected (readyState === 1).
 * @param {number} maxWaitMs
 */
const waitForConnection = async (maxWaitMs = 10000) => {
  const start = Date.now();
  while (mongoose.connection.readyState !== 1) {
    if (Date.now() - start > maxWaitMs) {
      throw new Error(`MongoDB connection timeout after ${maxWaitMs}ms`);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
};

/**
 * Delete all documents from the specified MongoDB collections.
 * @param {...string} names - Collection names to clear
 */
const clearCollections = async (...names) => {
  await waitForConnection();
  const db = mongoose.connection.db;
  const ops = names.map((name) => db.collection(name).deleteMany({}));
  await Promise.all(ops);
};

/**
 * Clear all Sprint 3/4 MongoDB collections used by integration suites.
 * PostgreSQL tables are NOT cleared here — see module doc comment above.
 */
const clearAllCollections = () =>
  clearCollections(
    'users',
    'logisticsproviders',
    'drivers',
    'vehicles',
    'auditlogs'
  );

module.exports = { clearCollections, clearAllCollections, waitForConnection };
