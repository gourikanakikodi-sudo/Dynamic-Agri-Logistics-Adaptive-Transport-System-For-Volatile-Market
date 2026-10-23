'use strict';

const { pgPool } = require('../../config/postgres');
const ApiError = require('../../utils/ApiError');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');

const SELECT_WITH_JOINS = `
  SELECT
    i.id, i.trip_id, i.booking_id, i.request_id, i.farmer_id, i.provider_id,
    i.invoice_number, i.line_items, i.subtotal, i.tax_rate, i.tax_amount,
    i.total_amount, i.currency, i.status, i.issued_at, i.due_date, i.paid_at,
    i.dispute_reason, i.notes, i.pod_url, i.pod_uploaded_at, i.created_at, i.updated_at,
    u.full_name AS farmer_full_name,
    u.email AS farmer_email,
    lp.company_name AS provider_company_name,
    lp.contact_email AS provider_contact_email
  FROM invoices i
  LEFT JOIN users u ON u.id = i.farmer_id
  LEFT JOIN logistics_providers lp ON lp.id = i.provider_id
`;

const makeIdObject = (id, extra = {}) => {
  if (!id) {return null;}
  return {
    _id: id,
    id,
    ...extra,
    toString() { return String(id); },
    valueOf() { return String(id); },
  };
};

