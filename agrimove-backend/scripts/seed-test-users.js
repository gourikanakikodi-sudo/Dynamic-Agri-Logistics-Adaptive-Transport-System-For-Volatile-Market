'use strict';
/**
 * Seed static test users for verify-step-5d.js
 * Uses fixed emails so they survive across runs (ON CONFLICT DO UPDATE).
 */
require('dotenv').config();
const bcrypt  = require('bcryptjs');
const { pgPool } = require('../src/config/postgres');

const TEST_PASS = 'TestPass5D1';

const ADMIN_EMAIL  = 'adm5dstatic@v.test';
const LP_EMAIL     = 'lp5dstatic@v.test';
const FARMER_EMAIL = 'fr5dstatic@v.test';
const DRIVER_EMAIL = 'dr5dstatic@v.test';

async function seed() {
  const saltRounds = parseInt(process.env.BCRYPT_SALT_ROUNDS, 10) || 4;
  const hash = await bcrypt.hash(TEST_PASS, saltRounds);

  const insert = async (email, phone, role) => {
    // Partial unique index (WHERE is_deleted = false) can't be used in ON CONFLICT.
    // Use check-then-insert pattern instead.
    const existing = await pgPool.query(
      `SELECT id FROM users WHERE email = $1 LIMIT 1`,
      [email]
    );
    let id;
    if (existing.rows.length > 0) {
      id = existing.rows[0].id;
      await pgPool.query(
        `UPDATE users SET status = 'ACTIVE', is_email_verified = TRUE, password_hash = $1,
         is_deleted = FALSE, deleted_at = NULL WHERE id = $2`,
        [hash, id]
      );
    } else {
      const { rows } = await pgPool.query(
        `INSERT INTO users (full_name, email, phone, password_hash, role, status, is_email_verified)
         VALUES ($1, $2, $3, $4, $5, 'ACTIVE', TRUE)
         RETURNING id`,
        [`Test ${role}`, email, phone, hash, role]
      );
      id = rows[0]?.id;
    }
    console.log(`  ${role}: ${email} (id=${id})`);
  };

  const ts = String(Date.now());
  await insert(ADMIN_EMAIL,  '9' + ts.slice(-9), 'ADMIN');
  await insert(LP_EMAIL,     '8' + ts.slice(-9), 'LOGISTICS_PROVIDER');
  await insert(FARMER_EMAIL, '7' + ts.slice(-9), 'FARMER');
  await insert(DRIVER_EMAIL, '6' + ts.slice(-9), 'DRIVER');

  console.log('\nCredentials for verify-step-5d.js:');
  console.log(`  V5D_ADMIN_EMAIL=${ADMIN_EMAIL}`);
  console.log(`  V5D_ADMIN_PASSWORD=${TEST_PASS}`);
  console.log(`  V5D_LP_EMAIL=${LP_EMAIL}`);
  console.log(`  V5D_LP_PASSWORD=${TEST_PASS}`);
  console.log(`  V5D_DRIVER_EMAIL=${DRIVER_EMAIL}`);
  console.log(`  V5D_FARMER_EMAIL=${FARMER_EMAIL}`);
  console.log(`  V5D_FARMER_PASSWORD=${TEST_PASS}`);

  await pgPool.end();
}

seed().catch((e) => { console.error('Seed failed:', e.message); process.exit(1); });
