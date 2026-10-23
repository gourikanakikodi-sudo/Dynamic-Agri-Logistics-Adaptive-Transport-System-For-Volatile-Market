'use strict';
/**
 * Direct verification runner — seeds test users and runs verify-step-5d.js.
 * Writes output to verify-output.txt in the project root.
 * Usage: node scripts/run-verify-direct.js
 */
require('dotenv').config();
const { spawn } = require('child_process');
const path = require('path');
const fs   = require('fs');

const ROOT = path.resolve(__dirname, '..');
const OUT  = path.join(ROOT, 'verify-output.txt');

// Ensure server is running before calling this script.

async function seedUsers() {
  const bcrypt   = require('bcryptjs');
  const { pgPool } = require('../src/config/postgres');
  const hash = await bcrypt.hash('TestPass5D1', 4);

  const upsert = async (email, phone, role) => {
    const { rows } = await pgPool.query('SELECT id FROM users WHERE email=$1 LIMIT 1', [email]);
    if (rows.length) {
      await pgPool.query(
        "UPDATE users SET status='ACTIVE',is_email_verified=TRUE,password_hash=$1,is_deleted=FALSE,deleted_at=NULL WHERE id=$2",
        [hash, rows[0].id]
      );
    } else {
      await pgPool.query(
        "INSERT INTO users(full_name,email,phone,password_hash,role,status,is_email_verified) VALUES($1,$2,$3,$4,$5,'ACTIVE',TRUE)",
        [`Test ${role}`, email, phone, hash, role]
      );
    }
  };
  const ts = String(Date.now());
  await upsert('adm5dstatic@v.test', '9'+ts.slice(-9), 'ADMIN');
  await upsert('lp5dstatic@v.test',  '8'+ts.slice(-9), 'LOGISTICS_PROVIDER');
  await upsert('fr5dstatic@v.test',  '7'+ts.slice(-9), 'FARMER');
  await upsert('dr5dstatic@v.test',  '6'+ts.slice(-9), 'DRIVER');
  console.log('[runner] Test users seeded');
  await pgPool.end();
}

async function main() {
  await seedUsers();

  const outFile = fs.createWriteStream(OUT);

  const env = {
    ...process.env,
    V5D_ADMIN_EMAIL:    'adm5dstatic@v.test',
    V5D_ADMIN_PASSWORD: 'TestPass5D1',
    V5D_LP_EMAIL:       'lp5dstatic@v.test',
    V5D_LP_PASSWORD:    'TestPass5D1',
    V5D_DRIVER_EMAIL:   'dr5dstatic@v.test',
    V5D_FARMER_EMAIL:   'fr5dstatic@v.test',
    V5D_FARMER_PASSWORD:'TestPass5D1',
  };

  const child = spawn(process.execPath, ['verify-step-5d.js'], {
    cwd:  ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  child.stdout.pipe(process.stdout);
  child.stdout.pipe(outFile);
  child.stderr.pipe(process.stderr);
  child.stderr.pipe(outFile);

  child.on('exit', (code) => {
    outFile.end(() => {
      console.log(`[runner] verify-step-5d.js exited with code ${code}`);
      console.log(`[runner] Output written to: ${OUT}`);
      process.exit(code ?? 1);
    });
  });
}

main().catch((e) => { console.error('[runner] Fatal:', e.message); process.exit(1); });
