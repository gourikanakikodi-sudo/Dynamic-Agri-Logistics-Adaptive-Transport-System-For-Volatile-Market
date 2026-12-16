'use strict';

/**
 * VehicleRepository — PostgreSQL data-access layer for vehicles,
 * vehicle_photos, and vehicle_documents.
 *
 * Sole source of vehicle persistence: matching, booking, disruption
 * reassignment and the vehicle CRUD flows all read/write through here.
 * Also owns transactional vehicle reservation helpers used by booking
 * creation (reserveForBooking / releaseFromBooking).
 */

const { pgPool } = require('../../config/postgres');

// ─── Column list ──────────────────────────────────────────────────────────────

const COLS = `
  id, provider_id, vehicle_type, make, model_name, year,
  registration_number,
  capacity_weight_tons, capacity_volume_cubic_ft,
  status, assigned_driver_id,
  is_deleted, deleted_at,
  created_at, updated_at
`;

// ─── Row mapper ───────────────────────────────────────────────────────────────

/**
 * Maps a DB row to the camelCase shape matching the former Mongoose document.
 * Embedded photos/documents are attached from child-table rows.
 */
const rowToVehicle = (row, provRow, driverRow, photoRows, docRows) => {
  if (!row) {return null;}

  const vehicle = {
    _id:                row.id,
    id:                 row.id,
    providerId:         row.provider_id,
    vehicleType:        row.vehicle_type,
    make:               row.make,
    model:              row.model_name,   // API field is 'model', DB column is model_name
    year:               row.year,
    registrationNumber: row.registration_number,
    capacity: {
      weightTons:    parseFloat(row.capacity_weight_tons)    || 0,
      volumeCubicFt: (row.capacity_volume_cubic_ft !== null && row.capacity_volume_cubic_ft !== undefined)
        ? parseFloat(row.capacity_volume_cubic_ft) : undefined,
    },
    status:            row.status,
    assignedDriverId:  row.assigned_driver_id || null,
    isDeleted:         row.is_deleted,
    deletedAt:         row.deleted_at,
    createdAt:         row.created_at,
    updatedAt:         row.updated_at,
    photos: (photoRows || []).map(p => ({
      _id:      p.id,
      id:       p.id,
      url:      p.url,
      publicId: p.public_id,
    })),
    documents: (docRows || []).map(d => ({
      _id:        d.id,
      id:         d.id,
      docType:    d.doc_type,
      url:        d.url,
      publicId:   d.public_id,
      expiryDate: d.expiry_date,
      uploadedAt: d.uploaded_at,
    })),
  };

  if (provRow) {
    vehicle.providerId = {
      _id:          provRow.id,
      id:           provRow.id,
      companyName:  provRow.company_name,
      contactPhone: provRow.contact_phone,
      // Fields consumed by the matching engine (Phase 4 — real inputs)
      addressCity:        provRow.address_city || '',
      verificationStatus: provRow.verification_status,
      isActive:           provRow.is_active,
      rating: {
        average: parseFloat(provRow.rating_average) || 0,
        count:   provRow.rating_count || 0,
      },
      totalTrips: provRow.total_trips || 0,
    };
  }

  if (driverRow) {
    vehicle.assignedDriverId = {
      _id:           driverRow.id,
      id:            driverRow.id,
      userId:        driverRow.user_id,
      licenseNumber: driverRow.license_number,
    };
  }

  return vehicle;
};

// ─── Child-table helpers ──────────────────────────────────────────────────────

const getPhotos = async (vehicleId) => {
  const { rows } = await pgPool.query(
    'SELECT id, url, public_id FROM vehicle_photos WHERE vehicle_id = $1 ORDER BY id',
    [vehicleId]
  );
  return rows;
};

const getDocs = async (vehicleId) => {
  const { rows } = await pgPool.query(
    'SELECT id, doc_type, url, public_id, expiry_date, uploaded_at FROM vehicle_documents WHERE vehicle_id = $1 ORDER BY uploaded_at',
    [vehicleId]
  );
  return rows;
};

const getProviderRow = async (providerId) => {
  if (!providerId) {return null;}
  const { rows } = await pgPool.query(
    `SELECT id, company_name, contact_phone,
            address_city, verification_status, is_active,
            rating_average, rating_count, total_trips
     FROM logistics_providers WHERE id = $1 LIMIT 1`,
    [providerId]
  );
  return rows[0] || null;
};

const getDriverRow = async (driverId) => {
  if (!driverId) {return null;}
  const { rows } = await pgPool.query(
    'SELECT id, user_id, license_number FROM drivers WHERE id = $1 LIMIT 1',
    [driverId]
  );
  return rows[0] || null;
};

// ─── Read ─────────────────────────────────────────────────────────────────────

