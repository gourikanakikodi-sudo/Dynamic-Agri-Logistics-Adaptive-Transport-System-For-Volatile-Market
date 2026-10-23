'use strict';

/**
 * ProviderRepository — PostgreSQL data-access layer for logistics_providers
 * and provider_documents.
 *
 * The Mongoose LogisticsProvider model stays intact for non-migrated modules
 * (vehicle, trip, tracking, booking, quotation, invoice, analytics, matching).
 * This repository is used only by logisticsProvider.service.js.
 */

const { pgPool } = require('../../config/postgres');

// ─── Column lists ─────────────────────────────────────────────────────────────

const SAFE_COLS = `
  lp.id, lp.user_id,
  lp.provider_type, lp.company_name, lp.owner_name,
  lp.registration_number, lp.gst_number, lp.pan_number,
  lp.logo_url, lp.logo_public_id,
  lp.contact_email, lp.contact_phone,
  lp.address_street, lp.address_city, lp.address_state, lp.address_pin_code,
  lp.service_zones,
  lp.verification_status, lp.verified_at, lp.verified_by, lp.rejection_reason,
  lp.rating_average, lp.rating_count, lp.total_trips, lp.total_revenue,
  lp.is_active, lp.is_deleted, lp.deleted_at,
  lp.created_at, lp.updated_at
`;

/** Columns without the alias prefix (for single-table queries). */
const COLS = SAFE_COLS.replace(/lp\./g, '');

// ─── Row mapper ───────────────────────────────────────────────────────────────

