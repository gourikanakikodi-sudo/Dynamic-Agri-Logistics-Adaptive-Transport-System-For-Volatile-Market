'use strict';

/**
 * PostgreSQL Connection Pool
 *
 * Provides a shared pg.Pool instance for the entire application.
 * PostgreSQL is being introduced alongside MongoDB — both run simultaneously
 * during the migration phase. Business services still use MongoDB; this pool
 * is used only by the migration runner and new pg-based repositories.
 *
 * Configuration: all values come from PG_* environment variables.
 * The pool is lazy — it does not connect until the first query is executed.
 *
 * Usage:
 *   const { pgPool } = require('./postgres');
 *   const result = await pgPool.query('SELECT NOW()');
 *
 * Pool lifecycle:
 *   Call connectPG() at server startup (optional check/log).
 *   Call disconnectPG() during graceful shutdown.
 */

const { Pool } = require('pg');
const logger   = require('./logger');

// ─── Build connection config from environment ─────────────────────────────────
// Supports both a connection string (DATABASE_URL) and individual vars.
// Individual vars take precedence over the connection string when both are set.

const buildPoolConfig = () => {
  const {
    PG_HOST,
    PG_PORT,
    PG_DATABASE,
    PG_USER,
    PG_PASSWORD,
    PG_SSL,
    DATABASE_URL,
  } = process.env;

  // If a full connection string is provided, use it
  if (DATABASE_URL && !PG_HOST) {
    return {
      connectionString: DATABASE_URL,
      ssl: PG_SSL === 'true' ? { rejectUnauthorized: false } : false,
      max:             parseInt(process.env.PG_POOL_MAX, 10)  || 10,
      idleTimeoutMillis: parseInt(process.env.PG_IDLE_TIMEOUT, 10) || 30000,
      connectionTimeoutMillis: parseInt(process.env.PG_CONN_TIMEOUT, 10) || 5000,
    };
  }

  // Individual connection parameters
  return {
    host:     PG_HOST     || 'localhost',
    port:     parseInt(PG_PORT, 10) || 5432,
    database: PG_DATABASE || 'agrimove',
    user:     PG_USER     || 'postgres',
    password: PG_PASSWORD || '',
    ssl:      PG_SSL === 'true' ? { rejectUnauthorized: false } : false,
    max:             parseInt(process.env.PG_POOL_MAX, 10)  || 10,
    idleTimeoutMillis: parseInt(process.env.PG_IDLE_TIMEOUT, 10) || 30000,
    connectionTimeoutMillis: parseInt(process.env.PG_CONN_TIMEOUT, 10) || 5000,
  };
};

// ─── Singleton pool ───────────────────────────────────────────────────────────
// Created once at module load — never re-created during application lifetime.
const pgPool = new Pool(buildPoolConfig());

// ─── Pool event listeners ─────────────────────────────────────────────────────

pgPool.on('connect', () => {
  logger.debug('PostgreSQL: new client connected to pool');
});

pgPool.on('error', (err) => {
  logger.error('PostgreSQL pool idle client error', { error: err.message });
});

// ─── connectPG — startup verification ────────────────────────────────────────
/**
 * Verifies the pool can reach the database by running a lightweight query.
 * Called during server startup. Logs the result but does NOT crash the server
 * if PostgreSQL is unavailable — MongoDB is still the active database.
 *
 * This behaviour is intentional during the migration phase:
 *   - MongoDB must be available     → server refuses to start (existing behaviour)
 *   - PostgreSQL must be available  → warning logged, server continues
 */
const connectPG = async () => {
  let client;
  try {
    client = await pgPool.connect();
    const { rows } = await client.query(
      "SELECT current_database() AS db, version() AS pg_version"
    );
    const { db, pg_version } = rows[0];
    logger.info(`PostgreSQL connected: database="${db}" | ${pg_version.split(' ').slice(0, 2).join(' ')}`);
  } catch (err) {
    logger.warn(
      `PostgreSQL unavailable: ${err.message} — continuing with MongoDB only (migration phase)`
    );
  } finally {
    if (client) {client.release();}
  }
};

// ─── disconnectPG — graceful shutdown ─────────────────────────────────────────
const disconnectPG = async () => {
  try {
    await pgPool.end();
    logger.info('PostgreSQL connection pool closed gracefully');
  } catch (err) {
    logger.error('Error closing PostgreSQL pool', { error: err.message });
  }
};

module.exports = { pgPool, connectPG, disconnectPG };