const findById = async (id, { withProvider = false, withDriver = false, withMedia = true } = {}) => {
  if (!id) {return null;}
  const { rows } = await pgPool.query(
    `SELECT ${COLS} FROM vehicles WHERE id = $1 AND is_deleted = FALSE LIMIT 1`,
    [id]
  );
  if (!rows[0]) {return null;}
  const row = rows[0];

  const [provRow, driverRow, photoRows, docRows] = await Promise.all([
    withProvider ? getProviderRow(row.provider_id)           : Promise.resolve(null),
    withDriver   ? getDriverRow(row.assigned_driver_id)      : Promise.resolve(null),
    withMedia    ? getPhotos(row.id)                         : Promise.resolve([]),
    withMedia    ? getDocs(row.id)                           : Promise.resolve([]),
  ]);
  return rowToVehicle(row, provRow, driverRow, photoRows, docRows);
};

const existsByRegistration = async (regNumber, excludeId = null) => {
  if (excludeId) {
    const { rows } = await pgPool.query(
      'SELECT 1 FROM vehicles WHERE registration_number = $1 AND id <> $2 AND is_deleted = FALSE LIMIT 1',
      [regNumber.toUpperCase(), excludeId]
    );
    return rows.length > 0;
  }
  const { rows } = await pgPool.query(
    'SELECT 1 FROM vehicles WHERE registration_number = $1 AND is_deleted = FALSE LIMIT 1',
    [regNumber.toUpperCase()]
  );
  return rows.length > 0;
};

/**
 * Paginated list with optional filters.
 */
