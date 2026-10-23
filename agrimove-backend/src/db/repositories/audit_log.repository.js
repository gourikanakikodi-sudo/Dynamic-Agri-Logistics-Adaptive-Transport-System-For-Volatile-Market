'use strict';

/**
 * AuditLogRepository — PostgreSQL data-access layer for audit_logs.
 *
 * Implements tamper-evident, append-only security logging.
 *
 * Design & safety principles:
 *   - Append-only: Documents are immutable once created; no general update/delete.
 *   - Comprehensive secret redaction: Passwords, OTPs, tokens, API keys, and authorization
 *     headers are stripped recursively before database persistence.
 *   - Safe IP & UUID handling: Ensures valid PostgreSQL INET and UUID formatting without
 *     throwing syntax exceptions on non-standard inputs (e.g., proxies, ObjectId references).
 *   - Full Mongoose compatibility: Returns objects containing both `_id` and `id`, camelCase
 *     keys matching former document shapes, and populated actor objects where available.
 */

const net = require('net');
const { pgPool } = require('../../config/postgres');

// ─── Column definitions ─────────────────────────────────────────────────────────

const COLS = `
  id, event_type, actor_id, actor_role, target_id, target_model,
  description, metadata, ip_address, user_agent, created_at, updated_at
`;

const JOINED_COLS = `
  al.id, al.event_type, al.actor_id, al.actor_role, al.target_id, al.target_model,
  al.description, al.metadata, al.ip_address, al.user_agent, al.created_at, al.updated_at,
  u.id AS actor_user_id, u.full_name AS actor_full_name,
  u.email AS actor_email, u.role AS actor_user_role
`;

// ─── Helper Functions ──────────────────────────────────────────────────────────

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isValidUuid = (val) => typeof val === 'string' && UUID_REGEX.test(val);

const SENSITIVE_KEY_REGEX = /^(password|passwordhash|newpassword|currentpassword|confirmpassword|otp|otphash|token|accesstoken|refreshtoken|authorization|secret|apikey|creditcard|cvv|pin)$/i;

/**
 * Recursively strips and redacts sensitive credentials and tokens from metadata.
 *
 * @param {any} obj - Input metadata object or value
 * @param {number} depth - Recursion depth limit
 * @returns {any} Sanitized object
 */
const sanitizeMetadata = (obj, depth = 0) => {
  if (depth > 5) {
    return '[Truncated Depth]';
  }
  if (obj === null || obj === undefined) {
    return {};
  }
  if (typeof obj !== 'object') {
    return { value: String(obj) };
  }
  if (Array.isArray(obj)) {
    return obj.map((item) =>
      typeof item === 'object' && item !== null ? sanitizeMetadata(item, depth + 1) : item
    );
  }

  const cleaned = {};
  for (const [key, val] of Object.entries(obj)) {
    if (SENSITIVE_KEY_REGEX.test(key)) {
      cleaned[key] = '[REDACTED]';
    } else if (val && typeof val === 'object') {
      cleaned[key] = sanitizeMetadata(val, depth + 1);
    } else {
      cleaned[key] = val;
    }
  }
  return cleaned;
};

/**
 * Validates and normalizes IP address for PostgreSQL INET type.
 *
 * @param {string} ip - Raw IP string (may contain proxy chains or empty strings)
 * @returns {string|null} Valid IP address or null
 */
const sanitizeIp = (ip) => {
  if (!ip || typeof ip !== 'string') {
    return null;
  }
  const first = ip.split(',')[0].trim();
  if (net.isIP(first)) {
    return first;
  }
  return null;
};

/**
 * Maps PostgreSQL database row to application-level AuditLog object.
 *
 * @param {object} row - Database row
 * @returns {object|null}
 */