const rowToInvoice = (row) => {
  if (!row) {return null;}
  return {
    _id: row.id,
    id: row.id,
    tripId: row.trip_id,
    bookingId: row.booking_id,
    requestId: row.request_id,
    farmerId: makeIdObject(row.farmer_id, {
      fullName: row.farmer_full_name,
      email: row.farmer_email,
    }),
    providerId: makeIdObject(row.provider_id, {
      companyName: row.provider_company_name,
      contactEmail: row.provider_contact_email,
    }),
    invoiceNumber: row.invoice_number,
    lineItems: row.line_items || [],
    subtotal: parseFloat(row.subtotal),
    taxRate: parseFloat(row.tax_rate),
    taxAmount: parseFloat(row.tax_amount),
    totalAmount: parseFloat(row.total_amount),
    currency: row.currency,
    status: row.status,
    issuedAt: row.issued_at,
    dueDate: row.due_date,
    paidAt: row.paid_at,
    disputeReason: row.dispute_reason,
    notes: row.notes || '',
    podUrl: row.pod_url,
    podUploadedAt: row.pod_uploaded_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
};

const paginateRows = async ({ where = [], params = [], page = 1, limit = 10, sort = 'created_at', order = 'desc' }) => {
  const allowedSort = {
    createdAt: 'i.created_at',
    updatedAt: 'i.updated_at',
    dueDate: 'i.due_date',
    totalAmount: 'i.total_amount',
    status: 'i.status',
    created_at: 'i.created_at',
    updated_at: 'i.updated_at',
  };
  const sortCol = allowedSort[sort] || 'i.created_at';
  const sortDir = order === 'asc' ? 'ASC' : 'DESC';
  const offset = (page - 1) * limit;
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const pi = params.length + 1;

  const [dataRes, countRes] = await Promise.all([
    pgPool.query(
      `${SELECT_WITH_JOINS} ${whereSql} ORDER BY ${sortCol} ${sortDir} LIMIT $${pi} OFFSET $${pi + 1}`,
      [...params, limit, offset]
    ),
    pgPool.query(`SELECT COUNT(*) FROM invoices i ${whereSql}`, params),
  ]);

  const total = parseInt(countRes.rows[0].count, 10);
  const totalPages = Math.ceil(total / limit);
  return {
    data: dataRes.rows.map(rowToInvoice),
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

const findById = async (id) => {
  const { rows } = await pgPool.query(`${SELECT_WITH_JOINS} WHERE i.id = $1 LIMIT 1`, [id]);
  return rowToInvoice(rows[0]);
};

const findByTripId = async (tripId) => {
  const { rows } = await pgPool.query(`${SELECT_WITH_JOINS} WHERE i.trip_id = $1 LIMIT 1`, [tripId]);
  return rowToInvoice(rows[0]);
};

const findByBookingId = async (bookingId) => {
  const { rows } = await pgPool.query(`${SELECT_WITH_JOINS} WHERE i.booking_id = $1 LIMIT 1`, [bookingId]);
  return rowToInvoice(rows[0]);
};

const create = async (data) => {
  const { rows } = await pgPool.query(
    `INSERT INTO invoices (
      trip_id, booking_id, request_id, farmer_id, provider_id,
      invoice_number, line_items, subtotal, tax_rate, tax_amount,
      total_amount, currency, due_date, notes, status
    ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12,$13,$14,$15)
    RETURNING id`,
    [
      data.tripId,
      data.bookingId || null,
      data.requestId || null,
      data.farmerId,
      data.providerId,
      data.invoiceNumber,
      JSON.stringify(data.lineItems || []),
      data.subtotal,
      data.taxRate ?? 0,
      data.taxAmount ?? 0,
      data.totalAmount,
      data.currency || 'INR',
      data.dueDate || null,
      data.notes || '',
      data.status || 'DRAFT',
    ]
  );
  return findById(rows[0].id);
};

const list = async (filters = {}, opts = {}) => {
  const where = [];
  const params = [];
  let pi = 1;
  const colMap = {
    status: 'i.status',
    tripId: 'i.trip_id',
    bookingId: 'i.booking_id',
    requestId: 'i.request_id',
    farmerId: 'i.farmer_id',
    providerId: 'i.provider_id',
  };
  for (const [field, column] of Object.entries(colMap)) {
    if (filters[field]) {
      where.push(`${column} = $${pi++}`);
      params.push(filters[field]);
    }
  }
  return paginateRows({ where, params, ...opts });
};

const update = async (id, fields) => {
  const colMap = {
    lineItems: 'line_items',
    subtotal: 'subtotal',
    taxRate: 'tax_rate',
    taxAmount: 'tax_amount',
    totalAmount: 'total_amount',
    dueDate: 'due_date',
    notes: 'notes',
    status: 'status',
    issuedAt: 'issued_at',
    paidAt: 'paid_at',
    disputeReason: 'dispute_reason',
    podUrl: 'pod_url',
    podUploadedAt: 'pod_uploaded_at',
  };
  const values = [id];
  const sets = [];
  let pi = 2;
  for (const [key, col] of Object.entries(colMap)) {
    if (fields[key] !== undefined) {
      if (key === 'lineItems') {
        sets.push(`${col} = $${pi++}::jsonb`);
        values.push(JSON.stringify(fields[key]));
      } else {
        sets.push(`${col} = $${pi++}`);
        values.push(fields[key]);
      }
    }
  }
  if (!sets.length) {return findById(id);}
  await pgPool.query(
    `UPDATE invoices SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $1`,
    values
  );
  return findById(id);
};

const updateStatusTx = async (id, status, { disputeReason, paidAt } = {}) => {
  const client = await pgPool.connect();
  try {
    await client.query('BEGIN');
    const { rows: invRows } = await client.query(
      `SELECT id, provider_id, total_amount, status FROM invoices WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (!invRows.length) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Invoice not found.');
    }
    const inv = invRows[0];

    const sets = ['status = $2', 'updated_at = NOW()'];
    const params = [id, status];
    let pi = 3;

    if (status === 'ISSUED') {
      sets.push(`issued_at = $${pi++}`);
      params.push(new Date());
    } else if (status === 'PAID') {
      sets.push(`paid_at = $${pi++}`);
      params.push(paidAt ? new Date(paidAt) : new Date());
      // Update logistics_providers total_revenue
      await client.query(
        `UPDATE logistics_providers
         SET total_revenue = total_revenue + $1, updated_at = NOW()
         WHERE id = $2`,
        [inv.total_amount, inv.provider_id]
      );
    } else if (status === 'DISPUTED' && disputeReason) {
      sets.push(`dispute_reason = $${pi++}`);
      params.push(disputeReason);
    }

    await client.query(
      `UPDATE invoices SET ${sets.join(', ')} WHERE id = $1`,
      params
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  return findById(id);
};

module.exports = {
  findById,
  findByTripId,
  findByBookingId,
  create,
  list,
  update,
  updateStatusTx,
};
