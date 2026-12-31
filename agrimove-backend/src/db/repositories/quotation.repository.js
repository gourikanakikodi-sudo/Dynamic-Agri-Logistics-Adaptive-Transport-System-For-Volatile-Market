'use strict';

/**
 * Quotation Repository — PostgreSQL authoritative data access
 */

const { pgPool } = require('../../config/postgres');
const ApiError = require('../../utils/ApiError');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');
const { assertValidTransition } = require('../../utils/ownershipCheck');
const {
  QUOTATION_STATUS,
  QUOTATION_VALID_TRANSITIONS,
} = require('../../constants/quotationStatus.constants');
const { REQUEST_STATUS } = require('../../constants/requestStatus.constants');
const { ADMIN_ROLES } = require('../../constants/roles.constants');

const COLS = `
  id, transport_request_id, provider_id, proposed_price,
  estimated_pickup_date, estimated_delivery_date, notes, status,
  created_at, updated_at
`;

const JOINED_COLS = `
  q.id, q.transport_request_id, q.provider_id, q.proposed_price,
  q.estimated_pickup_date, q.estimated_delivery_date, q.notes, q.status,
  q.created_at, q.updated_at,
  tr.id AS tr_id, tr.requester_id AS tr_requester_id, tr.crop_name AS tr_crop_name,
  tr.crop_category AS tr_crop_category, tr.quantity_tonnes AS tr_quantity_tonnes,
  tr.status AS tr_status, tr.pickup_address AS tr_pickup_address,
  tr.pickup_city AS tr_pickup_city, tr.pickup_state AS tr_pickup_state,
  tr.pickup_lng AS tr_pickup_lng, tr.pickup_lat AS tr_pickup_lat,
  tr.destination_address AS tr_destination_address, tr.destination_city AS tr_destination_city,
  tr.destination_state AS tr_destination_state, tr.destination_lng AS tr_destination_lng,
  tr.destination_lat AS tr_destination_lat, tr.requested_pickup_time AS tr_requested_pickup_time,
  tr.delivery_deadline AS tr_delivery_deadline,
  lp.id AS lp_id, lp.user_id AS lp_user_id, lp.company_name AS lp_company_name,
  lp.contact_email AS lp_contact_email, lp.contact_phone AS lp_contact_phone,
  lp.verification_status AS lp_verification_status, lp.is_active AS lp_is_active
`;

