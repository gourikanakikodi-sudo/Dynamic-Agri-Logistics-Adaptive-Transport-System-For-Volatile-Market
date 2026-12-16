'use strict';

/**
 * BookingRepository — PostgreSQL data-access for bookings.
 *
 * Supports transactional booking creation (optional pg client parameter)
 * and persists the adaptive-pricing audit columns alongside cost fields.
 */

const { pgPool } = require('../../config/postgres');

// ─── Column list ──────────────────────────────────────────────────────────────

const COLS = `
  id, request_id, farmer_id, vehicle_id, provider_id,
  matching_score, score_breakdown, matching_mode,
  estimated_cost, agreed_cost,
  base_price, dynamic_multiplier, pricing_breakdown,
  status,
  confirmed_at, rejected_at, cancelled_at, completed_at,
  rejection_reason, cancellation_reason,
  trip_id,
  created_at, updated_at
`;

// ─── Row mapper ───────────────────────────────────────────────────────────────

const rowToBooking = (row, requestRow, vehicleRow, providerRow, farmerRow) => {
  if (!row) {return null;}

  const booking = {
    _id:              row.id,
    id:               row.id,
    requestId:        row.request_id,
    farmerId:         row.farmer_id,
    vehicleId:        row.vehicle_id,
    providerId:       row.provider_id,
    matchingScore:    (row.matching_score !== null && row.matching_score !== undefined) ? parseFloat(row.matching_score) : null,
    scoreBreakdown:   row.score_breakdown || {},
    matchingMode:     row.matching_mode,
    estimatedCost:    (row.estimated_cost !== null && row.estimated_cost !== undefined) ? parseFloat(row.estimated_cost) : null,
    agreedCost:       (row.agreed_cost !== null && row.agreed_cost !== undefined) ? parseFloat(row.agreed_cost) : null,
    basePrice:        (row.base_price !== null && row.base_price !== undefined) ? parseFloat(row.base_price) : null,
    dynamicMultiplier: (row.dynamic_multiplier !== null && row.dynamic_multiplier !== undefined) ? parseFloat(row.dynamic_multiplier) : null,
    pricingBreakdown: row.pricing_breakdown || null,
    status:           row.status,
    confirmedAt:      row.confirmed_at,
    rejectedAt:       row.rejected_at,
    cancelledAt:      row.cancelled_at,
    completedAt:      row.completed_at,
    rejectionReason:  row.rejection_reason,
    cancellationReason: row.cancellation_reason,
    tripId:           row.trip_id,
    createdAt:        row.created_at,
    updatedAt:        row.updated_at,
  };

  if (requestRow) {
    booking.requestId = {
      _id:           requestRow.id,
      id:            requestRow.id,
      cropName:      requestRow.crop_name,
      quantityTonnes: parseFloat(requestRow.quantity_tonnes) || 0,
      pickupLocation: {
        address: requestRow.pickup_address,
        city:    requestRow.pickup_city,
        state:   requestRow.pickup_state,
      },
      destination: {
        address: requestRow.destination_address,
        city:    requestRow.destination_city,
        state:   requestRow.destination_state,
      },
      status: requestRow.status,
    };
  }

  if (vehicleRow) {
    booking.vehicleId = {
      _id:                vehicleRow.id,
      id:                 vehicleRow.id,
      vehicleType:        vehicleRow.vehicle_type,
      registrationNumber: vehicleRow.registration_number,
      capacity: {
        weightTons:    vehicleRow.capacity_weight_tons,
        volumeCubicFt: vehicleRow.capacity_volume_cubic_ft,
      },
    };
  }

  if (providerRow) {
    booking.providerId = {
      _id:          providerRow.id,
      id:           providerRow.id,
      companyName:  providerRow.company_name,
      contactPhone: providerRow.contact_phone,
    };
  }

  if (farmerRow) {
    booking.farmerId = {
      _id:      farmerRow.id,
      id:       farmerRow.id,
      fullName: farmerRow.full_name,
      email:    farmerRow.email,
      phone:    farmerRow.phone,
    };
  }

  return booking;
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const getRequestRow = async (id) => {
  if (!id) {return null;}
  const { rows } = await pgPool.query(
    `SELECT id, crop_name, quantity_tonnes, pickup_address, pickup_city, pickup_state,
            destination_address, destination_city, destination_state, status
     FROM transport_requests WHERE id = $1 LIMIT 1`, [id]
  );
  return rows[0] || null;
};

const getVehicleRow = async (id) => {
  if (!id) {return null;}
  const { rows } = await pgPool.query(
    'SELECT id, vehicle_type, registration_number, capacity_weight_tons, capacity_volume_cubic_ft FROM vehicles WHERE id = $1 LIMIT 1',
    [id]
  );
  return rows[0] || null;
};

const getProviderRow = async (id) => {
  if (!id) {return null;}
  const { rows } = await pgPool.query(
    'SELECT id, company_name, contact_phone FROM logistics_providers WHERE id = $1 LIMIT 1',
    [id]
  );
  return rows[0] || null;
};

const getFarmerRow = async (id) => {
  if (!id) {return null;}
  const { rows } = await pgPool.query(
    'SELECT id, full_name, email, phone FROM users WHERE id = $1 LIMIT 1',
    [id]
  );
  return rows[0] || null;
};

// ─── Read ─────────────────────────────────────────────────────────────────────

const findById = async (id, { withRequest = false, withVehicle = false, withProvider = false, withFarmer = false } = {}) => {
  if (!id) {return null;}
  const { rows } = await pgPool.query(
    `SELECT ${COLS} FROM bookings WHERE id = $1 LIMIT 1`, [id]
  );
  if (!rows[0]) {return null;}
  const row = rows[0];
  const [requestRow, vehicleRow, providerRow, farmerRow] = await Promise.all([
    withRequest  ? getRequestRow(row.request_id)   : Promise.resolve(null),
    withVehicle  ? getVehicleRow(row.vehicle_id)   : Promise.resolve(null),
    withProvider ? getProviderRow(row.provider_id) : Promise.resolve(null),
    withFarmer   ? getFarmerRow(row.farmer_id)     : Promise.resolve(null),
  ]);
  return rowToBooking(row, requestRow, vehicleRow, providerRow, farmerRow);
};

/** Check if a booking already exists for a given request (unique constraint). */
const existsByRequestId = async (requestId) => {
  const { rows } = await pgPool.query(
    'SELECT 1 FROM bookings WHERE request_id = $1 LIMIT 1', [requestId]
  );
  return rows.length > 0;
};

/** Paginated list. */
const list = async ({
  page = 1, limit = 10, sort = 'created_at', order = 'desc',
  farmerId, providerId, status,
} = {}) => {
  const offset     = (page - 1) * limit;
  const conditions = [];
  const params     = [];
  let pi = 1;

  if (farmerId)   { conditions.push(`farmer_id = $${pi++}`);   params.push(farmerId); }
  if (providerId) { conditions.push(`provider_id = $${pi++}`); params.push(providerId); }
  if (status)     { conditions.push(`status = $${pi++}`);      params.push(status); }

  const where   = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const sortCol = ['created_at','updated_at','status'].includes(sort) ? sort : 'created_at';
  const sortDir = order === 'asc' ? 'ASC' : 'DESC';

  const dataQ  = `SELECT ${COLS} FROM bookings ${where} ORDER BY ${sortCol} ${sortDir} LIMIT $${pi} OFFSET $${pi+1}`;
  const countQ = `SELECT COUNT(*) FROM bookings ${where}`;

  const [dataRes, countRes] = await Promise.all([
    pgPool.query(dataQ,  [...params, limit, offset]),
    pgPool.query(countQ, params),
  ]);

  const total      = parseInt(countRes.rows[0].count, 10);
  const totalPages = Math.ceil(total / limit);

  const data = await Promise.all(
    dataRes.rows.map(async (row) => {
      const [requestRow, vehicleRow, providerRow] = await Promise.all([
        getRequestRow(row.request_id),
        getVehicleRow(row.vehicle_id),
        getProviderRow(row.provider_id),
      ]);
      return rowToBooking(row, requestRow, vehicleRow, providerRow, null);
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

/**
 * @param {object}          data
 * @param {pg.Client|null}  [client]  Optional transactional pg client
 */
const create = async ({
  requestId, farmerId, vehicleId, providerId,
  matchingScore, scoreBreakdown = {}, matchingMode = 'MULTIFACTOR',
  estimatedCost, status = 'PENDING',
  basePrice = null, dynamicMultiplier = null, pricingBreakdown = null,
}, client) => {
  const db = client || pgPool;
  const { rows } = await db.query(
    `INSERT INTO bookings (
       request_id, farmer_id, vehicle_id, provider_id,
       matching_score, score_breakdown, matching_mode,
       estimated_cost, status,
       base_price, dynamic_multiplier, pricing_breakdown
     ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12::jsonb)
     RETURNING ${COLS}`,
    [
      requestId, farmerId, vehicleId, providerId,
      matchingScore ?? null, JSON.stringify(scoreBreakdown), matchingMode,
      estimatedCost ?? null, status,
      basePrice ?? null, dynamicMultiplier ?? null,
      JSON.stringify(pricingBreakdown ?? {}),
    ]
  );
  return rowToBooking(rows[0], null, null, null, null);
};

// ─── Update ───────────────────────────────────────────────────────────────────

/**
 * @param {string}          id
 * @param {object}          fields
 * @param {pg.Client|null}  [client]  Optional transactional pg client
 */
const updateById = async (id, fields, client) => {
  const db = client || pgPool;

  const colMap = {
    status:             'status',
    confirmedAt:        'confirmed_at',
    rejectedAt:         'rejected_at',
    cancelledAt:        'cancelled_at',
    completedAt:        'completed_at',
    rejectionReason:    'rejection_reason',
    cancellationReason: 'cancellation_reason',
    tripId:             'trip_id',
    agreedCost:         'agreed_cost',
    basePrice:          'base_price',
    dynamicMultiplier:  'dynamic_multiplier',
    pricingBreakdown:   'pricing_breakdown',
  };

  const setClauses = [];
  const values     = [id];
  let pi = 2;

  for (const [k, v] of Object.entries(fields)) {
    const col = colMap[k] || k;
    // JSONB columns need an explicit cast
    if (k === 'pricingBreakdown' || k === 'scoreBreakdown') {
      setClauses.push(`${colMap[k] || (k === 'scoreBreakdown' ? 'score_breakdown' : col)} = $${pi++}::jsonb`);
    } else {
      setClauses.push(`${col} = $${pi++}`);
    }
    values.push(k === 'pricingBreakdown' || k === 'scoreBreakdown' ? JSON.stringify(v ?? {}) : v);
  }

  if (setClauses.length === 0) { return findById(id); }

  const { rows } = await db.query(
    `UPDATE bookings SET ${setClauses.join(', ')}, updated_at = NOW()
     WHERE id = $1 RETURNING ${COLS}`,
    values
  );
  return rowToBooking(rows[0], null, null, null, null);
};

module.exports = {
  findById,
  existsByRequestId,
  list,
  create,
  updateById,
  pgPool,
};
