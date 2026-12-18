'use strict';

/**
 * AuditLogRepository Tests — PostgreSQL
 *
 * Exercises the append-only repository against the agrimove_test database:
 *   - secret redaction in metadata (passwords/tokens/OTPs become [REDACTED])
 *   - invalid UUID actor/target fall back to raw-id metadata instead of failing
 *   - invalid IP addresses are stored as raw metadata, valid IPv4 is persisted
 *   - create → findById round-trip with actor population
 *   - list filters (eventType, actorRole, search) and pagination envelope
 *   - count reflects filters
 *   - cleanupOldLogs removes only records older than the retention window
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const { pgPool } = require('../../src/config/postgres');
const AuditLogRepo = require('../../src/db/repositories/audit_log.repository');

const ts = () => Date.now() + Math.floor(Math.random() * 10000);

let seededUserId;
const createdIds = [];

const seedUser = async () => {
  const { rows } = await pgPool.query(
    `INSERT INTO users (full_name, email, phone, password_hash, role, status, is_email_verified)
     VALUES ('Audit Tester', $1, $2, 'hash', 'ADMIN', 'ACTIVE', TRUE)
     RETURNING id`,
    [`audit.${ts()}@agrimove.test`, `9${String(700000000 + Math.floor(Math.random() * 99999999)).slice(0, 9)}`]
  );
  return rows[0].id;
};

const createLog = async (overrides = {}) => {
  const log = await AuditLogRepo.create({
    eventType: 'USER_LOGIN',
    actorId: seededUserId,
    actorRole: 'ADMIN',
    targetModel: 'User',
    description: 'Audit repository test event',
    metadata: { safe: 'value' },
    ipAddress: '203.0.113.10',
    userAgent: 'jest-test-agent',
    ...overrides,
  });
  createdIds.push(log.id);
  return log;
};

beforeAll(async () => {
  await pgPool.query('SELECT 1');
  seededUserId = await seedUser();
});

afterAll(async () => {
  for (const id of createdIds) {
    await pgPool.query('DELETE FROM audit_logs WHERE id = $1', [id]).catch(() => {});
  }
  if (seededUserId) {
    await pgPool.query('DELETE FROM users WHERE id = $1', [seededUserId]).catch(() => {});
  }
});

describe('AuditLogRepository.create', () => {
  it('redacts sensitive metadata keys before persistence', async () => {
    const log = await createLog({
      metadata: {
        password: 'super-secret',
        token: 'jwt-value',
        otp: '123456',
        nested: { apiKey: 'abc', safe: 'keep' },
      },
    });

    expect(log.metadata.password).toBe('[REDACTED]');
    expect(log.metadata.token).toBe('[REDACTED]');
    expect(log.metadata.otp).toBe('[REDACTED]');
    expect(log.metadata.nested.apiKey).toBe('[REDACTED]');
    expect(log.metadata.nested.safe).toBe('keep');

    const stored = await AuditLogRepo.findById(log.id);
    expect(stored.metadata.nested.apiKey).toBe('[REDACTED]');
    expect(JSON.stringify(stored.metadata)).not.toContain('super-secret');
    expect(JSON.stringify(stored.metadata)).not.toContain('jwt-value');
  });

  it('moves invalid UUID ids into raw metadata and keeps valid actor linkage', async () => {
    const log = await createLog({
      targetId: 'not-a-uuid',
      metadata: {},
    });

    expect(log.targetId).toBeNull();
    expect(log.metadata._rawTargetId).toBe('not-a-uuid');

    const stored = await AuditLogRepo.findById(log.id);
    expect(String(stored.actorId)).toBe(String(seededUserId));
    expect(stored.actor.email).toMatch(/@agrimove\.test$/);
    expect(String(stored.actor.id)).toBe(String(seededUserId));
  });

  it('normalizes IP input and stores invalid proxies as raw metadata', async () => {
    const valid = await createLog({ ipAddress: '203.0.113.20, 10.0.0.1' });
    expect(valid.ipAddress).toBe('203.0.113.20');

    const invalid = await createLog({ ipAddress: 'not-an-ip' });
    expect(invalid.ipAddress).toBeNull();
    expect(invalid.metadata._rawIp).toBe('not-an-ip');
  });
});

describe('AuditLogRepository.findById', () => {
  it('returns null for a malformed UUID without querying', async () => {
    expect(await AuditLogRepo.findById('not-a-uuid')).toBeNull();
  });
});

describe('AuditLogRepository.list and count', () => {
  it('filters by event type and role, searches descriptions, and paginates', async () => {
    const marker = `audit-search-${ts()}`;
    await createLog({ eventType: 'PRICING_RULES_UPDATED', description: `${marker} alpha` });
    await createLog({ eventType: 'PRICING_RULES_UPDATED', description: `${marker} beta` });
    await createLog({ eventType: 'USER_LOGOUT', description: `${marker} gamma` });

    const filtered = await AuditLogRepo.list({
      filters: { eventType: 'PRICING_RULES_UPDATED', search: marker },
      options: { page: 1, limit: 1, sort: 'createdAt', order: 'DESC' },
    });

    expect(filtered.total).toBe(2);
    expect(filtered.page).toBe(1);
    expect(filtered.totalPages).toBe(2);
    expect(filtered.logs).toHaveLength(1);
    for (const row of filtered.logs) {
      expect(row.eventType).toBe('PRICING_RULES_UPDATED');
      expect(row.description).toContain(marker);
    }

    const secondPage = await AuditLogRepo.list({
      filters: { eventType: 'PRICING_RULES_UPDATED', search: marker },
      options: { page: 2, limit: 1 },
    });
    expect(secondPage.logs).toHaveLength(1);

    const roleCount = await AuditLogRepo.count({ actorRole: 'ADMIN', search: marker });
    expect(roleCount).toBeGreaterThanOrEqual(3);
  });
});

describe('AuditLogRepository.cleanupOldLogs', () => {
  it('deletes only records older than the retention window', async () => {
    const stale = await createLog({
      createdAt: new Date(Date.now() - 200 * 24 * 3600 * 1000),
    });

    const recent = await createLog({});

    const removed = await AuditLogRepo.cleanupOldLogs(180);
    expect(removed).toBeGreaterThanOrEqual(1);

    expect(await AuditLogRepo.findById(stale.id)).toBeNull();
    expect(await AuditLogRepo.findById(recent.id)).not.toBeNull();

    // Keep the recent row registered for deterministic afterAll cleanup.
    const idx = createdIds.indexOf(stale.id);
    if (idx !== -1) { createdIds.splice(idx, 1); }
  });
});
