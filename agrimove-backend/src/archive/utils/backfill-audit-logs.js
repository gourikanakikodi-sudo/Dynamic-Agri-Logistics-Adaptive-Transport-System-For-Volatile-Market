'use strict';

/**
 * Backfill MongoDB audit logs into PostgreSQL.
 *
 * This script is archived and should not be executed as part of
 * normal application startup.
 *
 * Supports:
 * - Dry-run mode
 * - Batch processing
 * - Optional record limit
 * - Progress reporting
 */

const crypto = require('crypto');
const mongoose = require('mongoose');

require('../config/env');

const pgPool = require('../config/pgPool');
const AuditLogRepo = require('../repositories/AuditLogRepo');
const AuditLogMongo = require('../models/AuditLogMongo');

const DRY_RUN = process.argv.includes('--dry-run');

const BATCH_SIZE = Math.max(
  1,
  parseInt(process.env.BATCH_SIZE, 10) || 100
);

const limitArg = process.argv.find((arg) => arg.startsWith('--limit='));
const parsedLimit = limitArg
  ? parseInt(limitArg.split('=')[1], 10)
  : null;

const LIMIT =
  Number.isInteger(parsedLimit) && parsedLimit > 0
    ? parsedLimit
    : null;

console.log('========================================');
console.log('Audit Log Backfill');
console.log('========================================');
console.log(`Mode:        ${DRY_RUN ? 'DRY RUN' : 'LIVE'}`);
console.log(`Batch size:  ${BATCH_SIZE}`);

if (LIMIT) {
  console.log(`Limit:       ${LIMIT} records`);
}

console.log('========================================');

/**
 * Generate a deterministic UUID from a MongoDB document ID.
 *
 * This is intended to preserve a consistent mapping between
 * source document IDs and PostgreSQL IDs during migration.
 */
function deterministicUUID(mongoId) {
  const hash = crypto
    .createHash('md5')
    .update(String(mongoId))
    .digest('hex');

  const uuid = [
    hash.substring(0, 8),
    hash.substring(8, 12),
    `4${hash.substring(13, 16)}`,
    `8${hash.substring(17, 20)}`,
    hash.substring(20, 32),
  ].join('-');

  return uuid;
}

/**
 * Convert a MongoDB audit document into the PostgreSQL format.
 */
function transformDocument(document) {
  const source = document.toObject
    ? document.toObject()
    : document;

  return {
    id: deterministicUUID(source._id),
    userId: source.userId || null,
    action: source.action || null,
    resource: source.resource || null,
    resourceId: source.resourceId || null,
    metadata: source.metadata || {},
    ipAddress: source.ipAddress || null,
    userAgent: source.userAgent || null,
    createdAt: source.createdAt || new Date(),
  };
}

/**
 * Main backfill operation.
 */
async function backfill() {
  let processed = 0;
  let inserted = 0;
  let skipped = 0;
  let failed = 0;
  let lastId = null;

  try {
    console.log('\nConnecting to MongoDB...');

    await mongoose.connect(process.env.MONGODB_URI);

    console.log('Connected to MongoDB.');

    const databaseResult = await pgPool.query(
      'SELECT current_database(), current_user'
    );

    console.log(
      'PostgreSQL connection:',
      databaseResult.rows[0]
    );

    const totalCount = await AuditLogMongo.countDocuments();

    const targetCount = LIMIT
      ? Math.min(totalCount, LIMIT)
      : totalCount;

    console.log(`MongoDB audit records: ${totalCount}`);
    console.log(`Records to process:    ${targetCount}`);

    while (processed < targetCount) {
      const remaining = targetCount - processed;
      const currentBatchSize = Math.min(
        BATCH_SIZE,
        remaining
      );

      const query = {};

      if (lastId) {
        query._id = { $gt: lastId };
      }

      const batch = await AuditLogMongo.find(query)
        .sort({ _id: 1 })
        .limit(currentBatchSize)
        .lean();

      if (batch.length === 0) {
        break;
      }

      for (const document of batch) {
        processed++;

        try {
          const transformed = transformDocument(document);

          if (DRY_RUN) {
            console.log(
              `[DRY RUN] Would migrate record ${document._id}`
            );

            continue;
          }

          const existing = await AuditLogRepo.findById(
            transformed.id
          );

          if (existing) {
            skipped++;
            continue;
          }

          await AuditLogRepo.create(transformed);
          inserted++;
        } catch (error) {
          failed++;

          console.error(
            `Failed to migrate ${document._id}:`,
            error.message
          );
        }
      }

      lastId = batch[batch.length - 1]._id;

      console.log(
        `Progress: ${processed}/${targetCount} | ` +
          `Inserted: ${inserted} | ` +
          `Skipped: ${skipped} | ` +
          `Failed: ${failed}`
      );
    }

    console.log('\n========================================');
    console.log('Backfill Summary');
    console.log('========================================');
    console.log(`Processed: ${processed}`);
    console.log(`Inserted:  ${inserted}`);
    console.log(`Skipped:   ${skipped}`);
    console.log(`Failed:    ${failed}`);
    console.log(`Mode:      ${DRY_RUN ? 'DRY RUN' : 'LIVE'}`);
    console.log('========================================');
  } catch (error) {
    console.error('Backfill failed:', error.message);
    process.exitCode = 1;
  } finally {
    try {
      await mongoose.disconnect();
    } catch (error) {
      console.error(
        'MongoDB disconnect error:',
        error.message
      );
    }

    try {
      await pgPool.end();
    } catch (error) {
      console.error(
        'PostgreSQL disconnect error:',
        error.message
      );
    }
  }
}

backfill();