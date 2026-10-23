'use strict';

const { pgPool } = require('../../config/postgres');

const COLS = `
  id, trip_id, booking_id, request_id, farmer_id, provider_id,
  event_type, location_lat, location_lng, location_address,
  notes, recorded_by, occurred_at, created_at, updated_at
`;

const JOINED_COLS = `
  te.id, te.trip_id, te.booking_id, te.request_id, te.farmer_id, te.provider_id,
  te.event_type, te.location_lat, te.location_lng, te.location_address,
  te.notes, te.recorded_by, te.occurred_at, te.created_at, te.updated_at,
  u.id AS recorded_by_user_id, u.full_name AS recorded_by_full_name,
  u.email AS recorded_by_email, u.role AS recorded_by_role
`;

const rowToTracking = (row) => {
  if (!row) { return null; }

  const recordedBy = row.recorded_by_user_id
    ? {
        _id: row.recorded_by_user_id,
        id: row.recorded_by_user_id,
        fullName: row.recorded_by_full_name,
        email: row.recorded_by_email,
        role: row.recorded_by_role,
        toString() { return String(this._id || this.id); },
      }
    : (row.recorded_by ? {
        _id: String(row.recorded_by),
        id: String(row.recorded_by),
        toString() { return String(this._id || this.id); },
      } : null);

  return {
    _id: row.id,
    id: row.id,
    tripId: row.trip_id,
    bookingId: row.booking_id,
    requestId: row.request_id,
    farmerId: row.farmer_id,
    providerId: row.provider_id,
    eventType: row.event_type,
    location: (row.location_lat !== null && row.location_lat !== undefined && row.location_lng !== null && row.location_lng !== undefined)
      ? {
          latitude: parseFloat(row.location_lat),
          longitude: parseFloat(row.location_lng),
          address: row.location_address || undefined,
        }
      : undefined,
    notes: row.notes || '',
    recordedBy,
    occurredAt: row.occurred_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
};

const paginateRows = async ({ where = [], params = [], page = 1, limit = 10, sort = 'created_at', order = 'desc' }) => {
  const allowedSort = {
    createdAt: 'te.created_at',
    updatedAt: 'te.updated_at',
    occurredAt: 'te.occurred_at',
    created_at: 'te.created_at',
  };
  const sortCol = allowedSort[sort] || 'te.created_at';
  const sortDir = String(order).toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const pageLimit = Math.max(1, parseInt(limit, 10) || 10);
  const offset = (pageNum - 1) * pageLimit;
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const pi = params.length + 1;

  const [dataRes, countRes] = await Promise.all([
    pgPool.query(
      `SELECT ${JOINED_COLS}
       FROM tracking_events te
       LEFT JOIN users u ON u.id = te.recorded_by
       ${whereSql}
       ORDER BY ${sortCol} ${sortDir}
       LIMIT $${pi} OFFSET $${pi + 1}`,
      [...params, pageLimit, offset]
    ),
    pgPool.query(
      `SELECT COUNT(*) FROM tracking_events te ${whereSql}`,
      params
    ),
  ]);

  const total = parseInt(countRes.rows[0].count, 10);
  const totalPages = Math.ceil(total / pageLimit);

  return {
    data: dataRes.rows.map(rowToTracking),
    pagination: {
      currentPage: pageNum,
      totalPages,
      totalRecords: total,
      limit: pageLimit,
      hasNextPage: pageNum < totalPages,
      hasPrevPage: pageNum > 1,
    },
  };
};

const isUUID = (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

const findById = async (id) => {
  if (!id || !isUUID(String(id))) { return null; }
  const { rows } = await pgPool.query(
    `SELECT ${JOINED_COLS}
     FROM tracking_events te
     LEFT JOIN users u ON u.id = te.recorded_by
     WHERE te.id = $1 LIMIT 1`,
    [id]
  );
  return rowToTracking(rows[0]);
};

const findLatestByTripId = async (tripId) => {
  if (!tripId || !isUUID(String(tripId))) { return null; }
  const { rows } = await pgPool.query(
    `SELECT ${JOINED_COLS}
     FROM tracking_events te
     LEFT JOIN users u ON u.id = te.recorded_by
     WHERE te.trip_id = $1
     ORDER BY te.created_at DESC
     LIMIT 1`,
    [tripId]
  );
  return rowToTracking(rows[0]);
};

const create = async (data) => {
  const loc = data.location || {};
  const recordedBy = (typeof data.recordedBy === 'object' && data.recordedBy !== null)
    ? (data.recordedBy._id || data.recordedBy.id)
    : data.recordedBy;

  const { rows } = await pgPool.query(
    `WITH inserted AS (
       INSERT INTO tracking_events (
         trip_id, booking_id, request_id, farmer_id, provider_id,
         event_type, location_lat, location_lng, location_address,
         notes, recorded_by, occurred_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       RETURNING *
     )
     SELECT
       i.id, i.trip_id, i.booking_id, i.request_id, i.farmer_id, i.provider_id,
       i.event_type, i.location_lat, i.location_lng, i.location_address,
       i.notes, i.recorded_by, i.occurred_at, i.created_at, i.updated_at,
       u.id AS recorded_by_user_id, u.full_name AS recorded_by_full_name,
       u.email AS recorded_by_email, u.role AS recorded_by_role
     FROM inserted i
     LEFT JOIN users u ON u.id = i.recorded_by`,
    [
      data.tripId,
      data.bookingId || null,
      data.requestId || null,
      data.farmerId || null,
      data.providerId || null,
      data.eventType,
      loc.latitude ?? null,
      loc.longitude ?? null,
      loc.address || null,
      data.notes || '',
      recordedBy,
      data.occurredAt || new Date(),
    ]
  );
  return rowToTracking(rows[0]);
};

const list = async (filters = {}, opts = {}) => {
  const where = [];
  const params = [];
  let pi = 1;

  const fieldMap = {
    tripId: 'te.trip_id',
    farmerId: 'te.farmer_id',
    providerId: 'te.provider_id',
    eventType: 'te.event_type',
  };

  for (const [field, column] of Object.entries(fieldMap)) {
    if (filters[field]) {
      if (Array.isArray(filters[field])) {
        where.push(`${column} = ANY($${pi++}::uuid[])`);
      } else {
        where.push(`${column} = $${pi++}`);
      }
      params.push(filters[field]);
    }
  }

  return paginateRows({ where, params, ...opts });
};

const update = async (id, fields) => {
  const values = [id];
  const sets = [];
  let pi = 2;
  if (fields.location !== undefined) {
    sets.push(`location_lat = $${pi++}`, `location_lng = $${pi++}`, `location_address = $${pi++}`);
    values.push(fields.location?.latitude ?? null, fields.location?.longitude ?? null, fields.location?.address || null);
  }
  if (fields.notes !== undefined) {
    sets.push(`notes = $${pi++}`);
    values.push(fields.notes);
  }
  if (!sets.length) { return findById(id); }

  const { rows } = await pgPool.query(
    `WITH updated AS (
       UPDATE tracking_events
       SET ${sets.join(', ')}, updated_at = NOW()
       WHERE id = $1
       RETURNING *
     )
     SELECT
       u_row.id, u_row.trip_id, u_row.booking_id, u_row.request_id, u_row.farmer_id, u_row.provider_id,
       u_row.event_type, u_row.location_lat, u_row.location_lng, u_row.location_address,
       u_row.notes, u_row.recorded_by, u_row.occurred_at, u_row.created_at, u_row.updated_at,
       u.id AS recorded_by_user_id, u.full_name AS recorded_by_full_name,
       u.email AS recorded_by_email, u.role AS recorded_by_role
     FROM updated u_row
     LEFT JOIN users u ON u.id = u_row.recorded_by`,
    values
  );
  return rowToTracking(rows[0]);
};

module.exports = { findById, findLatestByTripId, create, list, update };
