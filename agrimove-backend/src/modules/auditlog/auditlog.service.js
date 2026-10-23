'use strict';

/**
 * AuditLog Service — PostgreSQL Authoritative Implementation (Phase 2D)
 *
 * The single entry point for creating and querying audit log entries.
 * Called by service layers after successful operations.
 *
 * Critical design rules:
 *   - PostgreSQL is the authoritative persistence engine via AuditLogRepository.
 *   - AuditLog failure must NEVER fail the parent business request or trigger unsafe retries.
 *   - Writes are safe, non-blocking, and catch internal write errors with full diagnostic logs.
 *   - Callers can fire-and-forget OR await without error propagation.
 *   - Sensitive fields (passwords, tokens, OTPs, auth headers) are scrubbed before storage.
 */

const AuditLogRepo = require('../../db/repositories/audit_log.repository');
const logger = require('../../config/logger');

/**
 * Creates an audit log entry safely.
 *
 * @param {object} params
 * @param {string} params.eventType     - From AUDIT_EVENTS constants
 * @param {string} [params.actorId]     - The user performing the action (or null for system/anonymous)
 * @param {string} [params.actorRole]   - Denormalized role for fast queries
 * @param {string} [params.targetId]    - The entity being modified
 * @param {string} [params.targetModel] - Target entity model name
 * @param {string} params.description   - Human-readable event description
 * @param {object} [params.metadata]    - Safe before/after snapshot (secrets automatically stripped)
 * @param {string} [params.ipAddress]   - Request IP address
 * @param {string} [params.userAgent]   - Request User-Agent header
 * @returns {Promise<object|null>}
 */
const log = (params) => {
  return AuditLogRepo.create(params).catch((err) => {
    logger.error(`[AuditLog] Write failed [${params?.eventType || 'UNKNOWN'}]: ${err.message}`, {
      error: err.stack,
      eventType: params?.eventType,
      actorId: params?.actorId,
      actorRole: params?.actorRole,
    });
    return null;
  });
};

/**
 * Paginated read — used by admin audit log endpoints.
 *
 * @param {object} [filters={}] - { actorId?, targetId?, eventType?, actorRole?, targetModel?, dateFrom?, dateTo?, search? }
 * @param {object} [options={}] - { page, limit, sort, order }
 * @returns {Promise<{ logs: object[], total: number, page: number, totalPages: number }>}
 */
const getAuditLogs = async (filters = {}, options = {}) => {
  return AuditLogRepo.list({ filters, options });
};

/**
 * Retrieves a single audit log entry with actor details.
 *
 * @param {string} id - Audit log UUID
 * @returns {Promise<object|null>}
 */
const getAuditLogById = async (id) => {
  return AuditLogRepo.findById(id);
};

module.exports = {
  log,
  getAuditLogs,
  getAuditLogById,
};
