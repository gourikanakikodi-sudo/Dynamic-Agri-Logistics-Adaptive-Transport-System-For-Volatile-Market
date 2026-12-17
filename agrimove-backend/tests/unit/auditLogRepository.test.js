'use strict';

jest.mock('../../src/config/postgres', () => ({
  pgPool: { query: jest.fn() },
}));

const { pgPool } = require('../../src/config/postgres');
const AuditLogRepo = require('../../src/db/repositories/audit_log.repository');

const VALID_UUID = '11111111-1111-4111-8111-111111111111';
const makeRow = (overrides = {}) => ({
  id: VALID_UUID,
  event_type: 'USER_LOGIN',
  actor_id: VALID_UUID,
  actor_role: 'ADMIN',
  target_id: VALID_UUID,
  target_model: 'User',
  description: 'Logged in',
  metadata: { ok: true },
  ip_address: '127.0.0.1',
  user_agent: 'jest',
  created_at: new Date(),
  updated_at: new Date(),
  actor_user_id: VALID_UUID,
  actor_full_name: 'Admin User',
  actor_email: 'admin@test.com',
  actor_user_role: 'ADMIN',
  ...overrides,
});

describe('AuditLogRepository — branch coverage', () => {
  beforeEach(() => {
    pgPool.query.mockReset();
  });

  it('create: handles secret redaction, depth limit, primitives, arrays, invalid IP/UUID', async () => {
    pgPool.query.mockResolvedValueOnce({ rows: [makeRow()] });
    const res = await AuditLogRepo.create({
      eventType: 'TEST_EVENT',
      actorId: 'not-a-uuid',
      actorRole: 'ADMIN',
      targetId: VALID_UUID,
      targetModel: 'Order',
      description: 'Redaction test',
      ipAddress: 'not-an-ip',
      userAgent: 'jest-agent',
      metadata: {
        password: 'secret',
        token: 'abc',
        nested: { a: { b: { c: { d: { e: { f: 'too-deep' } } } } } },
        arr: [{ secret: 'x' }, 'plain', null],
        num: 42,
      },
    });
    expect(res).toBeTruthy();
    expect(res.id).toBe(VALID_UUID);
    expect(pgPool.query).toHaveBeenCalledTimes(1);
  });

  it('create: handles null/primitive metadata and valid IPv4/IPv6', async () => {
    pgPool.query.mockResolvedValueOnce({ rows: [makeRow({ actor_user_id: null })] });
    await AuditLogRepo.create({
      eventType: 'TEST_EVENT_2',
      metadata: null,
      ipAddress: '::ffff:192.168.1.1',
    });

    pgPool.query.mockResolvedValueOnce({ rows: [makeRow({ metadata: null })] });
    await AuditLogRepo.create({
      eventType: 'TEST_EVENT_3',
      metadata: 'raw-string',
      ipAddress: '2001:db8::1',
    });

    pgPool.query.mockResolvedValueOnce({ rows: [] });
    const empty = await AuditLogRepo.create({ eventType: 'EMPTY_ROW' });
    expect(empty).toBeNull();
  });

  it('findById: returns null for invalid UUID or missing row, and object when found', async () => {
    expect(await AuditLogRepo.findById('bad-id')).toBeNull();
    expect(pgPool.query).not.toHaveBeenCalled();

    pgPool.query.mockResolvedValueOnce({ rows: [] });
    expect(await AuditLogRepo.findById(VALID_UUID)).toBeNull();

    pgPool.query.mockResolvedValueOnce({ rows: [makeRow()] });
    const found = await AuditLogRepo.findById(VALID_UUID);
    expect(found.id).toBe(VALID_UUID);
  });

  it('list: exercises all filter and pagination branches', async () => {
    pgPool.query
      .mockResolvedValueOnce({ rows: [{ total: '2' }] })
      .mockResolvedValueOnce({ rows: [makeRow(), makeRow({ actor_user_id: null })] });

    const out = await AuditLogRepo.list({
      filters: {
        eventType: 'USER_LOGIN',
        actorId: VALID_UUID,
        actorRole: 'ADMIN',
        targetId: VALID_UUID,
        targetModel: 'User',
        startDate: '2025-01-01',
        endDate: '2026-12-31',
        search: 'login',
      },
      options: { page: 2, limit: 10, sortBy: 'created_at', sortOrder: 'ASC' },
    });
    expect(out).toBeTruthy();

    pgPool.query
      .mockResolvedValueOnce({ rows: [{ total: '0' }] })
      .mockResolvedValueOnce({ rows: [] });
    await AuditLogRepo.list();
  });

  it('count and cleanupOldLogs', async () => {
    pgPool.query.mockResolvedValueOnce({ rows: [{ total: '5' }] }).mockResolvedValueOnce({ rows: [] });
    await AuditLogRepo.count({ eventType: 'USER_LOGIN' });

    pgPool.query.mockResolvedValueOnce({ rowCount: 3 });
    await AuditLogRepo.cleanupOldLogs(30);

    pgPool.query.mockResolvedValueOnce({ rowCount: 0 });
    await AuditLogRepo.cleanupOldLogs();
  });
});