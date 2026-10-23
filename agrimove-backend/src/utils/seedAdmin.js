'use strict';

/**
 * Admin Seed Script — PostgreSQL implementation (Step 5C)
 *
 * Creates or updates a single ADMIN account in PostgreSQL.
 * Safe to run multiple times (idempotent — upserts on email).
 *
 * Password is bcrypt-hashed here directly (no Mongoose pre-save hook).
 *
 * Usage:
 *   node src/utils/seedAdmin.js
 *
 * Environment variables (read from .env):
 *   PG_HOST / PG_PORT / PG_DATABASE / PG_USER / PG_PASSWORD (or DATABASE_URL)
 *   ADMIN_EMAIL         — email for the admin account  (default: admin@agrimove.dev)
 *   ADMIN_PASSWORD      — password for the admin account (REQUIRED)
 *   ADMIN_FULL_NAME     — display name                 (default: AgriMove Admin)
 *   ADMIN_PHONE         — 10-digit Indian mobile       (default: 9000000001)
 */

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const bcrypt   = require('bcryptjs');
const { Pool } = require('pg');

// ── Read config from environment ───────────────────────────────────────────────

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL  || 'admin@agrimove.dev').toLowerCase().trim();
const ADMIN_PASS  = process.env.ADMIN_PASSWORD;
const ADMIN_NAME  = (process.env.ADMIN_FULL_NAME || 'AgriMove Admin').trim();
const ADMIN_PHONE = (process.env.ADMIN_PHONE  || '9000000001').trim();
const SALT_ROUNDS = parseInt(process.env.BCRYPT_SALT_ROUNDS, 10) || 12;

// ── Validation ─────────────────────────────────────────────────────────────────

if (!ADMIN_PASS) {
  console.error('\n[seedAdmin] ✗  ADMIN_PASSWORD is not set.\n');
  process.exit(1);
}
if (ADMIN_PASS.length < 8)          { console.error('[seedAdmin] ✗  ADMIN_PASSWORD must be at least 8 characters.'); process.exit(1); }
if (!/(?=.*[a-z])/.test(ADMIN_PASS)) { console.error('[seedAdmin] ✗  ADMIN_PASSWORD must contain at least one lowercase letter.'); process.exit(1); }
if (!/(?=.*[A-Z])/.test(ADMIN_PASS)) { console.error('[seedAdmin] ✗  ADMIN_PASSWORD must contain at least one uppercase letter.'); process.exit(1); }
if (!/(?=.*\d)/.test(ADMIN_PASS))    { console.error('[seedAdmin] ✗  ADMIN_PASSWORD must contain at least one number.'); process.exit(1); }
if (!/^[6-9]\d{9}$/.test(ADMIN_PHONE)) {
  console.error('[seedAdmin] ✗  ADMIN_PHONE must be a valid 10-digit Indian mobile (starts with 6-9).');
  process.exit(1);
}

// ── PG pool (standalone — does not use the app pool) ──────────────────────────

const pool = new Pool(
  process.env.DATABASE_URL && !process.env.PG_HOST
    ? {
        connectionString: process.env.DATABASE_URL,
        ssl:              process.env.PG_SSL === 'true' ? { rejectUnauthorized: false } : false,
      }
    : {
        host:     process.env.PG_HOST     || 'localhost',
        port:     parseInt(process.env.PG_PORT, 10) || 5432,
        database: process.env.PG_DATABASE || 'agrimove',
        user:     process.env.PG_USER     || 'postgres',
        password: process.env.PG_PASSWORD || '',
        ssl:      process.env.PG_SSL === 'true' ? { rejectUnauthorized: false } : false,
      }
);

// ── Main ───────────────────────────────────────────────────────────────────────

async function seedAdmin() {
  const client = await pool.connect();
  try {
    console.log(`[seedAdmin] Connected to PostgreSQL database: ${process.env.PG_DATABASE || 'agrimove'}`);

    // Check for existing account
    const { rows } = await client.query(
      'SELECT id, email, role FROM users WHERE LOWER(email) = $1 LIMIT 1',
      [ADMIN_EMAIL]
    );

    const passwordHash = await bcrypt.hash(ADMIN_PASS, SALT_ROUNDS);

    if (rows.length > 0) {
      // Update existing account
      const existing = rows[0];
      console.log(`[seedAdmin] Found existing user: ${ADMIN_EMAIL}  (role: ${existing.role})`);

      await client.query(
        `UPDATE users
         SET role = 'ADMIN',
             status = 'ACTIVE',
             is_email_verified = TRUE,
             is_deleted = FALSE,
             deleted_at = NULL,
             password_hash = $2,
             full_name = COALESCE(NULLIF(full_name, ''), $3),
             phone = COALESCE(NULLIF(phone, ''), $4),
             email_otp_attempts = 0,
             otp_locked_until = NULL,
             updated_at = NOW()
         WHERE id = $1`,
        [existing.id, passwordHash, ADMIN_NAME, ADMIN_PHONE]
      );

      console.log(`[seedAdmin] ✓  Updated → role: ADMIN | status: ACTIVE | email verified: true`);
    } else {
      // Check phone conflict
      const { rows: phoneRows } = await client.query(
        'SELECT id FROM users WHERE phone = $1 AND is_deleted = FALSE LIMIT 1',
        [ADMIN_PHONE]
      );
      if (phoneRows.length > 0) {
        console.error(
          `[seedAdmin] ✗  Phone ${ADMIN_PHONE} is already registered to another account.\n` +
          '  Set a different phone:  ADMIN_PHONE=9XXXXXXXXX node src/utils/seedAdmin.js'
        );
        process.exit(1);
      }

      // Create new admin
      await client.query(
        `INSERT INTO users (
           full_name, email, phone, password_hash, role, status, is_email_verified
         ) VALUES ($1, $2, $3, $4, 'ADMIN', 'ACTIVE', TRUE)`,
        [ADMIN_NAME, ADMIN_EMAIL, ADMIN_PHONE, passwordHash]
      );

      console.log(`[seedAdmin] ✓  Created  → ${ADMIN_EMAIL} | role: ADMIN | status: ACTIVE | email verified: true`);
    }

    console.log('\n  You can now log in with:');
    console.log(`  Email:    ${ADMIN_EMAIL}`);
    console.log(`  Password: (the value you set in ADMIN_PASSWORD)\n`);

  } finally {
    client.release();
    await pool.end();
  }
}

seedAdmin().catch((err) => {
  console.error('[seedAdmin] ✗  Failed:', err.message);
  process.exit(1);
});
