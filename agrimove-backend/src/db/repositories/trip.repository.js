'use strict';

/**
 * TripRepository — PostgreSQL data-access for trips.
 *
 * MongoDB Trip model stays intact for:
 *   tracking.service, analytics.service (not yet migrated).
 */

const { pgPool } = require('../../config/postgres');

// ─── Column list ──────────────────────────────────────────────────────────────

const COLS = `
  id, booking_id, request_id, vehicle_id, driver_id, provider_id, farmer_id,
  status, workflow_stage, delivered_quantity_kg,
  accepted_at, started_at, delivered_at, cancelled_at,
  cancellation_reason, delivery_notes, proof_document_url,
  delivery_confirmed_by, delivery_confirmed_at,
  delivery_confirmation_notes, delivery_proof_url, delivery_is_confirmed,
  created_at, updated_at
`;

// ─── Row mapper ───────────────────────────────────────────────────────────────

const rowToTrip = (row, bookingRow, vehicleRow, driverRow, farmerRow, providerRow, requestRow) => {
  if (!row) {return null;}

  const trip = {
    _id:        row.id,
    id:         row.id,
    bookingId:  row.booking_id,
    requestId:  row.request_id,
    vehicleId:  row.vehicle_id,
    driverId:   row.driver_id,
    providerId: row.provider_id,
    farmerId:   row.farmer_id,
    status:     row.status,
    workflowStage: row.workflow_stage,
    acceptedAt:  row.accepted_at,
    startedAt:   row.started_at,
    deliveredAt: row.delivered_at,
    cancelledAt: row.cancelled_at,
    cancellationReason: row.cancellation_reason,
    deliveryNotes:      row.delivery_notes,
    proofDocumentUrl:   row.proof_document_url,
    deliveryConfirmation: {
      deliveredQuantityKg: row.delivered_quantity_kg == null ? null : Number(row.delivered_quantity_kg),
      confirmedBy:  row.delivery_confirmed_by,
      confirmedAt:  row.delivery_confirmed_at,
      notes:        row.delivery_confirmation_notes || '',
      proofUrl:     row.delivery_proof_url || '',
      isConfirmed:  row.delivery_is_confirmed,
    },
    createdAt:  row.created_at,
    updatedAt:  row.updated_at,
  };

  if (bookingRow) {
    trip.bookingId = {
      _id:           bookingRow.id,
      id:            bookingRow.id,
      estimatedCost: (bookingRow.estimated_cost !== null && bookingRow.estimated_cost !== undefined) ? parseFloat(bookingRow.estimated_cost) : null,
      status:        bookingRow.status,
    };
  }

  if (vehicleRow) {
    trip.vehicleId = {
      _id:                vehicleRow.id,
      id:                 vehicleRow.id,
      vehicleType:        vehicleRow.vehicle_type,
      registrationNumber: vehicleRow.registration_number,
    };
  }

  if (driverRow) {
    trip.driverId = {
      _id:           driverRow.id,
      id:            driverRow.id,
      licenseNumber: driverRow.license_number,
      userId:        driverRow.user_id,
      fullName:      driverRow.full_name,
      phone:         driverRow.phone,
    };
  }

  if (farmerRow) {
    trip.farmerId = {
      _id:      farmerRow.id,
      id:       farmerRow.id,
      fullName: farmerRow.full_name,
      phone:    farmerRow.phone,
    };
  }

  if (providerRow) {
    trip.providerId = {
      _id: providerRow.id,
      id: providerRow.id,
      companyName: providerRow.company_name,
    };
  }

  if (requestRow) {
    trip.requestId = {
      _id: requestRow.id,
      id: requestRow.id,
      cropName: requestRow.crop_name,
      quantityTonnes: parseFloat(requestRow.quantity_tonnes) || 0,
      pickupLocation: {
        address: requestRow.pickup_address,
        city: requestRow.pickup_city,
        state: requestRow.pickup_state,
      },
      destination: {
        address: requestRow.destination_address,
        city: requestRow.destination_city,
        state: requestRow.destination_state,
      },
    };
  }

  return trip;
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const getBookingRow = async (id) => {
  if (!id) {return null;}
  const { rows } = await pgPool.query(
    'SELECT id, estimated_cost, status FROM bookings WHERE id = $1 LIMIT 1', [id]
  );
  return rows[0] || null;
};

const getVehicleRow = async (id) => {
  if (!id) {return null;}
  const { rows } = await pgPool.query(
    'SELECT id, vehicle_type, registration_number FROM vehicles WHERE id = $1 LIMIT 1', [id]
  );
  return rows[0] || null;
};

const getDriverRow = async (id) => {
  if (!id) {return null;}
  const { rows } = await pgPool.query(
    `SELECT d.id, d.license_number, d.user_id, u.full_name, u.phone
     FROM drivers d
     LEFT JOIN users u ON u.id = d.user_id
     WHERE d.id = $1 LIMIT 1`,
    [id]
  );
  return rows[0] || null;
};

const getProviderRow = async (id) => {
  if (!id) {
    return null;
  }
  const { rows } = await pgPool.query(
    'SELECT id, company_name FROM logistics_providers WHERE id = $1 LIMIT 1', [id]
  );
  return rows[0] || null;
};

const getFarmerRow = async (id) => {
  if (!id) {return null;}
  const { rows } = await pgPool.query(
    'SELECT id, full_name, phone FROM users WHERE id = $1 LIMIT 1', [id]
  );
  return rows[0] || null;
};

const getRequestRow = async (id) => {
  if (!id) {return null;}
  const { rows } = await pgPool.query(
    `SELECT id, crop_name, quantity_tonnes,
            pickup_address, pickup_city, pickup_state,
            destination_address, destination_city, destination_state
     FROM transport_requests WHERE id = $1 LIMIT 1`,
    [id]
  );
  return rows[0] || null;
};

const isUUID = (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

const findById = async (id, {
  withBooking = false,
  withVehicle = false,
  withDriver = false,
  withFarmer = false,
  withRequest = false,
} = {}) => {
  if (!id || !isUUID(String(id))) {return null;}
  const { rows } = await pgPool.query(
    `SELECT ${COLS} FROM trips WHERE id = $1 LIMIT 1`, [id]
  );
  if (!rows[0]) {return null;}
  const row = rows[0];
  const [bookingRow, vehicleRow, driverRow, farmerRow, requestRow] = await Promise.all([
    withBooking ? getBookingRow(row.booking_id) : Promise.resolve(null),
    withVehicle ? getVehicleRow(row.vehicle_id) : Promise.resolve(null),
    withDriver  ? getDriverRow(row.driver_id)   : Promise.resolve(null),
    withFarmer  ? getFarmerRow(row.farmer_id)   : Promise.resolve(null),
    withRequest ? getRequestRow(row.request_id) : Promise.resolve(null),
  ]);
  return rowToTrip(row, bookingRow, vehicleRow, driverRow, farmerRow, null, requestRow);
};

/** Check whether a booking already has a trip (unique constraint). */
const existsByBookingId = async (bookingId) => {
  const { rows } = await pgPool.query(
    'SELECT 1 FROM trips WHERE booking_id = $1 LIMIT 1', [bookingId]
  );
  return rows.length > 0;
};

/** Paginated list with role-scoped filters. */
const list = async ({
  page = 1, limit = 10, sort = 'created_at', order = 'desc',
  farmerId, providerId, driverId, status,
} = {}) => {
  const offset     = (page - 1) * limit;
  const conditions = [];
  const params     = [];
  let pi = 1;

  if (farmerId)   { conditions.push(`farmer_id = $${pi++}`);   params.push(farmerId); }
  if (providerId) { conditions.push(`provider_id = $${pi++}`); params.push(providerId); }
  if (driverId)   {
    if (driverId === null) {
      conditions.push('driver_id IS NULL');
    } else {
      conditions.push(`driver_id = $${pi++}`);
      params.push(driverId);
    }
  }
  if (status)     { conditions.push(`status = $${pi++}`);      params.push(status); }

  const where   = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const sortCol = ['created_at','updated_at','status'].includes(sort) ? sort : 'created_at';
  const sortDir = order === 'asc' ? 'ASC' : 'DESC';

  const dataQ  = `SELECT ${COLS} FROM trips ${where} ORDER BY ${sortCol} ${sortDir}, id LIMIT $${pi} OFFSET $${pi+1}`;
  const countQ = `SELECT COUNT(*) FROM trips ${where}`;

  const [dataRes, countRes] = await Promise.all([
    pgPool.query(dataQ,  [...params, limit, offset]),
    pgPool.query(countQ, params),
  ]);

  const total      = parseInt(countRes.rows[0].count, 10);
  const totalPages = Math.ceil(total / limit);

  const data = await Promise.all(
    dataRes.rows.map(async (row) => {
      const [bookingRow, vehicleRow, driverRow, providerRow, requestRow] = await Promise.all([
        getBookingRow(row.booking_id),
        getVehicleRow(row.vehicle_id),
        getDriverRow(row.driver_id),
        getProviderRow(row.provider_id),
        (async () => {
          if (!row.request_id) {return null;}
          const { rows: rr } = await pgPool.query(
            `SELECT id, crop_name, quantity_tonnes,
                    pickup_address, pickup_city, pickup_state,
                    destination_address, destination_city, destination_state
             FROM transport_requests WHERE id = $1 LIMIT 1`,
            [row.request_id]
          );
          return rr[0] || null;
        })(),
      ]);
      const t = rowToTrip(row, bookingRow, vehicleRow, driverRow, null, providerRow);
      // Attach lightweight requestId for list view
      if (requestRow) {
        t.requestId = {
          _id:           requestRow.id,
          id:            requestRow.id,
          cropName:      requestRow.crop_name,
          quantityTonnes: parseFloat(requestRow.quantity_tonnes) || 0,
          pickupLocation: {
            address: requestRow.pickup_address,
            city: requestRow.pickup_city,
            state: requestRow.pickup_state,
          },
          destination: {
            address: requestRow.destination_address,
            city: requestRow.destination_city,
            state: requestRow.destination_state,
          },
        };
      }
      return t;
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
  bookingId, requestId, vehicleId, driverId,
  providerId, farmerId, status = 'ASSIGNED',
}) => {
  const { rows } = await pgPool.query(
    `INSERT INTO trips (booking_id, request_id, vehicle_id, driver_id, provider_id, farmer_id, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7)
     RETURNING ${COLS}`,
    [bookingId, requestId, vehicleId, driverId || null, providerId, farmerId, status]
  );
  return rowToTrip(rows[0], null, null, null, null);
};

// ─── Update ───────────────────────────────────────────────────────────────────

const updateById = async (id, fields) => {
  const colMap = {
    status:                    'status',
    acceptedAt:                'accepted_at',
    startedAt:                 'started_at',
    deliveredAt:               'delivered_at',
    cancelledAt:               'cancelled_at',
    cancellationReason:        'cancellation_reason',
    deliveryNotes:             'delivery_notes',
    proofDocumentUrl:          'proof_document_url',
    deliveryConfirmedBy:       'delivery_confirmed_by',
    deliveryConfirmedAt:       'delivery_confirmed_at',
    deliveryConfirmationNotes: 'delivery_confirmation_notes',
    deliveryProofUrl:          'delivery_proof_url',
    deliveryIsConfirmed:       'delivery_is_confirmed',
    workflowStage:             'workflow_stage',
  };

  const setClauses = [];
  const values     = [id];
  let pi = 2;

  for (const [k, v] of Object.entries(fields)) {
    const col = colMap[k] || k;
    setClauses.push(`${col} = $${pi++}`);
    values.push(v);
  }

  if (setClauses.length === 0) {return findById(id);}

  const { rows } = await pgPool.query(
    `UPDATE trips SET ${setClauses.join(', ')}, updated_at = NOW()
     WHERE id = $1 RETURNING ${COLS}`,
    values
  );
  return rowToTrip(rows[0], null, null, null, null);
};

module.exports = {
  findById,
  existsByBookingId,
  list,
  create,
  updateById,
  pgPool,
};
