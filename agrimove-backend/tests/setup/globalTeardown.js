'use strict';

/**
 * Jest Global Teardown — runs ONCE after all test suites complete
 *
 * Responsibilities:
 *   1. Drop the test database (clean slate for next run)
 *   2. Close the MongoDB connection
 *
 * Why drop the entire database?
 *   Dropping is faster than deleting collection-by-collection.
 *   It guarantees no leftover test data exists for the next run.
 *   It is safe because globalSetup.js verifies the DB name contains "test".
 */

module.exports = async function globalTeardown() {
  const mongoose = require('mongoose');

  try {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  } catch (err) {
    // Teardown failures should not mask test failures
    console.warn(`[globalTeardown] Warning: ${err.message}`);
  }
};
