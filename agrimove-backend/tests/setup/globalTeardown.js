'use strict';

/**
 * Jest Global Teardown — runs ONCE after all test suites complete.
 *
 * Closes the PostgreSQL connection pool so Jest can exit cleanly
 * (without this, the open pool keeps the process alive).
 */

module.exports = async function globalTeardown() {
  try {
    const { pgPool } = require('../../src/config/postgres');
    await pgPool.end();
  } catch (err) {
    // Teardown failures should not mask test failures
    console.warn(`[globalTeardown] Warning: ${err.message}`);
  }
};