const rowToProvider = (row, userRow, docRows) => {
  if (!row) {return null;}

  const provider = {
    _id:                row.id,
    id:                 row.id,
    userId:             row.user_id,
    providerType:       row.provider_type,
    companyName:        row.company_name,
    ownerName:          row.owner_name,
    registrationNumber: row.registration_number || '',
    gstNumber:          row.gst_number          || '',
    panNumber:          row.pan_number           || '',
    logo: {
      url:      row.logo_url       || '',
      publicId: row.logo_public_id || '',
    },
    contactEmail:       row.contact_email,
    contactPhone:       row.contact_phone,
    address: {
      street:  row.address_street   || '',
      city:    row.address_city     || '',
      state:   row.address_state    || '',
      pinCode: row.address_pin_code || '',
    },
    serviceZones:        row.service_zones        || [],
    verificationStatus:  row.verification_status,
    verifiedAt:          row.verified_at,
    verifiedBy:          row.verified_by,
    rejectionReason:     row.rejection_reason     || '',
    rating: {
      average: parseFloat(row.rating_average) || 0,
      count:   row.rating_count || 0,
    },
    totalTrips:   row.total_trips   || 0,
    totalRevenue: parseFloat(row.total_revenue) || 0,
    isActive:  row.is_active,
    isDeleted: row.is_deleted,
    deletedAt: row.deleted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    // Documents — populated from provider_documents table
    documents: (docRows || []).map(d => ({
      _id:        d.id,
      id:         d.id,
      docType:    d.doc_type,
      url:        d.url,
      publicId:   d.public_id,
      uploadedAt: d.uploaded_at,
    })),
  };

  // Attach populated userId if user row was fetched
  if (userRow) {
    provider.userId = {
      _id:      userRow.id,
      id:       userRow.id,
      fullName: userRow.full_name,
      email:    userRow.email,
      phone:    userRow.phone,
    };
  }

  return provider;
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Fetch documents for a provider. */
const getDocuments = async (providerId) => {
  const { rows } = await pgPool.query(
    'SELECT id, doc_type, url, public_id, uploaded_at FROM provider_documents WHERE provider_id = $1 ORDER BY uploaded_at ASC',
    [providerId]
  );
  return rows;
};

/** Fetch the linked user row (fullName, email, phone). */
const getUserRow = async (userId) => {
  const { rows } = await pgPool.query(
    'SELECT id, full_name, email, phone FROM users WHERE id = $1 LIMIT 1',
    [userId]
  );
  return rows[0] || null;
};

// ─── Read ─────────────────────────────────────────────────────────────────────

const findById = async (id, { withUser = false, withDocs = true } = {}) => {
  if (!id) {return null;}
  const { rows } = await pgPool.query(
    `SELECT ${COLS} FROM logistics_providers WHERE id = $1 AND is_deleted = FALSE LIMIT 1`,
    [id]
  );
  if (!rows[0]) {return null;}

  const [userRow, docRows] = await Promise.all([
    withUser  ? getUserRow(rows[0].user_id) : Promise.resolve(null),
    withDocs  ? getDocuments(rows[0].id)    : Promise.resolve([]),
  ]);
  return rowToProvider(rows[0], userRow, docRows);
};

const findByUserId = async (userId, { withUser = false, withDocs = true } = {}) => {
  const { rows } = await pgPool.query(
    `SELECT ${COLS} FROM logistics_providers WHERE user_id = $1 AND is_deleted = FALSE LIMIT 1`,
    [userId]
  );
  if (!rows[0]) {return null;}

  const [userRow, docRows] = await Promise.all([
    withUser ? getUserRow(rows[0].user_id) : Promise.resolve(null),
    withDocs ? getDocuments(rows[0].id)    : Promise.resolve([]),
  ]);
  return rowToProvider(rows[0], userRow, docRows);
};

const existsByUserId = async (userId) => {
  const { rows } = await pgPool.query(
    'SELECT 1 FROM logistics_providers WHERE user_id = $1 AND is_deleted = FALSE LIMIT 1',
    [userId]
  );
  return rows.length > 0;
};

/**
 * Paginated list with filters.
 * @param {object} opts
 */
const list = async ({
  page = 1, limit = 10, sort = 'created_at', order = 'desc',
  verificationStatus, serviceZone, search, isActive,
} = {}) => {
  const offset = (page - 1) * limit;
  const conditions = ['is_deleted = FALSE'];
  const params = [];
  let pi = 1;

  if (verificationStatus) { conditions.push(`verification_status = $${pi++}`);  params.push(verificationStatus); }
  if (isActive !== undefined) { conditions.push(`is_active = $${pi++}`);         params.push(isActive); }
  if (serviceZone) {
    conditions.push(`service_zones @> ARRAY[$${pi++}]::text[]`);
    params.push(serviceZone);
  }
  if (search) {
    conditions.push(`(company_name ILIKE $${pi} OR owner_name ILIKE $${pi})`);
    params.push(`%${search}%`);
    pi++;
  }

  const where   = conditions.join(' AND ');
  const sortCol = ['created_at','updated_at','company_name','rating_average'].includes(sort) ? sort : 'created_at';
  const sortDir = order === 'asc' ? 'ASC' : 'DESC';

  const dataQ  = `SELECT ${COLS.replace(/lp\./g,'')} FROM logistics_providers WHERE ${where} ORDER BY ${sortCol} ${sortDir} LIMIT $${pi} OFFSET $${pi+1}`;
  const countQ = `SELECT COUNT(*) FROM logistics_providers WHERE ${where}`;

  const [dataRes, countRes] = await Promise.all([
    pgPool.query(dataQ,  [...params, limit, offset]),
    pgPool.query(countQ, params),
  ]);

  const total      = parseInt(countRes.rows[0].count, 10);
  const totalPages = Math.ceil(total / limit);

  // Fetch users for each provider in parallel
  const providers = await Promise.all(
    dataRes.rows.map(async (row) => {
      const userRow = await getUserRow(row.user_id);
      const docRows = await getDocuments(row.id);
      return rowToProvider(row, userRow, docRows);
    })
  );

  return {
    data: providers,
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
  userId, providerType, companyName, ownerName,
  registrationNumber, gstNumber, panNumber,
  contactEmail, contactPhone,
  address = {},
  serviceZones = [],
  verificationStatus = 'PENDING',
  isActive = false,
}) => {
  const { rows } = await pgPool.query(
    `INSERT INTO logistics_providers (
       user_id, provider_type, company_name, owner_name,
       registration_number, gst_number, pan_number,
       contact_email, contact_phone,
       address_street, address_city, address_state, address_pin_code,
       service_zones, verification_status, is_active
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
     RETURNING ${COLS.replace(/lp\./g,'')}`,
    [
      userId, providerType, companyName, ownerName,
      registrationNumber || null, gstNumber || null, panNumber || null,
      contactEmail, contactPhone,
      address.street || '', address.city || '', address.state || '', address.pinCode || null,
      serviceZones, verificationStatus, isActive,
    ]
  );
  const docRows = await getDocuments(rows[0].id);
  return rowToProvider(rows[0], null, docRows);
};

// ─── Update ───────────────────────────────────────────────────────────────────

const updateById = async (id, fields) => {
  const keys = Object.keys(fields);
  if (keys.length === 0) {return findById(id, { withUser: true });}

  // Map camelCase → snake_case
  const colMap = {
    companyName:         'company_name',
    ownerName:           'owner_name',
    registrationNumber:  'registration_number',
    gstNumber:           'gst_number',
    panNumber:           'pan_number',
    contactEmail:        'contact_email',
    contactPhone:        'contact_phone',
    verificationStatus:  'verification_status',
    verifiedAt:          'verified_at',
    verifiedBy:          'verified_by',
    rejectionReason:     'rejection_reason',
    isActive:            'is_active',
    isDeleted:           'is_deleted',
    deletedAt:           'deleted_at',
    // address sub-fields passed flattened
    address_street:      'address_street',
    address_city:        'address_city',
    address_state:       'address_state',
    address_pin_code:    'address_pin_code',
    service_zones:       'service_zones',
    serviceZones:        'service_zones',
    logoUrl:             'logo_url',
    logoPublicId:        'logo_public_id',
    totalRevenue:        'total_revenue',
    ratingAverage:       'rating_average',
    ratingCount:         'rating_count',
    totalTrips:          'total_trips',
  };

  const setClauses = [];
  const values     = [id];
  let pi = 2;

  for (const [k, v] of Object.entries(fields)) {
    const col = colMap[k] || k;
    setClauses.push(`${col} = $${pi++}`);
    values.push(v);
  }

  // Handle address object if passed directly
  if (fields.address && typeof fields.address === 'object') {
    const a = fields.address;
    if (a.street  !== undefined) { setClauses.push(`address_street = $${pi++}`);   values.push(a.street); }
    if (a.city    !== undefined) { setClauses.push(`address_city = $${pi++}`);     values.push(a.city); }
    if (a.state   !== undefined) { setClauses.push(`address_state = $${pi++}`);    values.push(a.state); }
    if (a.pinCode !== undefined) { setClauses.push(`address_pin_code = $${pi++}`); values.push(a.pinCode); }
    // Remove the raw address key we already processed
    const aIdx = setClauses.findIndex(c => c.startsWith('address ='));
    if (aIdx !== -1) {setClauses.splice(aIdx, 1);}
  }

  await pgPool.query(
    `UPDATE logistics_providers SET ${setClauses.join(', ')}, updated_at = NOW() WHERE id = $1 AND is_deleted = FALSE`,
    values
  );

  return findById(id, { withUser: true, withDocs: true });
};

// ─── Documents ────────────────────────────────────────────────────────────────

const addDocument = async (providerId, { docType, url, publicId }) => {
  await pgPool.query(
    'INSERT INTO provider_documents (provider_id, doc_type, url, public_id) VALUES ($1,$2,$3,$4)',
    [providerId, docType, url, publicId]
  );
  return findById(providerId, { withUser: true, withDocs: true });
};

const deleteDocument = async (providerId, documentId) => {
  const { rows } = await pgPool.query(
    'SELECT id, public_id, doc_type FROM provider_documents WHERE id = $1 AND provider_id = $2 LIMIT 1',
    [documentId, providerId]
  );
  if (!rows[0]) {return null;} // not found

  await pgPool.query('DELETE FROM provider_documents WHERE id = $1', [documentId]);
  return { deletedDoc: rows[0], provider: await findById(providerId, { withUser: true, withDocs: true }) };
};

const countDocuments = async (providerId) => {
  const { rows } = await pgPool.query(
    'SELECT COUNT(*) FROM provider_documents WHERE provider_id = $1',
    [providerId]
  );
  return parseInt(rows[0].count, 10);
};

module.exports = {
  findById,
  findByUserId,
  existsByUserId,
  list,
  create,
  updateById,
  addDocument,
  deleteDocument,
  countDocuments,
};
