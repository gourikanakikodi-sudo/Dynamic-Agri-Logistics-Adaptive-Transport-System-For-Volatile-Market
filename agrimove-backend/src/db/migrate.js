'use strict';

/**
 * AgriMove PostgreSQL Migration Runner
 *
 * Applies SQL migration files in numbered order.
 * Tracks which migrations have run in the `schema_migrations` table.
 * Safe to run repeatedly — already-applied migrations are skipped.
 *
 * Usage:
 *   node src/db/migrate.js            # apply all pending migrations
 *   node src/db/migrate.js --status   # show applied/pending status
 *
 * Migration file naming: NNN_description.sql  (e.g. 001_enums.sql)
 * Files are applied in ascending filename order.
 *
 * Each migration runs inside a transaction — if any statement fails,
 * the entire migration file is rolled back and the process exits non-zero.
 */

require('dotenv').config();

const path    = require('path');
const fs      = require('fs');
const { Pool } = require('pg');

// ─── Config ───────────────────────────────────────────────────────────────────

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

const pool = new Pool({
  host:     process.env.PG_HOST     || 'localhost',
  port:     parseInt(process.env.PG_PORT, 10) || 5432,
  database: process.env.PG_DATABASE || 'agrimove',
  user:     process.env.PG_USER     || 'postgres',
  password: process.env.PG_PASSWORD || '',
  ssl:      process.env.PG_SSL === 'true' ? { rejectUnauthorized: false } : false,
  connectionString: process.env.DATABASE_URL || undefined,
});

// ─── Bootstrap migrations table ───────────────────────────────────────────────

const ensureMigrationsTable = async (client) => {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename    TEXT        PRIMARY KEY,
      applied_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
};

// ─── Load migration files ─────────────────────────────────────────────────────

const getMigrationFiles = () =>
  fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort(); // ascending by filename → NNN prefix guarantees order

// ─── Status command ───────────────────────────────────────────────────────────

const showStatus = async () => {
  const client = await pool.connect();
  try {
    await ensureMigrationsTable(client);
    const { rows } = await client.query(
      'SELECT filename, applied_at FROM schema_migrations ORDER BY filename'
    );
    const applied = new Set(rows.map((r) => r.filename));
    const files   = getMigrationFiles();

    console.log('\nMigration Status:');
    console.log('─'.repeat(60));
    for (const f of files) {
      const status = applied.has(f) ? '✓ applied' : '○ pending';
      const when   = rows.find((r) => r.filename === f)?.applied_at?.toISOString() ?? '';
      console.log(`  ${status.padEnd(12)} ${f.padEnd(40)} ${when}`);
    }
    console.log('─'.repeat(60));
    console.log(`  Applied: ${applied.size}  |  Pending: ${files.length - applied.size}\n`);
  } finally {
    client.release();
    await pool.end();
  }
};

// ─── Apply pending migrations ─────────────────────────────────────────────────

const migrate = async () => {
  const client = await pool.connect();
  try {
    await ensureMigrationsTable(client);

    const { rows } = await client.query(
      'SELECT filename FROM schema_migrations ORDER BY filename'
    );
    const applied = new Set(rows.map((r) => r.filename));
    const pending = getMigrationFiles().filter((f) => !applied.has(f));

    if (pending.length === 0) {
      console.log('✓ All migrations already applied — nothing to do.');
      return;
    }

    console.log(`Applying ${pending.length} pending migration(s)...\n`);

    for (const filename of pending) {
      const filepath = path.join(MIGRATIONS_DIR, filename);
      const sql      = fs.readFileSync(filepath, 'utf8');

      console.log(`  → ${filename}`);

      // Each migration runs in its own transaction
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          'INSERT INTO schema_migrations (filename) VALUES ($1)',
          [filename]
        );
        await client.query('COMMIT');
        console.log(`  ✓ ${filename} applied\n`);
      } catch (err) {
        await client.query('ROLLBACK');
        console.error(`  ✗ ${filename} FAILED: ${err.message}`);
        console.error(`    Detail: ${err.detail || ''}`);
        console.error(`    Hint:   ${err.hint   || ''}`);
        process.exit(1);
      }
    }

    console.log(`\n✓ Migration complete — ${pending.length} file(s) applied.`);
  } finally {
    client.release();
    await pool.end();
  }
};

// ─── Entry point ──────────────────────────────────────────────────────────────

const [,, flag] = process.argv;

if (flag === '--status') {
  showStatus().catch((err) => {
    console.error('Migration status check failed:', err.message);
    process.exit(1);
  });
} else {
  migrate().catch((err) => {
    console.error('Migration runner failed:', err.message);
    process.exit(1);
  });
}