const rowToQuotation = (row) => {
  if (!row) { return null; }

  const tr = row.tr_id ? {
    _id: row.tr_id,
    id: row.tr_id,
    requesterId: row.tr_requester_id,
    cropName: row.tr_crop_name,
    cropCategory: row.tr_crop_category,
    quantityTonnes: (row.tr_quantity_tonnes !== null && row.tr_quantity_tonnes !== undefined) ? parseFloat(row.tr_quantity_tonnes) : null,
    status: row.tr_status,
    pickupLocation: {
      address: row.tr_pickup_address,
      city: row.tr_pickup_city,
      state: row.tr_pickup_state,
      coordinates: (row.tr_pickup_lng !== null && row.tr_pickup_lng !== undefined && row.tr_pickup_lat !== null && row.tr_pickup_lat !== undefined)
        ? [row.tr_pickup_lng, row.tr_pickup_lat]
        : undefined,
    },
    destination: {
      address: row.tr_destination_address,
      city: row.tr_destination_city,
      state: row.tr_destination_state,
      coordinates: (row.tr_destination_lng !== null && row.tr_destination_lng !== undefined && row.tr_destination_lat !== null && row.tr_destination_lat !== undefined)
        ? [row.tr_destination_lng, row.tr_destination_lat]
        : undefined,
    },
    requestedPickupTime: row.tr_requested_pickup_time,
    deliveryDeadline: row.tr_delivery_deadline,
  } : row.transport_request_id;

  const lp = row.lp_id ? {
    _id: row.lp_id,
    id: row.lp_id,
    userId: row.lp_user_id,
    companyName: row.lp_company_name,
    contactEmail: row.lp_contact_email,
    contactPhone: row.lp_contact_phone,
    verificationStatus: row.lp_verification_status,
    isActive: row.lp_is_active,
  } : row.provider_id;

  return {
    _id: row.id,
    id: row.id,
    transportRequestId: tr,
    providerId: lp,
    proposedPrice: parseFloat(row.proposed_price),
    estimatedPickupDate: row.estimated_pickup_date,
    estimatedDeliveryDate: row.estimated_delivery_date,
    notes: row.notes || '',
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
};

const paginateRows = async ({ where = [], params = [], page = 1, limit = 10, sort = 'created_at', order = 'desc' }, client = pgPool) => {
  const allowedSort = {
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    proposedPrice: 'proposed_price',
    status: 'status',
    created_at: 'created_at',
    updated_at: 'updated_at',
  };
  const sortCol = allowedSort[sort] || 'created_at';
  const sortDir = order === 'asc' ? 'ASC' : 'DESC';
  const offset = (page - 1) * limit;
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const pi = params.length + 1;

  const [dataRes, countRes] = await Promise.all([
    client.query(
      `SELECT ${JOINED_COLS}
       FROM quotations q
       LEFT JOIN transport_requests tr ON q.transport_request_id = tr.id
       LEFT JOIN logistics_providers lp ON q.provider_id = lp.id
       ${whereSql}
       ORDER BY q.${sortCol} ${sortDir}
       LIMIT $${pi} OFFSET $${pi + 1}`,
      [...params, limit, offset]
    ),
    client.query(`SELECT COUNT(*) FROM quotations q ${whereSql}`, params),
  ]);

  const total = parseInt(countRes.rows[0].count, 10);
  const totalPages = Math.ceil(total / limit);
  return {
    data: dataRes.rows.map(rowToQuotation),
    pagination: {
      currentPage: page,
      totalPages,
      totalRecords: total,
      limit,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  };
};

const findById = async (id, opts = {}, client = pgPool) => {
  const { rows } = await client.query(
    `SELECT ${JOINED_COLS}
     FROM quotations q
     LEFT JOIN transport_requests tr ON q.transport_request_id = tr.id
     LEFT JOIN logistics_providers lp ON q.provider_id = lp.id
     WHERE q.id = $1 LIMIT 1`,
    [id]
  );
  return rowToQuotation(rows[0]);
};

const findPendingByRequestAndProvider = async (transportRequestId, providerId, client = pgPool) => {
  const { rows } = await client.query(
    `SELECT ${COLS} FROM quotations
     WHERE transport_request_id = $1 AND provider_id = $2 AND status = 'PENDING'
     LIMIT 1`,
    [transportRequestId, providerId]
  );
  return rowToQuotation(rows[0]);
};

const findAcceptedForRequest = async (transportRequestId, excludeId = null, client = pgPool) => {
  const params = [transportRequestId];
  let excludeClause = '';
  if (excludeId) {
    excludeClause = ' AND id <> $2';
    params.push(excludeId);
  }
  const { rows } = await client.query(
    `SELECT ${COLS} FROM quotations
     WHERE transport_request_id = $1 AND status = 'ACCEPTED'${excludeClause}
     LIMIT 1`,
    params
  );
  return rowToQuotation(rows[0]);
};

const create = async (data, client = pgPool) => {
  const { rows } = await client.query(
    `INSERT INTO quotations (
       transport_request_id, provider_id, proposed_price,
       estimated_pickup_date, estimated_delivery_date, notes, status, vehicle_id
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     RETURNING ${COLS}`,
    [
      data.transportRequestId,
      data.providerId,
      data.proposedPrice,
      data.estimatedPickupDate ? new Date(data.estimatedPickupDate) : null,
      data.estimatedDeliveryDate ? new Date(data.estimatedDeliveryDate) : null,
      data.notes || '',
      data.status || 'PENDING',
      data.vehicleId || null,
    ]
  );
  return findById(rows[0].id, {}, client);
};

const list = async (filters = {}, opts = {}, client = pgPool) => {
  const where = [];
  const params = [];
  let pi = 1;

  for (const [field, column] of Object.entries({
    status: 'q.status',
    transportRequestId: 'q.transport_request_id',
    providerId: 'q.provider_id',
  })) {
    if (filters[field]) {
      if (Array.isArray(filters[field])) {
        where.push(`${column} = ANY($${pi++}::uuid[])`);
      } else {
        where.push(`${column} = $${pi++}`);
      }
      params.push(filters[field]);
    }
  }

  return paginateRows({ where, params, ...opts }, client);
};

const update = async (id, fields, client = pgPool) => {
  const colMap = {
    proposedPrice: 'proposed_price',
    estimatedPickupDate: 'estimated_pickup_date',
    estimatedDeliveryDate: 'estimated_delivery_date',
    notes: 'notes',
    status: 'status',
  };
  const values = [id];
  const sets = [];
  let pi = 2;
  for (const [key, col] of Object.entries(colMap)) {
    if (fields[key] !== undefined) {
      sets.push(`${col} = $${pi++}`);
      values.push(['estimatedPickupDate', 'estimatedDeliveryDate'].includes(key) && fields[key] ? new Date(fields[key]) : fields[key]);
    }
  }
  if (!sets.length) { return findById(id, {}, client); }

  await client.query(
    `UPDATE quotations SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $1`,
    values
  );
  return findById(id, {}, client);
};

const rejectPendingForRequestExcept = async (transportRequestId, quotationId, client = pgPool) => {
  await client.query(
    `UPDATE quotations SET status = 'REJECTED', updated_at = NOW()
     WHERE transport_request_id = $1 AND status = 'PENDING' AND id <> $2`,
    [transportRequestId, quotationId]
  );
};

const remove = async (id, client = pgPool) => {
  await client.query('DELETE FROM quotations WHERE id = $1', [id]);
};

/**
 * Transactional acceptance of a quotation.
 * Uses row-level locks on quotation and transport_request to prevent concurrent conflicting acceptances.
 * Automatically associates or creates a confirmed booking, updates request status to BOOKED,
 * and marks all competing PENDING quotations as REJECTED.
 */
const acceptQuotationTx = async (quotationId, actorUserId, actorRole) => {
  const client = await pgPool.connect();
  try {
    await client.query('BEGIN');

    // 1. Lock quotation row FOR UPDATE
    const { rows: qRows } = await client.query(
      `SELECT * FROM quotations WHERE id = $1 FOR UPDATE`,
      [quotationId]
    );
    if (!qRows.length) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Quotation not found.');
    }
    const qRow = qRows[0];

    // 2. Lock transport request row FOR UPDATE
    const { rows: trRows } = await client.query(
      `SELECT * FROM transport_requests WHERE id = $1 FOR UPDATE`,
      [qRow.transport_request_id]
    );
    if (!trRows.length) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Transport request not found.');
    }
    const trRow = trRows[0];

    // 3. Authorization check: Only the farmer who owns the request (or admin) can accept
    if (!ADMIN_ROLES.includes(actorRole)) {
      if (String(trRow.requester_id) !== String(actorUserId)) {
        throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Only the transport request owner can accept or reject quotations.');
      }
    }

    // 4. Validate transition from current quotation status
    assertValidTransition(qRow.status, QUOTATION_STATUS.ACCEPTED, QUOTATION_VALID_TRANSITIONS, 'Quotation');

    // 5. Check if another quotation for this request was already accepted
    const { rows: acceptedRows } = await client.query(
      `SELECT id FROM quotations WHERE transport_request_id = $1 AND status = 'ACCEPTED' AND id <> $2 LIMIT 1`,
      [trRow.id, quotationId]
    );
    if (acceptedRows.length > 0) {
      throw new ApiError(HTTP_STATUS.CONFLICT, 'A quotation for this transport request has already been accepted.');
    }

    // 6. Check transport request status: must be OPEN or MATCHED
    const acceptableRequestStatuses = [REQUEST_STATUS.OPEN, REQUEST_STATUS.MATCHED];
    if (!acceptableRequestStatuses.includes(trRow.status)) {
      throw new ApiError(
        HTTP_STATUS.UNPROCESSABLE_ENTITY,
        `Quotation can only be accepted for OPEN or MATCHED requests. Current request status: ${trRow.status}.`
      );
    }

    // 7. Reject all other PENDING quotations for this request
    await client.query(
      `UPDATE quotations SET status = 'REJECTED', updated_at = NOW()
       WHERE transport_request_id = $1 AND status = 'PENDING' AND id <> $2`,
      [trRow.id, quotationId]
    );

    // 8. Update target quotation status to ACCEPTED
    await client.query(
      `UPDATE quotations SET status = 'ACCEPTED', updated_at = NOW() WHERE id = $1`,
      [quotationId]
    );

    // Reserve an eligible vehicle while the request and quotation are locked.
    const { rows: [vehicle] } = await client.query(
      `SELECT v.id FROM vehicles v JOIN crops c ON c.id=$3
       WHERE v.provider_id=$1 AND NOT v.is_deleted AND v.status='AVAILABLE'
         AND v.capacity_weight_tons >= $2
         AND (NOT c.requires_refrigeration OR v.vehicle_type='REFRIGERATED_TRUCK')
         AND ($4::uuid IS NULL OR v.id=$4)
       ORDER BY v.created_at, v.id LIMIT 1 FOR UPDATE OF v`,
      [qRow.provider_id, trRow.quantity_tonnes, trRow.crop_id, qRow.vehicle_id || null]
    );
    if (!vehicle) throw new ApiError(409, 'No eligible vehicle is available for this quotation.');
    const vehicleId = vehicle.id;
    await client.query("UPDATE vehicles SET status='ASSIGNED' WHERE id=$1", [vehicleId]);

    // 10. Create or associate booking
    const { rows: existingBookings } = await client.query(
      `SELECT id, status, vehicle_id FROM bookings WHERE request_id = $1 FOR UPDATE`,
      [trRow.id]
    );

    let bookingId;
    if (existingBookings.length > 0) {
      bookingId = existingBookings[0].id;
      const updateSets = [
        `provider_id = $2`,
        `agreed_cost = $3`,
        `estimated_cost = $3`,
        `status = 'CONFIRMED'`,
        `confirmed_at = NOW()`,
        `matching_mode = 'MANUAL'`,
        `updated_at = NOW()`,
      ];
      const updateParams = [bookingId, qRow.provider_id, qRow.proposed_price];
      if (vehicleId) {
        updateSets.push(`vehicle_id = $4`);
        updateParams.push(vehicleId);
      }
      await client.query(
        `UPDATE bookings SET ${updateSets.join(', ')} WHERE id = $1`,
        updateParams
      );
    } else {
      const { rows: newBookingRows } = await client.query(
        `INSERT INTO bookings (
           request_id, farmer_id, vehicle_id, provider_id,
           agreed_cost, estimated_cost, status, matching_mode, confirmed_at
         ) VALUES ($1, $2, $3, $4, $5, $5, 'CONFIRMED', 'MANUAL', NOW())
         RETURNING id`,
        [
          trRow.id,
          trRow.requester_id,
          vehicleId,
          qRow.provider_id,
          qRow.proposed_price,
        ]
      );
      bookingId = newBookingRows[0].id;
    }

    // 11. Update transport request status to BOOKED and link booking_id
    await client.query(
      `UPDATE transport_requests 
       SET status = 'BOOKED', booking_id = $1, updated_at = NOW()
       WHERE id = $2`,
      [bookingId, trRow.id]
    );

    await client.query('COMMIT');

    const updatedQuotation = await findById(quotationId, {}, client);
    return {
      quotation: updatedQuotation,
      bookingId,
      transportRequest: trRow,
      providerId: qRow.provider_id,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

module.exports = {
  findById,
  findPendingByRequestAndProvider,
  findAcceptedForRequest,
  create,
  list,
  update,
  rejectPendingForRequestExcept,
  remove,
  acceptQuotationTx,
  pgPool,
};