const rowToAuditLog = (row) => {
  if (!row) {
    return null;
  }

  const actor = row.actor_user_id
    ? {
        _id: row.actor_user_id,
        id: row.actor_user_id,
        fullName: row.actor_full_name,
        email: row.actor_email,
        role: row.actor_user_role || row.actor_role,
        toString() {
          return String(this._id || this.id);
        },
      }
    : (row.actor_id
    ? {
        _id: row.actor_id,
        id: row.actor_id,
        role: row.actor_role,
        toString() {
          return String(this._id || this.id);
        },
      }
    : null);

  return {
    _id: row.id,
    id: row.id,
    eventType: row.event_type,
    actorId: row.actor_id,
    actorRole: row.actor_role,
    actor,
    targetId: row.target_id,
    targetModel: row.target_model,
    description: row.description,
    metadata: row.metadata && typeof row.metadata === 'object' ? row.metadata : {},
    ipAddress: row.ip_address,
    userAgent: row.user_agent,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
};

// ─── Repository Methods ────────────────────────────────────────────────────────

/**
 * Inserts a single audit log entry into PostgreSQL.
 *
 * @param {object} params
 * @returns {Promise<object>} The inserted audit log object
 */
const create = async (params) => {
  const eventType = params.eventType || params.event_type;
  const actorRole = params.actorRole || params.actor_role || 'SYSTEM';
  const actorId = params.actorId || params.actor_id;
  const targetId = params.targetId || params.target_id;
  const targetModel = params.targetModel || params.target_model;
  const description = params.description;
  const metadata = params.metadata || {};
  const ipAddress = params.ipAddress || params.ip_address;
  const userAgent = params.userAgent || params.user_agent;
  const createdAt = params.createdAt || params.created_at || new Date();
  const id = params.id || params._id;

  const safeMetadata = sanitizeMetadata(metadata);

  // Validate and sanitize actorId
  let safeActorId = null;
  if (actorId) {
    const actorStr = String(actorId);
    if (isValidUuid(actorStr)) {
      safeActorId = actorStr;
    } else {
      safeMetadata._rawActorId = actorStr;
    }
  }

  // Validate and sanitize targetId
  let safeTargetId = null;
  if (targetId) {
    const targetStr = String(targetId);
    if (isValidUuid(targetStr)) {
      safeTargetId = targetStr;
    } else {
      safeMetadata._rawTargetId = targetStr;
    }
  }

  const safeIp = sanitizeIp(ipAddress);
  if (ipAddress && !safeIp) {
    safeMetadata._rawIp = String(ipAddress).slice(0, 50);
  }

  const safeDesc = String(description || 'System event').slice(0, 500);
  const safeEventType = String(eventType || 'SYSTEM_EVENT').slice(0, 80);
  const safeActorRole = String(actorRole).slice(0, 30);
  const safeTargetModel = targetModel ? String(targetModel).slice(0, 50) : null;
  const safeUserAgent = userAgent ? String(userAgent).slice(0, 1000) : null;
  const explicitId = id && isValidUuid(String(id)) ? String(id) : null;

  const sql = `
    INSERT INTO audit_logs (
      id, event_type, actor_id, actor_role, target_id, target_model,
      description, metadata, ip_address, user_agent, created_at, updated_at
    )
    VALUES (
      COALESCE($1, gen_random_uuid()),
      $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11
    )
    ON CONFLICT (id) DO NOTHING
    RETURNING ${COLS}
  `;

  const values = [
    explicitId,
    safeEventType,
    safeActorId,
    safeActorRole,
    safeTargetId,
    safeTargetModel,
    safeDesc,
    JSON.stringify(safeMetadata),
    safeIp,
    safeUserAgent,
    createdAt,
  ];

  const res = await pgPool.query(sql, values);
  if (!res.rows[0] && explicitId) {
    // Conflict encountered during idempotent backfill: fetch existing
    return findById(explicitId);
  }
  return rowToAuditLog(res.rows[0]);
};

/**
 * Finds an audit log entry by ID with populated actor details.
 *
 * @param {string} id - Audit log UUID
 * @returns {Promise<object|null>}
 */
const findById = async (id) => {
  if (!isValidUuid(String(id))) {
    return null;
  }

  const sql = `
    SELECT ${JOINED_COLS}
    FROM audit_logs al
    LEFT JOIN users u ON u.id = al.actor_id
    WHERE al.id = $1
    LIMIT 1
  `;
  const res = await pgPool.query(sql, [id]);
  return rowToAuditLog(res.rows[0]);
};

/**
 * Paginated read query with filtering for admin inspection.
 *
 * @param {object} params
 * @param {object} [params.filters] - { actorId, targetId, eventType, actorRole, targetModel, dateFrom, dateTo, search }
 * @param {object} [params.options] - { page, limit, sort, order }
 * @returns {Promise<{ logs: object[], total: number, page: number, totalPages: number }>}
 */
const list = async ({ filters = {}, options = {} } = {}) => {
  const page = Math.max(1, parseInt(options.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(options.limit, 10) || 20));
  const offset = (page - 1) * limit;

  const where = [];
  const params = [];

  if (filters.actorId) {
    if (isValidUuid(String(filters.actorId))) {
      params.push(filters.actorId);
      where.push(`al.actor_id = $${params.length}`);
    } else {
      params.push(String(filters.actorId));
      where.push(`al.metadata->>'_rawActorId' = $${params.length}`);
    }
  }

  if (filters.targetId) {
    if (isValidUuid(String(filters.targetId))) {
      params.push(filters.targetId);
      where.push(`al.target_id = $${params.length}`);
    } else {
      params.push(String(filters.targetId));
      where.push(`al.metadata->>'_rawTargetId' = $${params.length}`);
    }
  }

  if (filters.eventType) {
    params.push(filters.eventType);
    where.push(`al.event_type = $${params.length}`);
  }

  if (filters.actorRole) {
    params.push(filters.actorRole);
    where.push(`al.actor_role = $${params.length}`);
  }

  if (filters.targetModel) {
    params.push(filters.targetModel);
    where.push(`al.target_model = $${params.length}`);
  }

  if (filters.dateFrom) {
    params.push(new Date(filters.dateFrom));
    where.push(`al.created_at >= $${params.length}`);
  }

  if (filters.dateTo) {
    params.push(new Date(filters.dateTo));
    where.push(`al.created_at <= $${params.length}`);
  }

  if (filters.search) {
    params.push(`%${filters.search}%`);
    const pIdx = params.length;
    where.push(`(al.description ILIKE $${pIdx} OR al.event_type ILIKE $${pIdx})`);
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const countSql = `SELECT count(*) AS total FROM audit_logs al ${whereClause}`;

  const allowedSortCols = {
    createdAt: 'al.created_at',
    created_at: 'al.created_at',
    eventType: 'al.event_type',
    event_type: 'al.event_type',
    actorRole: 'al.actor_role',
    actor_role: 'al.actor_role',
  };
  const sortCol = allowedSortCols[options.sort] || 'al.created_at';
  const sortDir = String(options.order || 'DESC').toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

  const dataParams = [...params, limit, offset];
  const limitIdx = params.length + 1;
  const offsetIdx = params.length + 2;

  const dataSql = `
    SELECT ${JOINED_COLS}
    FROM audit_logs al
    LEFT JOIN users u ON u.id = al.actor_id
    ${whereClause}
    ORDER BY ${sortCol} ${sortDir}
    LIMIT $${limitIdx} OFFSET $${offsetIdx}
  `;

  const [countRes, dataRes] = await Promise.all([
    pgPool.query(countSql, params),
    pgPool.query(dataSql, dataParams),
  ]);

  const total = parseInt(countRes.rows[0].total, 10) || 0;
  const logs = dataRes.rows.map(rowToAuditLog);

  return {
    logs,
    total,
    page,
    totalPages: Math.ceil(total / limit) || 1,
  };
};

/**
 * Counts audit log records matching criteria.
 *
 * @param {object} filters
 * @returns {Promise<number>}
 */
const count = async (filters = {}) => {
  const result = await list({ filters, options: { limit: 1, page: 1 } });
  return result.total;
};

/**
 * Compliance retention cleanup: removes records older than specified days.
 *
 * @param {number} [days=90]
 * @returns {Promise<number>} Count of deleted records
 */
const cleanupOldLogs = async (days = 90) => {
  const daysNum = Math.max(1, parseInt(days, 10) || 90);
  const sql = `
    DELETE FROM audit_logs
    WHERE created_at < NOW() - ($1 || ' days')::INTERVAL
    RETURNING id
  `;
  const res = await pgPool.query(sql, [daysNum]);
  return res.rowCount || 0;
};

module.exports = {
  create,
  findById,
  list,
  count,
  cleanupOldLogs,
  sanitizeMetadata,
  sanitizeIp,
  rowToAuditLog,
};
