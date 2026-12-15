'use strict';

/**
 * Jest Setup File — runs before EACH test file.
 *
 * Responsibilities:
 *   1. Ensure .env.test is loaded (belt-and-suspenders — globalSetup also does this)
 *   2. Expose a global pgPool for helpers that need it
 *   3. Truncate all test tables between suites to prevent data bleed
 */

const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../../.env.test') });

const { pgPool } = require('../../src/config/postgres');

// Make the pool accessible in test files via global.pgPool
global.pgPool = pgPool;

/**
 * Truncate all application tables in dependency order before each suite.
 * Uses TRUNCATE ... CASCADE so FK constraints don't block the wipe.
 */
beforeAll(async () => {
  // Verify connectivity
  await pgPool.query('SELECT 1');
});

afterAll(async () => {
  // Clean up test data created by this suite — truncate in FK-safe order.
  await pgPool.query(`
    TRUNCATE TABLE
      tracking_events,
      invoices,
      trips,
      bookings,
      quotations,
      transport_requests,
      vehicles,
      drivers,
      provider_documents,
      logistics_providers,
      audit_logs,
      users
    RESTART IDENTITY CASCADE
  `).catch(() => {
    // If some tables don't exist yet (pre-migration), ignore
  });
});
