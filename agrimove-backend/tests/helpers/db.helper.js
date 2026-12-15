'use strict';

/**
 * Database Helper — Test Utilities (PostgreSQL)
 *
 * Provides fast, safe table cleanup for integration tests.
 * Uses the shared pgPool from src/config/postgres.
 *
 * All helpers truncate rows with RESTART IDENTITY CASCADE so
 * sequences reset and foreign keys don't block the wipe.
 */

const { pgPool } = require('../../src/config/postgres');

/**
 * Truncate specific tables in a single statement.
 * Table names are allowlisted below — never interpolated from user input.
 *
 * @param {...string} tableNames
 */
const clearTables = async (...tableNames) => {
  if (!tableNames.length) { return; }

  const allowed = new Set([
    'users', 'logistics_providers', 'provider_documents',
    'drivers', 'driver_locations', 'vehicles',
    'crops', 'transport_requests', 'quotations',
    'bookings', 'trips', 'tracking_events',
    'invoices', 'audit_logs', 'reviews',
    'pricing_config',
  ]);

  const invalid = tableNames.filter((t) => !allowed.has(t));
  if (invalid.length) {
    throw new Error(`clearTables: unknown table(s): ${invalid.join(', ')}`);
  }

  await pgPool.query(
    `TRUNCATE TABLE ${tableNames.join(', ')} RESTART IDENTITY CASCADE`
  );
};

/**
 * Clear all application tables used by integration / security suites.
 * Truncates in dependency order (most-dependent first).
 */
const clearAllTables = () =>
  clearTables(
    'tracking_events',
    'invoices',
    'trips',
    'bookings',
    'quotations',
    'transport_requests',
    'vehicles',
    'drivers',
    'provider_documents',
    'logistics_providers',
    'audit_logs',
    'users'
  );

module.exports = { clearTables, clearAllTables };
