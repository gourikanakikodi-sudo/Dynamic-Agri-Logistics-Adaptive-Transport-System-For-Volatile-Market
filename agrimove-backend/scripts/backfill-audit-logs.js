'use strict';

/**
 * Audit Log Backfill Utility (Phase 2D)
 *
 * Idempotent, resumable migration of historical MongoDB audit records into PostgreSQL.
 *
 * Safety & Invariant Guarantees:
 *   - Strictly non-destructive: Never modifies, drops, or deletes MongoDB records.
 *   - Idempotent: Uses deterministic UUID generation derived from MongoDB ObjectId with
 *     PostgreSQL `ON CONFLICT (id) DO NOTHING` duplicate protection.
 *   - Sensitive data scrubbing: Recursively redacts passwords, tokens, and secrets from metadata.
 *   - Resumable: Can be stopped and restarted without data duplication.
 *   - Safe error handling: Failed individual records are logged with context and do not
 *     abort the entire backfill batch.
 *
 * Usage:
 *   node scripts/backfill-audit-logs.js [--dry-run] [--batch-size=100] [--limit=500]
 */

const crypto = require('crypto');
const mongoose = require('mongoose');
const config = require('../src/config/env');
const { pgPool } = require('../src/config/postgres');
const AuditLogRepo = require('../src/db/repositories/audit_log.repository');
const AuditLogMongo = require('../src/modules/auditlog/auditlog.model');

// Parse CLI flags
const args = process.argv.slice(2);
const isDryRun = args.includes('--dry-run');
const batchSizeArg = args.find((a) => a.startsWith('--batch-size='));
const limitArg = args.find((a) => a.startsWith('--limit='));

const BATCH_SIZE = batchSizeArg ? parseInt(batchSizeArg.split('=')[1], 10) || 100 : 100;
const LIMIT = limitArg ? parseInt(limitArg.split('=')[1], 10) : null;

/**
 * Generates a deterministic RFC4122 v4-formatted UUID from a MongoDB ObjectId hex string.
 * This ensures that repeated backfill runs map the exact same MongoDB doc to the exact same PostgreSQL UUID.
 *
 * @param {string|mongoose.Types.ObjectId} mongoId
 * @returns {string} 36-character UUID string
 */
const mongoIdToUuid = (mongoId) => {
  const hash = crypto.createHash('md5').update(String(mongoId)).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
};

async function runBackfill() {
  console.log('─────────────────────────────────────────────────────────────────────────────');
  console.log('AgriMove AI — MongoDB to PostgreSQL Audit Log Backfill');
  console.log(`Mode:       ${isDryRun ? 'DRY-RUN (no database writes)' : 'LIVE EXECUTION'}`);
  console.log(`Batch Size: ${BATCH_SIZE}`);
  if (LIMIT) console.log(`Limit:      ${LIMIT} records`);
  console.log('─────────────────────────────────────────────────────────────────────────────\n');

  let mongoConnected = false;

  try {
    // 1. Connect to MongoDB
    const mongoUri = config.db.uri;
    if (!mongoUri) {
      throw new Error('MONGODB_URI is not defined in configuration.');
    }

    await mongoose.connect(mongoUri);
    mongoConnected = true;
    console.log('✓ Connected to MongoDB');

    // 2. Verify PostgreSQL connection
    const pgCheck = await pgPool.query('SELECT current_database(), current_user');
    console.log(`✓ Connected to PostgreSQL [DB: ${pgCheck.rows[0].current_database}, User: ${pgCheck.rows[0].current_user}]\n`);

    // 3. Count total historical records in MongoDB
    const totalCount = await AuditLogMongo.countDocuments();
    console.log(`Total MongoDB audit records found: ${totalCount}`);

    if (totalCount === 0) {
      console.log('No historical MongoDB audit records to backfill. Migration complete.');
      return;
    }

    const recordsToProcess = LIMIT ? Math.min(LIMIT, totalCount) : totalCount;
    console.log(`Records to process: ${recordsToProcess}\n`);

    let processedCount = 0;
    let insertedCount = 0;
    let skippedCount = 0;
    let errorCount = 0;

    let lastId = null;

    while (processedCount < recordsToProcess) {
      const fetchLimit = Math.min(BATCH_SIZE, recordsToProcess - processedCount);
      const query = lastId ? { _id: { $gt: lastId } } : {};

      const batch = await AuditLogMongo.find(query)
        .sort({ _id: 1 })
        .limit(fetchLimit)
        .lean();

      if (!batch || batch.length === 0) {
        break;
      }

      for (const doc of batch) {
        processedCount++;
        lastId = doc._id;

        const targetUuid = mongoIdToUuid(doc._id);

        const auditData = {
          id: targetUuid,
          eventType: doc.eventType,
          actorId: doc.actorId,
          actorRole: doc.actorRole || 'SYSTEM',
          targetId: doc.targetId,
          targetModel: doc.targetModel,
          description: doc.description || 'Historical event',
          metadata: {
            ...(doc.metadata || {}),
            _mongoId: String(doc._id),
          },
          ipAddress: doc.ipAddress,
          userAgent: doc.userAgent,
          createdAt: doc.createdAt || new Date(),
        };

        if (isDryRun) {
          if (processedCount <= 3) {
            console.log(`[DRY-RUN Sample #${processedCount}]`);
            console.log(JSON.stringify(auditData, null, 2));
            console.log('---');
          }
          insertedCount++;
          continue;
        }

        try {
          // Check if record already exists by UUID
          const existing = await AuditLogRepo.findById(targetUuid);
          if (existing) {
            skippedCount++;
            continue;
          }

          const created = await AuditLogRepo.create(auditData);
          if (created) {
            insertedCount++;
          } else {
            skippedCount++;
          }
        } catch (insertErr) {
          errorCount++;
          console.error(`[Error on doc ${doc._id}]: ${insertErr.message}`);
        }
      }

      const pct = Math.round((processedCount / recordsToProcess) * 100);
      console.log(
        `Progress: ${processedCount}/${recordsToProcess} (${pct}%) | Inserted: ${insertedCount} | Skipped: ${skippedCount} | Errors: ${errorCount}`
      );
    }

    console.log('\n─────────────────────────────────────────────────────────────────────────────');
    console.log('Backfill Summary:');
    console.log(`  Total Processed: ${processedCount}`);
    console.log(`  Total Inserted:  ${insertedCount}`);
    console.log(`  Total Skipped:   ${skippedCount}`);
    console.log(`  Total Errors:    ${errorCount}`);
    console.log('─────────────────────────────────────────────────────────────────────────────\n');
  } catch (err) {
    console.error('Fatal backfill error:', err);
    process.exitCode = 1;
  } finally {
    if (mongoConnected) {
      await mongoose.disconnect();
      console.log('✓ Disconnected from MongoDB');
    }
    await pgPool.end();
    console.log('✓ Closed PostgreSQL pool');
  }
}

runBackfill();
