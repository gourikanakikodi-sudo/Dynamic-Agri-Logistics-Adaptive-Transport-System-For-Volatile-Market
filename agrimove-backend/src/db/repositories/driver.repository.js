'use strict';

/**
 * DriverRepository — PostgreSQL data-access layer for drivers.
 *
 * Sole source of driver persistence for driver CRUD, matching and trips.
 *
 * GPS location lives in current_location_lng / current_location_lat /
 * current_location_updated_at and feeds bulkGetVehicleLocations(), the
 * matching engine's distance resolution, and live trip tracking.
 */

const { pgPool } = require('../../config/postgres');

// ─── Column list ─────────────────────────────────────────────────────────────

const COLS = `
  id, user_id, provider_id, employee_id,
  license_number, license_type, license_expiry,
  license_doc_url, license_doc_public_id,
  assigned_vehicle_id, current_shipment_id,
  availability,
  current_location_lng, current_location_lat, current_location_updated_at,
  verification_status, total_trips,
  rating_average, rating_count,
  is_active, is_deleted, deleted_at,
  created_at, updated_at
`;

// ─── Row mapper ───────────────────────────────────────────────────────────────

/**
 * @param {object} row           - drivers row
 * @param {object|null} userRow  - joined users row (fullName, email, phone, avatar)
 * @param {object|null} provRow  - joined logistics_providers row (companyName)
 * @param {object|null} vehRow   - joined vehicles row
 */
