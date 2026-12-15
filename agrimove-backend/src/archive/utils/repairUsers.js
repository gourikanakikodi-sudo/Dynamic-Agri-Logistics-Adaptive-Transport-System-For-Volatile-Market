'use strict';

/**
 * repairUsers.js — one-off database repair script.
 *
 * Problem:
 *   Users created outside the registration API may have:
 *     - Plaintext passwords (not bcrypt-hashed)
 *     - Missing `status` field
 *     - Missing `isEmailVerified` field
 *     - Missing `phone` (required by schema but not present on old docs)
 *
 *   The login service calls `bcrypt.compare(plaintext, plaintext)` which
 *   returns false, causing "Invalid email or password" even for correct input.
 *
 * This script:
 *   1. Finds all users whose password is NOT a bcrypt hash ($2b$...).
 *   2. Hashes each plaintext password using the app's configured salt rounds.
 *   3. Sets `status: ACTIVE`, `isEmailVerified: true` on any user missing them.
 *   4. Adds a placeholder phone if missing (required by schema).
 *   5. Is idempotent — safe to run multiple times.
 *
 * Usage:
 *   node src/utils/repairUsers.js
 */

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const mongoose = require('mongoose');
const bcrypt   = require('bcryptjs');
const config   = require('../config/env');

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  console.error('[repairUsers] MONGODB_URI not set. Check your .env file.');
  process.exit(1);
}

async function repair() {
  await mongoose.connect(MONGODB_URI);
  console.log(`[repairUsers] Connected: ${MONGODB_URI}`);

  // Raw collection access — bypass Mongoose model validations intentionally
  // so we can fix documents that would fail schema validation.
  const db   = mongoose.connection.db;
  const coll = db.collection('users');

  const users = await coll.find({}).toArray();
  console.log(`[repairUsers] Found ${users.length} user(s) to inspect.`);

  let fixed = 0;

  for (const user of users) {
    const updates = {};
    let needsFix   = false;

    // ── 1. Password: fix plaintext (non-bcrypt) passwords ─────────────────
    const pwd = user.password || '';
    const isBcrypt = pwd.startsWith('$2b$') || pwd.startsWith('$2a$');

    if (!isBcrypt) {
      if (!pwd) {
        console.warn(`[repairUsers]  SKIP ${user.email} — no password field, cannot fix.`);
        continue;
      }
      console.log(`[repairUsers]  Hashing plaintext password for: ${user.email}`);
      updates.password = await bcrypt.hash(pwd, config.bcrypt.saltRounds);
      needsFix = true;
    }

    // ── 2. status: set to ACTIVE if missing or undefined ─────────────────
    if (user.status === undefined || user.status === null || user.status === '') {
      console.log(`[repairUsers]  Setting status=ACTIVE for: ${user.email}`);
      updates.status = 'ACTIVE';
      needsFix = true;
    }

    // ── 3. isEmailVerified: set to true if missing ────────────────────────
    if (user.isEmailVerified === undefined || user.isEmailVerified === null) {
      console.log(`[repairUsers]  Setting isEmailVerified=true for: ${user.email}`);
      updates.isEmailVerified = true;
      needsFix = true;
    }

    // ── 4. phone: add placeholder if missing (schema requires it) ─────────
    if (!user.phone) {
      // Use a deterministic placeholder based on _id to avoid phone uniqueness conflicts.
      // The user can update their phone via the profile endpoint afterwards.
      const placeholder = `9${String(user._id).slice(-9).replace(/[^0-9]/g, '0').padEnd(9, '1')}`;
      console.log(`[repairUsers]  Adding placeholder phone for: ${user.email} → ${placeholder}`);
      updates.phone = placeholder;
      needsFix = true;
    }

    // ── 5. isDeleted: default to false if missing ─────────────────────────
    if (user.isDeleted === undefined) {
      updates.isDeleted = false;
      needsFix = true;
    }

    if (needsFix) {
      await coll.updateOne({ _id: user._id }, { $set: updates });
      console.log(`[repairUsers] ✓  Fixed: ${user.email}`);
      fixed++;
    } else {
      console.log(`[repairUsers]    OK:    ${user.email} (no changes needed)`);
    }
  }

  console.log(`\n[repairUsers] Complete — ${fixed} user(s) repaired, ${users.length - fixed} already correct.\n`);
  await mongoose.disconnect();
}

repair().catch((err) => {
  console.error('[repairUsers] Failed:', err.message);
  process.exit(1);
});