const list = async ({
  page = 1, limit = 10, sort = 'created_at', order = 'desc',
  providerId, vehicleType, status, search,
} = {}) => {
  const offset = (page - 1) * limit;
  const conditions = ['is_deleted = FALSE'];
  const params = [];
  let pi = 1;

  if (providerId)   { conditions.push(`provider_id = $${pi++}`);           params.push(providerId); }
  if (vehicleType)  { conditions.push(`vehicle_type = $${pi++}`);          params.push(vehicleType); }
  if (status)       { conditions.push(`status = $${pi++}`);                params.push(status); }
  if (search) {
    conditions.push(`registration_number ILIKE $${pi++}`);
    params.push(`%${search}%`);
  }

  const where   = conditions.join(' AND ');
  const sortCol = ['created_at','updated_at','registration_number','status','vehicle_type'].includes(sort) ? sort : 'created_at';
  const sortDir = order === 'asc' ? 'ASC' : 'DESC';

  const dataQ  = `SELECT ${COLS} FROM vehicles WHERE ${where} ORDER BY ${sortCol} ${sortDir} LIMIT $${pi} OFFSET $${pi+1}`;
  const countQ = `SELECT COUNT(*) FROM vehicles WHERE ${where}`;

  const [dataRes, countRes] = await Promise.all([
    pgPool.query(dataQ,  [...params, limit, offset]),
    pgPool.query(countQ, params),
  ]);

  const total      = parseInt(countRes.rows[0].count, 10);
  const totalPages = Math.ceil(total / limit);

  const vehicles = await Promise.all(
    dataRes.rows.map(async (row) => {
      const [provRow, photoRows, docRows] = await Promise.all([
        getProviderRow(row.provider_id),
        getPhotos(row.id),
        getDocs(row.id),
      ]);
      return rowToVehicle(row, provRow, null, photoRows, docRows);
    })
  );

  return {
    data: vehicles,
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

/** All AVAILABLE vehicles for a provider (for matching / assignment). */
const findAvailableByProvider = async (providerId) => {
  const { rows } = await pgPool.query(
    `SELECT ${COLS} FROM vehicles WHERE provider_id = $1 AND status = 'AVAILABLE' AND is_deleted = FALSE`,
    [providerId]
  );
  return Promise.all(
    rows.map(async (row) => {
      const [driverRow, photoRows, docRows] = await Promise.all([
        getDriverRow(row.assigned_driver_id),
        getPhotos(row.id),
        getDocs(row.id),
      ]);
      return rowToVehicle(row, null, driverRow, photoRows, docRows);
    })
  );
};

// ─── Create ───────────────────────────────────────────────────────────────────

const create = async ({
  providerId, vehicleType, make, model, year, registrationNumber,
  capacityWeightTons, capacityVolumeCubicFt,
}) => {
  const { rows } = await pgPool.query(
    `INSERT INTO vehicles (
       provider_id, vehicle_type, make, model_name, year,
       registration_number, capacity_weight_tons, capacity_volume_cubic_ft
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     RETURNING ${COLS}`,
    [
      providerId, vehicleType, make, model, year,
      registrationNumber.toUpperCase(),
      capacityWeightTons,
      capacityVolumeCubicFt ?? null,
    ]
  );
  const row = rows[0];
  const provRow = await getProviderRow(row.provider_id);
  return rowToVehicle(row, provRow, null, [], []);
};

// ─── Update ───────────────────────────────────────────────────────────────────

const updateById = async (id, fields) => {
  const colMap = {
    make:                 'make',
    model:                'model_name',
    year:                 'year',
    capacityWeightTons:   'capacity_weight_tons',
    capacityVolumeCubicFt:'capacity_volume_cubic_ft',
    status:               'status',
    assignedDriverId:     'assigned_driver_id',
    isDeleted:            'is_deleted',
    deletedAt:            'deleted_at',
  };

  const setClauses = [];
  const values     = [id];
  let pi = 2;

  for (const [k, v] of Object.entries(fields)) {
    const col = colMap[k] || k;
    setClauses.push(`${col} = $${pi++}`);
    values.push(v);
  }

  if (setClauses.length === 0) {return findById(id, { withProvider: true, withDriver: true });}

  await pgPool.query(
    `UPDATE vehicles SET ${setClauses.join(', ')}, updated_at = NOW() WHERE id = $1 AND is_deleted = FALSE`,
    values
  );
  return findById(id, { withProvider: true, withDriver: true, withMedia: true });
};

// ─── Photos ───────────────────────────────────────────────────────────────────

const addPhoto = async (vehicleId, { url, publicId }) => {
  await pgPool.query(
    'INSERT INTO vehicle_photos (vehicle_id, url, public_id) VALUES ($1,$2,$3)',
    [vehicleId, url, publicId]
  );
  return findById(vehicleId, { withProvider: true, withDriver: true, withMedia: true });
};

// ─── Documents ────────────────────────────────────────────────────────────────

const countDocuments = async (vehicleId) => {
  const { rows } = await pgPool.query(
    'SELECT COUNT(*) FROM vehicle_documents WHERE vehicle_id = $1',
    [vehicleId]
  );
  return parseInt(rows[0].count, 10);
};

const addDocument = async (vehicleId, { docType, url, publicId, expiryDate }) => {
  await pgPool.query(
    'INSERT INTO vehicle_documents (vehicle_id, doc_type, url, public_id, expiry_date) VALUES ($1,$2,$3,$4,$5)',
    [vehicleId, docType, url, publicId, expiryDate || null]
  );
  return findById(vehicleId, { withProvider: true, withDriver: true, withMedia: true });
};

/**
 * Delete a document by its own ID.
 * Returns { deletedDoc, vehicle } where deletedDoc has public_id for Cloudinary cleanup.
 */
const deleteDocument = async (vehicleId, documentId) => {
  const { rows: docRows } = await pgPool.query(
    'SELECT id, public_id, doc_type FROM vehicle_documents WHERE id = $1 AND vehicle_id = $2 LIMIT 1',
    [documentId, vehicleId]
  );
  if (!docRows[0]) {return null;}

  await pgPool.query('DELETE FROM vehicle_documents WHERE id = $1', [documentId]);
  const vehicle = await findById(vehicleId, { withProvider: true, withDriver: true, withMedia: true });
  return { deletedDoc: docRows[0], vehicle };
};

// ─── Transaction-aware helpers ────────────────────────────────────────────────

/**
 * Atomically reserve a vehicle for a booking inside a pg transaction.
 *
 * Uses SELECT ... FOR UPDATE to lock the vehicle row, then conditionally
 * flips its status from AVAILABLE → ASSIGNED.
 *
 * Returns the locked row if the vehicle was available and successfully
 * reserved, or null if it was already taken by another concurrent request.
 *
 * MUST be called with an active pg client (from pool.connect()) that has
 * already issued BEGIN. The caller is responsible for COMMIT / ROLLBACK.
 *
 * @param {string}     vehicleId
 * @param {pg.Client}  client    - Active transactional pg client
 * @returns {object|null}        - Reserved vehicle row, or null if unavailable
 */
const reserveForBooking = async (vehicleId, client) => {
  const db = client || pgPool;

  // Lock the row to prevent concurrent reservations
  const { rows: locked } = await db.query(
    `SELECT id, status
       FROM vehicles
      WHERE id = $1
        AND is_deleted = FALSE
      FOR UPDATE`,
    [vehicleId]
  );

  if (!locked[0]) { return null; } // vehicle not found

  if (locked[0].status !== 'AVAILABLE') { return null; } // already taken

  // Status confirmed AVAILABLE under lock — flip it
  const { rows: updated } = await db.query(
    `UPDATE vehicles
        SET status     = 'ASSIGNED',
            updated_at = NOW()
      WHERE id = $1
   RETURNING id, status`,
    [vehicleId]
  );

  return updated[0] || null;
};

/**
 * Release a vehicle back to AVAILABLE inside (or outside) a transaction.
 *
 * @param {string}          vehicleId
 * @param {pg.Client|null}  client  - Optional transactional client
 */
const releaseFromBooking = async (vehicleId, client) => {
  const db = client || pgPool;
  await db.query(
    `UPDATE vehicles
        SET status     = 'AVAILABLE',
            updated_at = NOW()
      WHERE id = $1`,
    [vehicleId]
  );
};

module.exports = {
  findById,
  existsByRegistration,
  list,
  findAvailableByProvider,
  create,
  updateById,
  addPhoto,
  countDocuments,
  addDocument,
  deleteDocument,
  reserveForBooking,
  releaseFromBooking,
};
