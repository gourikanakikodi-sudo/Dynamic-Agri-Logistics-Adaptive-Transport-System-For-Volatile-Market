'use strict';

/**
 * Analytics Service — PostgreSQL authoritative implementation
 *
 * All entity counts and financials now query PostgreSQL directly.
 */

const { pgPool } = require('../../config/postgres');
const ApiError   = require('../../utils/ApiError');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');
const { ADMIN_ROLES } = require('../../constants/roles.constants');

// ─── PostgreSQL count helper ───────────────────────────────────────────────────

/**
 * Count rows grouped by an enum column in a PG table.
 * Returns { [value]: count, ... }
 */
const pgCountByField = async (table, field, whereClause = '', params = []) => {
  const sql = `
    SELECT ${field} AS val, COUNT(*)::int AS cnt
    FROM ${table}
    ${whereClause ? `WHERE ${whereClause}` : ''}
    GROUP BY ${field}
  `;
  const { rows } = await pgPool.query(sql, params);
  return rows.reduce((acc, r) => {
    if (r.val !== null && r.val !== undefined) {acc[r.val] = r.cnt;}
    return acc;
  }, {});
};

// ─── Invoice totals (PostgreSQL) ───────────────────────────────────────────────

const pgInvoiceTotals = async (whereClause = '', params = []) => {
  const sql = `
    SELECT
      COUNT(*)::int AS invoice_count,
      COALESCE(SUM(total_amount), 0)::numeric(12,2) AS total_billed,
      COALESCE(SUM(CASE WHEN status = 'PAID' THEN total_amount ELSE 0 END), 0)::numeric(12,2) AS total_paid
    FROM invoices
    ${whereClause ? `WHERE ${whereClause}` : ''}
  `;
  const { rows } = await pgPool.query(sql, params);
  const row = rows[0];
  return {
    invoiceCount: parseInt(row?.invoice_count || 0, 10),
    totalBilled:  parseFloat(row?.total_billed || 0),
    totalPaid:    parseFloat(row?.total_paid || 0),
  };
};

// ─── getPlatformSummary ────────────────────────────────────────────────────────

const getPlatformSummary = async (query, actor) => {
  if (!ADMIN_ROLES.includes(actor.role)) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Only admins can view platform analytics.');
  }

  // Build optional date filters for PG
  const from = query.from ? new Date(query.from) : null;
  const to   = query.to   ? new Date(query.to)   : null;

  // PG date filter clause
  const pgDateWhere = (col) => {
    if (from && to)  {return `${col} >= $1 AND ${col} <= $2`;}
    if (from)        {return `${col} >= $1`;}
    if (to)          {return `${col} <= $1`;}
    return '';
  };
  const pgDateParams = from && to ? [from, to] : from ? [from] : to ? [to] : [];

  // Soft-delete filter for PG entities
  const pgNotDeleted = (col = 'created_at') => `is_deleted = FALSE${pgDateWhere(col) ? ` AND ${pgDateWhere(col)}` : ''}`;

  const visibleUsers = pgNotDeleted() + " AND role IN ('ADMIN','SUPER_ADMIN','FARMER','AGENT','LOGISTICS_PROVIDER','DRIVER')";
  // Run all counts in parallel
  const [
    usersByRole,
    usersByStatus,
    providersByVerification,
    driversByAvailability,
    vehiclesByStatus,
    requestsByStatus,
    bookingsByStatus,
    tripsByStatus,
    quotationsByStatus,
    invoicesByStatus,
    financials,
  ] = await Promise.all([
    pgCountByField('users',               'role',                visibleUsers, pgDateParams),
    pgCountByField('users',               'status',              visibleUsers, pgDateParams),
    pgCountByField('logistics_providers', 'verification_status', pgNotDeleted(), pgDateParams),
    pgCountByField('drivers',             'availability',        pgNotDeleted(), pgDateParams),
    pgCountByField('vehicles',            'status',              pgNotDeleted(), pgDateParams),
    pgCountByField('transport_requests',  'status',              pgDateWhere('created_at'), pgDateParams),
    pgCountByField('bookings',            'status',              pgDateWhere('created_at'), pgDateParams),
    pgCountByField('trips',               'status',              pgDateWhere('created_at'), pgDateParams),
    pgCountByField('quotations',          'status',              pgDateWhere('created_at'), pgDateParams),
    pgCountByField('invoices',            'status',              pgDateWhere('created_at'), pgDateParams),
    pgInvoiceTotals(pgDateWhere('created_at'), pgDateParams),
  ]);

  return {
    range: { from: query.from || null, to: query.to || null },
    users:      { byRole: usersByRole, byStatus: usersByStatus },
    operations: {
      providersByVerification,
      driversByAvailability,
      vehiclesByStatus,
      transportRequestsByStatus: requestsByStatus,
      quotationsByStatus,
      bookingsByStatus,
      tripsByStatus,
    },
    financials: { invoicesByStatus, ...financials },
  };
};

module.exports = { getPlatformSummary };
