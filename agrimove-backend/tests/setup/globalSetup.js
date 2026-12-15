'use strict';

/**
 * Jest Global Setup — runs ONCE before all test suites.
 *
 * Responsibilities:
 *   1. Load .env.test
 *   2. Verify the PG test database name contains "test" (safety guard)
 *   3. Run all pending DB migrations against the test database
 *   4. Record the PG pool reference so globalTeardown can close it
 */

const path = require('path');

module.exports = async function globalSetup() {
  const dotenv = require('dotenv');
  dotenv.config({ path: path.join(__dirname, '../../.env.test') });

  // Safety: refuse to run against a DB not named *test*
  const dbName = process.env.PG_DATABASE || '';
  if (!dbName.includes('test')) {
    throw new Error(
      `Test PG_DATABASE must include "test" in the name. Got: "${dbName}"\n` +
      'Set PG_DATABASE=agrimove_test in .env.test'
    );
  }

  // Run migrations so the test schema is current
  const { Pool } = require('pg');
  const pool = new Pool({
    host:     process.env.PG_HOST     || 'localhost',
    port:     parseInt(process.env.PG_PORT, 10) || 5432,
    database: process.env.PG_DATABASE,
    user:     process.env.PG_USER     || 'postgres',
    password: process.env.PG_PASSWORD || '',
    ssl:      false,
  });

  try {
    // Quick connectivity check
    await pool.query('SELECT 1');
  } catch (err) {
    await pool.end();
    throw new Error(
      `[globalSetup] Cannot connect to test PostgreSQL (${dbName}): ${err.message}\n` +
      'Make sure PostgreSQL is running and the agrimove_test database exists.'
    );
  }

  // Run the migrate script using the test DB credentials
  // We spawn it rather than require() to avoid module-cache pollution.
  const { execSync } = require('child_process');
  const migrateScript = path.join(__dirname, '../../src/db/migrate.js');
  try {
    execSync(`node "${migrateScript}"`, {
      env:   { ...process.env },
      stdio: 'pipe',
    });
  } catch (migErr) {
    await pool.end();
    throw new Error(`[globalSetup] Migration failed: ${migErr.stderr?.toString() || migErr.message}`);
  }

  await pool.end();

  process.env.TEST_PG_DATABASE = dbName;
};
