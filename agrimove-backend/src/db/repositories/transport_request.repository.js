'use strict';

/**
 * TransportRequestRepository — PostgreSQL data-access for transport_requests.
 *
 * MongoDB TransportRequest model stays intact for:
 *   quotation.service, analytics.service, evaluation.service (not yet migrated).
 */

const { pgPool } = require('../../config/postgres');

// ─── Column list ──────────────────────────────────────────────────────────────

const COLS = `
  id, requester_id, crop_id, listing_id,
  crop_name, crop_category, perishability_level,
  quantity_tonnes, unit,
  pickup_address, pickup_city, pickup_state, pickup_lng, pickup_lat,
  destination_address, destination_city, destination_state, destination_lng, destination_lat,
  requested_pickup_time, delivery_deadline,
  preferred_vehicle_type, budget_max, special_requirements, notes,
  status, matching_results, booking_id,
  cancellation_reason,
  created_at, updated_at
`;

// ─── Row mapper ───────────────────────────────────────────────────────────────

const rowToRequest = (row, cropRow, requesterRow) => {
  if (!row) {return null;}

  const req = {
    _id:  row.id,
    id:   row.id,
    listingId: row.listing_id,
    requesterId: row.requester_id,
    cropId:      row.crop_id,
    cropName:           row.crop_name,
    cropCategory:       row.crop_category,
    perishabilityLevel: row.perishability_level,
    quantityTonnes: parseFloat(row.quantity_tonnes) || 0,
    unit: row.unit,
    pickupLocation: {
      address: row.pickup_address,
      city:    row.pickup_city,
      state:   row.pickup_state,
      ...(row.pickup_lng !== null && row.pickup_lng !== undefined ? { coordinates: [row.pickup_lng, row.pickup_lat] } : {}),
    },
    destination: {
      address: row.destination_address,
      city:    row.destination_city,
      state:   row.destination_state,
      ...(row.destination_lng !== null && row.destination_lng !== undefined ? { coordinates: [row.destination_lng, row.destination_lat] } : {}),
    },
    requestedPickupTime:  row.requested_pickup_time,
    deliveryDeadline:     row.delivery_deadline,
    preferredVehicleType: row.preferred_vehicle_type,
    budgetMax:            (row.budget_max !== null && row.budget_max !== undefined) ? parseFloat(row.budget_max) : undefined,
    specialRequirements:  row.special_requirements,
    notes:                row.notes,
    status:               row.status,
    matchingResults:      row.matching_results || [],
    bookingId:            row.booking_id,
    cancellationReason:   row.cancellation_reason,
    createdAt:            row.created_at,
    updatedAt:            row.updated_at,
  };

  if (cropRow) {
    req.cropId = {
      _id:                cropRow.id,
      id:                 cropRow.id,
      name:               cropRow.name,
      category:           cropRow.category,
      perishabilityLevel: cropRow.perishability_level,
      shelfLifeHours:     cropRow.shelf_life_hours,
      requiresRefrigeration: cropRow.requires_refrigeration,
    };
  }

  if (requesterRow) {
    req.requesterId = {
      _id:      requesterRow.id,
      id:       requesterRow.id,
      fullName: requesterRow.full_name,
      email:    requesterRow.email,
      phone:    requesterRow.phone,
    };
  }

  return req;
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const getCropRow = async (cropId) => {
  if (!cropId) {return null;}
  const { rows } = await pgPool.query(
    'SELECT id, name, category, perishability_level, shelf_life_hours, requires_refrigeration FROM crops WHERE id = $1 LIMIT 1',
    [cropId]
  );
  return rows[0] || null;
};

const getRequesterRow = async (requesterId) => {
  if (!requesterId) {return null;}
  const { rows } = await pgPool.query(
    'SELECT id, full_name, email, phone FROM users WHERE id = $1 LIMIT 1',
    [requesterId]
  );
  return rows[0] || null;
};

// ─── Read ─────────────────────────────────────────────────────────────────────

const findById = async (id, { withCrop = false, withRequester = false } = {}) => {
  if (!id) {return null;}
  const { rows } = await pgPool.query(
    `SELECT ${COLS} FROM transport_requests WHERE id = $1 LIMIT 1`,
    [id]
  );
  if (!rows[0]) {return null;}
  const row = rows[0];
  const [cropRow, requesterRow] = await Promise.all([
    withCrop      ? getCropRow(row.crop_id)         : Promise.resolve(null),
    withRequester ? getRequesterRow(row.requester_id) : Promise.resolve(null),
  ]);
  return rowToRequest(row, cropRow, requesterRow);
};

/** Paginated list with role-scoped filters. */
const list = async ({
  page = 1, limit = 10, sort = 'created_at', order = 'desc',
  requesterId, status, statuses, cropId, excludeRejectedByProviderId,
} = {}) => {
  const offset     = (page - 1) * limit;
  const conditions = [];
  const params     = [];
  let pi = 1;

  if (requesterId) { conditions.push(`requester_id = $${pi++}`); params.push(requesterId); }
  if (statuses?.length) {
    const placeholders = statuses.map((_, index) => `$${pi + index}`);
    conditions.push(`status::text IN (${placeholders.join(', ')})`);
    params.push(...statuses);
    pi += statuses.length;
  } else if (status) {
    conditions.push(`status = $${pi++}`);
    params.push(status);
  }
  if (cropId)      { conditions.push(`crop_id = $${pi++}`);      params.push(cropId); }
  if (excludeRejectedByProviderId) {
    conditions.push(`NOT EXISTS (
      SELECT 1 FROM provider_request_rejections prr
      WHERE prr.request_id = transport_requests.id AND prr.provider_id = $${pi++}
    )`);
    params.push(excludeRejectedByProviderId);
  }

  const where   = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const sortCol = ['created_at','updated_at','status','delivery_deadline'].includes(sort) ? sort : 'created_at';
  const sortDir = order === 'asc' ? 'ASC' : 'DESC';

  const dataQ  = `SELECT ${COLS} FROM transport_requests ${where} ORDER BY ${sortCol} ${sortDir} LIMIT $${pi} OFFSET $${pi+1}`;
  const countQ = `SELECT COUNT(*) FROM transport_requests ${where}`;

  const [dataRes, countRes] = await Promise.all([
    pgPool.query(dataQ,  [...params, limit, offset]),
    pgPool.query(countQ, params),
  ]);

  const total      = parseInt(countRes.rows[0].count, 10);
  const totalPages = Math.ceil(total / limit);

  const data = await Promise.all(
    dataRes.rows.map(async (row) => {
      const [cropRow, requesterRow] = await Promise.all([
        getCropRow(row.crop_id),
        getRequesterRow(row.requester_id),
      ]);
      return rowToRequest(row, cropRow, requesterRow);
    })
  );

  return {
    data,
    pagination: {
      currentPage:  page,
      totalPages,
      totalRecords: total,
      limit,
      hasNextPage:  page < totalPages,
      hasPrevPage:  page > 1,
    },
  };
};

// ─── Create ───────────────────────────────────────────────────────────────────

const create = async ({
  requesterId, cropId, cropName, cropCategory, perishabilityLevel,
  quantityTonnes, unit = 'TONNE',
  pickupLocation, destination,
  requestedPickupTime, deliveryDeadline,
  preferredVehicleType, budgetMax, specialRequirements, notes,
  status = 'DRAFT', listingId = null,
}) => {
  const { rows } = await pgPool.query(
    `INSERT INTO transport_requests (
       requester_id, crop_id,
       crop_name, crop_category, perishability_level,
       quantity_tonnes, unit,
       pickup_address, pickup_city, pickup_state, pickup_lng, pickup_lat,
       destination_address, destination_city, destination_state, destination_lng, destination_lat,
       requested_pickup_time, delivery_deadline,
       preferred_vehicle_type, budget_max, special_requirements, notes,
       status, listing_id
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)
     RETURNING ${COLS}`,
    [
      requesterId, cropId,
      cropName, cropCategory, perishabilityLevel,
      quantityTonnes, unit,
      pickupLocation.address, pickupLocation.city || null, pickupLocation.state || null,
      pickupLocation.coordinates?.[0] ?? null, pickupLocation.coordinates?.[1] ?? null,
      destination.address,   destination.city   || null, destination.state   || null,
      destination.coordinates?.[0]   ?? null, destination.coordinates?.[1]   ?? null,
      requestedPickupTime, deliveryDeadline,
      preferredVehicleType || null, budgetMax ?? null, specialRequirements || null, notes || null,
      status, listingId,
    ]
  );
  return rowToRequest(rows[0], null, null);
};

// ─── Update ───────────────────────────────────────────────────────────────────

/** Partial update — only provided fields are changed. */
const updateById = async (id, fields) => {
  const colMap = {
    status:               'status',
    bookingId:            'booking_id',
    cancellationReason:   'cancellation_reason',
    matchingResults:      'matching_results',
    quantityTonnes:       'quantity_tonnes',
    unit:                 'unit',
    requestedPickupTime:  'requested_pickup_time',
    deliveryDeadline:     'delivery_deadline',
    preferredVehicleType: 'preferred_vehicle_type',
    budgetMax:            'budget_max',
    specialRequirements:  'special_requirements',
    notes:                'notes',
  };

  const setClauses = [];
  const values     = [id];
  let pi = 2;

  for (const [k, v] of Object.entries(fields)) {
    const col = colMap[k] || k;
    // JSONB needs explicit cast
    if (k === 'matchingResults') {
      setClauses.push(`matching_results = $${pi++}::jsonb`);
      values.push(JSON.stringify(v));
    } else {
      setClauses.push(`${col} = $${pi++}`);
      values.push(v);
    }
  }

  if (setClauses.length === 0) {return findById(id);}

  const { rows } = await pgPool.query(
    `UPDATE transport_requests SET ${setClauses.join(', ')}, updated_at = NOW()
     WHERE id = $1 RETURNING ${COLS}`,
    values
  );
  return rowToRequest(rows[0], null, null);
};

// ─── Exports ──────────────────────────────────────────────────────────────────

const updateMatchingResults = async (id, matchingResults) => {
  const status = matchingResults.length > 0 ? 'MATCHED' : 'OPEN';
  const { rows } = await pgPool.query(
    `UPDATE transport_requests
     SET status = $2, matching_results = $3::jsonb, updated_at = NOW()
     WHERE id = $1 AND status IN ('OPEN', 'MATCHED') AND booking_id IS NULL
     RETURNING ${COLS}`,
    [id, status, JSON.stringify(matchingResults)]
  );
  return rows[0] ? rowToRequest(rows[0], null, null) : null;
};
module.exports = {
  findById,
  list,
  create,
  updateById,
  updateMatchingResults,
  // expose raw pool for use in transactions
  pgPool,
};
