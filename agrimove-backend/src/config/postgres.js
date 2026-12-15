'use strict';

/**
 * PostgreSQL Connection Pool
 *
 * Provides a shared pg.Pool instance for the entire application.
 * PostgreSQL is the sole database for AgriMove — MongoDB has been removed.
 *
 * Configuration: all values come from PG_* environment variables or DATABASE_URL.
 * The pool is lazy — it does not connect until the first query is executed.
 *
 * Usage:
 *   const { pgPool } = require('./postgres');
 *   const result = await pgPool.query('SELECT NOW()');
 *
 * Pool lifecycle:
 *   Call connectPG() at server startup (fails fast with retry if unreachable).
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

// ─── connectPG — startup verification with fail-fast retry ───────────────────
/**
 * Verifies the pool can reach the database.  Called during server startup.
 * Retries up to MAX_RETRIES times with a fixed delay, then calls process.exit(1)
 * so the container/process manager can restart cleanly.
 *
 * PostgreSQL is now the ONLY database — the server must not start without it.
 */
const MAX_RETRIES    = 5;
const RETRY_DELAY_MS = 5000;

const connectPG = async (attempt = 1) => {
  let client;
  try {
    client = await pgPool.connect();
    const { rows } = await client.query(
      'SELECT current_database() AS db, version() AS pg_version'
    );
    const { db, pg_version } = rows[0];
    logger.info(`PostgreSQL connected: database="${db}" | ${pg_version.split(' ').slice(0, 2).join(' ')}`);
  } catch (err) {
    logger.error(`PostgreSQL connection attempt ${attempt} failed: ${err.message}`);
    if (attempt >= MAX_RETRIES) {
      logger.error('PostgreSQL: Maximum connection retries reached. Shutting down.');
      process.exit(1);
    }
    logger.info(`PostgreSQL: Retrying in ${RETRY_DELAY_MS / 1000}s... (attempt ${attempt + 1}/${MAX_RETRIES})`);
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    return connectPG(attempt + 1);
  } finally {
    if (client) { client.release(); }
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