const rowToDriver = (row, userRow, provRow, vehRow) => {
  if (!row) {return null;}

  const driver = {
    _id:            row.id,
    id:             row.id,
    userId:         row.user_id,
    providerId:     row.provider_id,
    employeeId:     row.employee_id || '',
    licenseNumber:  row.license_number,
    licenseType:    row.license_type,
    licenseExpiry:  row.license_expiry,
    licenseDoc: {
      url:      row.license_doc_url       || '',
      publicId: row.license_doc_public_id || '',
    },
    assignedVehicleId: row.assigned_vehicle_id,
    currentShipmentId: row.current_shipment_id,
    availability:      row.availability,
    // GeoJSON-compatible currentLocation (only when coords present)
    ...(row.current_location_lng !== null && row.current_location_lng !== undefined
      ? {
          currentLocation: {
            type: 'Point',
            coordinates: [row.current_location_lng, row.current_location_lat],
            updatedAt: row.current_location_updated_at,
          },
        }
      : {}),
    verificationStatus: row.verification_status,
    totalTrips:         row.total_trips   || 0,
    rating: {
      average: parseFloat(row.rating_average) || 0,
      count:   row.rating_count || 0,
    },
    isActive:  row.is_active,
    isDeleted: row.is_deleted,
    deletedAt: row.deleted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };

  if (userRow) {
    driver.userId = {
      _id:      userRow.id,
      id:       userRow.id,
      fullName: userRow.full_name,
      email:    userRow.email,
      phone:    userRow.phone,
      avatar:   userRow.avatar_url ? { url: userRow.avatar_url } : undefined,
    };
  }

  if (provRow) {
    driver.providerId = {
      _id:         provRow.id,
      id:          provRow.id,
      companyName: provRow.company_name,
    };
  }

  if (vehRow) {
    driver.assignedVehicleId = {
      _id:                vehRow.id,
      id:                 vehRow.id,
      registrationNumber: vehRow.registration_number,
      vehicleType:        vehRow.vehicle_type,
      make:               vehRow.make,
      model:              vehRow.model_name,
      year:               vehRow.year,
      capacity: {
        weightTons:    vehRow.capacity_weight_tons,
        volumeCubicFt: vehRow.capacity_volume_cubic_ft,
      },
    };
  }

  return driver;
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const getUserRow = async (userId) => {
  const { rows } = await pgPool.query(
    'SELECT id, full_name, email, phone, avatar_url FROM users WHERE id = $1 LIMIT 1',
    [userId]
  );
  return rows[0] || null;
};

const getProviderRow = async (providerId) => {
  const { rows } = await pgPool.query(
    'SELECT id, company_name FROM logistics_providers WHERE id = $1 LIMIT 1',
    [providerId]
  );
  return rows[0] || null;
};

const getVehicleRow = async (vehicleId) => {
  if (!vehicleId) {return null;}
  const { rows } = await pgPool.query(
    'SELECT id, registration_number, vehicle_type, make, model_name, year, capacity_weight_tons, capacity_volume_cubic_ft FROM vehicles WHERE id = $1 LIMIT 1',
    [vehicleId]
  );
  return rows[0] || null;
};

// ─── Read ─────────────────────────────────────────────────────────────────────

const findById = async (id, { withUser = false, withProvider = false, withVehicle = false } = {}) => {
  if (!id) {return null;}
  const { rows } = await pgPool.query(
    `SELECT ${COLS} FROM drivers WHERE id = $1 AND is_deleted = FALSE LIMIT 1`,
    [id]
  );
  if (!rows[0]) {return null;}
  const row = rows[0];

  const [userRow, provRow, vehRow] = await Promise.all([
    withUser     ? getUserRow(row.user_id)          : Promise.resolve(null),
    withProvider ? getProviderRow(row.provider_id)  : Promise.resolve(null),
    withVehicle  ? getVehicleRow(row.assigned_vehicle_id) : Promise.resolve(null),
  ]);
  return rowToDriver(row, userRow, provRow, vehRow);
};

const findByUserId = async (userId, opts = {}) => {
  const { rows } = await pgPool.query(
    `SELECT ${COLS} FROM drivers WHERE user_id = $1 AND is_deleted = FALSE LIMIT 1`,
    [userId]
  );
  if (!rows[0]) {return null;}
  const row = rows[0];

  const [userRow, provRow, vehRow] = await Promise.all([
    opts.withUser     ? getUserRow(row.user_id)         : Promise.resolve(null),
    opts.withProvider ? getProviderRow(row.provider_id) : Promise.resolve(null),
    opts.withVehicle  ? getVehicleRow(row.assigned_vehicle_id) : Promise.resolve(null),
  ]);
  return rowToDriver(row, userRow, provRow, vehRow);
};

const findUserById = async (userId) => {
  const { rows } = await pgPool.query(
    'SELECT id, role, status, is_deleted FROM users WHERE id = $1 LIMIT 1',
    [userId]
  );
  return rows[0] || null;
};

const existsByUserId = async (userId) => {
  const { rows } = await pgPool.query(
    'SELECT 1 FROM drivers WHERE user_id = $1 AND is_deleted = FALSE LIMIT 1',
    [userId]
  );
  return rows.length > 0;
};

/**
 * Paginated list with filters.
 */
const list = async ({
  page = 1, limit = 10, sort = 'created_at', order = 'desc',
  providerId, availability, verificationStatus, search,
} = {}) => {
  const offset = (page - 1) * limit;
  const conditions = ['d.is_deleted = FALSE'];
  const params = [];
  let pi = 1;

  if (providerId)          { conditions.push(`d.provider_id = $${pi++}`);          params.push(providerId); }
  if (availability)        { conditions.push(`d.availability = $${pi++}`);         params.push(availability); }
  if (verificationStatus)  { conditions.push(`d.verification_status = $${pi++}`);  params.push(verificationStatus); }
  if (search) {
    conditions.push(`(d.license_number ILIKE $${pi} OR d.employee_id ILIKE $${pi})`);
    params.push(`%${search}%`);
    pi++;
  }

  const where   = conditions.join(' AND ');
  const sortCol = ['created_at','updated_at','availability','license_number'].includes(sort) ? `d.${sort}` : 'd.created_at';
  const sortDir = order === 'asc' ? 'ASC' : 'DESC';

  const dataQ = `
    SELECT ${COLS.split(',').map(c => `d.${c.trim()}`).join(', ')}
    FROM drivers d
    WHERE ${where}
    ORDER BY ${sortCol} ${sortDir}
    LIMIT $${pi} OFFSET $${pi+1}
  `;
  const countQ = `SELECT COUNT(*) FROM drivers d WHERE ${where}`;

  const [dataRes, countRes] = await Promise.all([
    pgPool.query(dataQ,  [...params, limit, offset]),
    pgPool.query(countQ, params),
  ]);

  const total      = parseInt(countRes.rows[0].count, 10);
  const totalPages = Math.ceil(total / limit);

  const drivers = await Promise.all(
    dataRes.rows.map(async (row) => {
      const [userRow, provRow] = await Promise.all([
        getUserRow(row.user_id),
        getProviderRow(row.provider_id),
      ]);
      return rowToDriver(row, userRow, provRow, null);
    })
  );

  return {
    data: drivers,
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

/** All available drivers for a specific provider. */
const findAvailableByProvider = async (providerId) => {
  const { rows } = await pgPool.query(
    `SELECT ${COLS} FROM drivers WHERE provider_id = $1 AND availability = 'AVAILABLE' AND is_active = TRUE AND is_deleted = FALSE`,
    [providerId]
  );
  return Promise.all(
    rows.map(async (row) => {
      const [userRow, vehRow] = await Promise.all([
        getUserRow(row.user_id),
        getVehicleRow(row.assigned_vehicle_id),
      ]);
      return rowToDriver(row, userRow, null, vehRow);
    })
  );
};

// ─── Create ───────────────────────────────────────────────────────────────────

const create = async ({
  userId, providerId, employeeId,
  licenseNumber, licenseType, licenseExpiry,
}) => {
  const { rows } = await pgPool.query(
    `INSERT INTO drivers (
       user_id, provider_id, employee_id,
       license_number, license_type, license_expiry
     ) VALUES ($1,$2,$3,$4,$5,$6)
     RETURNING ${COLS}`,
    [
      userId, providerId, employeeId || null,
      licenseNumber, licenseType, licenseExpiry,
    ]
  );
  const row = rows[0];
  const [userRow, provRow] = await Promise.all([
    getUserRow(row.user_id),
    getProviderRow(row.provider_id),
  ]);
  return rowToDriver(row, userRow, provRow, null);
};

// ─── Update ───────────────────────────────────────────────────────────────────

const updateById = async (id, fields) => {
  const colMap = {
    employeeId:          'employee_id',
    licenseNumber:       'license_number',
    licenseType:         'license_type',
    licenseExpiry:       'license_expiry',
    licenseDocUrl:       'license_doc_url',
    licenseDocPublicId:  'license_doc_public_id',
    assignedVehicleId:   'assigned_vehicle_id',
    currentShipmentId:   'current_shipment_id',
    availability:        'availability',
    verificationStatus:  'verification_status',
    totalTrips:          'total_trips',
    isActive:            'is_active',
    isDeleted:           'is_deleted',
    deletedAt:           'deleted_at',
    // location
    currentLocationLng:      'current_location_lng',
    currentLocationLat:      'current_location_lat',
    currentLocationUpdatedAt: 'current_location_updated_at',
  };

  const setClauses = [];
  const values     = [id];
  let pi = 2;

  for (const [k, v] of Object.entries(fields)) {
    const col = colMap[k] || k;
    setClauses.push(`${col} = $${pi++}`);
    values.push(v);
  }

  if (setClauses.length === 0) {return findById(id, { withUser: true, withProvider: true });}

  await pgPool.query(
    `UPDATE drivers SET ${setClauses.join(', ')}, updated_at = NOW() WHERE id = $1 AND is_deleted = FALSE`,
    values
  );

  return findById(id, { withUser: true, withProvider: true, withVehicle: true });
};

/** Atomic increment of total_trips. */
const incrementTotalTrips = async (id) => {
  await pgPool.query(
    'UPDATE drivers SET total_trips = total_trips + 1, updated_at = NOW() WHERE id = $1',
    [id]
  );
};

/**
 * Fetch the best available GPS location for each of a set of vehicles.
 *
 * Priority per vehicle:
 *   1. The vehicle's assigned driver's last-known GPS (assigned_vehicle_id = vehicleId)
 *   2. Any AVAILABLE driver belonging to the same provider who has a GPS fix
 *
 * Returns a Map<vehicleId, { lat, lng }> containing only entries where a
 * real GPS fix was found.  Vehicles with no GPS are simply absent from the map
 * (callers fall through to the provider-address fallback).
 *
 * Uses a single SQL query to avoid N+1 round-trips.
 *
 * @param {string[]} vehicleIds
 * @param {string[]} providerIds  - same-index as vehicleIds
 * @returns {Promise<Map<string, {lat: number, lng: number}>>}
 */
const bulkGetVehicleLocations = async (vehicleIds, providerIds) => {
  if (!vehicleIds.length) { return new Map(); }

  // Query 1: assigned-driver GPS (highest priority)
  const { rows: assignedRows } = await pgPool.query(
    `SELECT
       v.id              AS vehicle_id,
       d.current_location_lat AS lat,
       d.current_location_lng AS lng
     FROM drivers d
     JOIN vehicles v ON v.assigned_driver_id = d.id
     WHERE v.id = ANY($1::uuid[])
       AND d.current_location_lat IS NOT NULL
       AND d.current_location_lng IS NOT NULL
       AND d.is_deleted = FALSE`,
    [vehicleIds]
  );

  const locationMap = new Map(
    assignedRows.map(r => [r.vehicle_id, { lat: parseFloat(r.lat), lng: parseFloat(r.lng) }])
  );

  // Query 2: for vehicles still missing, grab the nearest-updated AVAILABLE
  //          driver for the same provider as a proxy location
  const missingVehicleIds = vehicleIds.filter(id => !locationMap.has(id));
  if (missingVehicleIds.length > 0) {
    // Build a vehicleId → providerId lookup from the input arrays
    const vehicleToProvider = new Map(
      vehicleIds.map((vid, i) => [vid, providerIds[i]])
    );

    const missingProviderIds = [...new Set(
      missingVehicleIds.map(vid => vehicleToProvider.get(vid)).filter(Boolean)
    )];

    if (missingProviderIds.length > 0) {
      // For each provider, pick the most-recently-updated AVAILABLE driver with a GPS fix
      const { rows: providerRows } = await pgPool.query(
        `SELECT DISTINCT ON (provider_id)
           provider_id,
           current_location_lat AS lat,
           current_location_lng AS lng
         FROM drivers
         WHERE provider_id = ANY($1::uuid[])
           AND availability = 'AVAILABLE'
           AND current_location_lat IS NOT NULL
           AND current_location_lng IS NOT NULL
           AND is_active  = TRUE
           AND is_deleted = FALSE
         ORDER BY provider_id, current_location_updated_at DESC NULLS LAST`,
        [missingProviderIds]
      );

      const providerLocation = new Map(
        providerRows.map(r => [r.provider_id, { lat: parseFloat(r.lat), lng: parseFloat(r.lng) }])
      );

      for (const vid of missingVehicleIds) {
        const pid = vehicleToProvider.get(vid);
        if (pid && providerLocation.has(pid)) {
          locationMap.set(vid, providerLocation.get(pid));
        }
      }
    }
  }

  return locationMap;
};

module.exports = {
  findById,
  findByUserId,
  findUserById,
  existsByUserId,
  list,
  findAvailableByProvider,
  create,
  updateById,
  incrementTotalTrips,
  bulkGetVehicleLocations,
};
