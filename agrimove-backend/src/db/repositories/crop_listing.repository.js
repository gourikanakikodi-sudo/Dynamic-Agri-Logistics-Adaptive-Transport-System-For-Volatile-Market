'use strict';

const { pgPool } = require('../../config/postgres');
const ApiError = require('../../utils/ApiError');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');

const COLS = `
  id, farmer_id, crop_id, crop_type, quantity_kg, unit,
  asking_price_per_kg, location, pickup_lat, pickup_lng,
  description, status, harvest_date, created_at, updated_at
`;

const rowToListing = (row) => row ? ({
  id: row.id,
  _id: row.id,
  farmerId: row.farmer_id,
  cropId: row.crop_id,
  cropType: row.crop_type,
  quantityKg: Number(row.total_quantity_kg ?? row.quantity_kg),
  availableQuantityKg: Number(row.available_quantity_kg ?? row.quantity_kg),
  reservedQuantityKg: Number(row.reserved_quantity_kg ?? 0),
  unit: row.unit,
  askingPricePerKg: Number(row.asking_price_per_kg),
  location: row.location,
  pickupLat: row.pickup_lat === null ? null : Number(row.pickup_lat),
  pickupLng: row.pickup_lng === null ? null : Number(row.pickup_lng),
  description: row.description,
  status: row.status,
  harvestDate: row.harvest_date,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
}) : null;

const list = async ({ farmerId, status, search } = {}) => {
  const conditions = [];
  const values = [];
  let index = 1;

  if (farmerId) {
    conditions.push(`farmer_id = $${index++}`);
    values.push(farmerId);
  }
  if (status) {
    conditions.push(`status = $${index++}`);
    values.push(status);
  }
  if (search) {
    conditions.push(`crop_type ILIKE $${index++}`);
    values.push(`%${search}%`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const { rows } = await pgPool.query(
    `SELECT l.id, l.farmer_id, l.crop_id, l.crop_type, l.quantity_kg, l.unit,
       l.asking_price_per_kg, l.location, l.pickup_lat, l.pickup_lng,
       l.description, l.status, l.harvest_date, l.created_at, l.updated_at,
       CASE WHEN l.status = 'AVAILABLE' THEN l.quantity_kg ELSE 0 END AS available_quantity_kg,
       COALESCE(r.reserved_kg, 0) AS reserved_quantity_kg,
       CASE WHEN l.status = 'AVAILABLE' THEN l.quantity_kg ELSE 0 END + COALESCE(r.total_kg, 0) AS total_quantity_kg
     FROM farmer_crop_listings l
     LEFT JOIN LATERAL (
       SELECT
       SUM(tr.quantity_tonnes * 1000) FILTER (WHERE tr.status IN ('OPEN','MATCHED','BOOKED','IN_TRANSIT')) AS reserved_kg,
       SUM(tr.quantity_tonnes * 1000) FILTER (WHERE tr.status NOT IN ('DRAFT','CANCELLED','EXPIRED')) AS total_kg
       FROM transport_requests tr
       WHERE tr.listing_id = l.id
     ) r ON TRUE
     ${where ? where.replace(/\b(farmer_id|status|crop_type)\b/g, 'l.$1') : ''}
     ORDER BY l.created_at DESC`,
    values
  );
  return rows.map(rowToListing);
};

const create = async (farmerId, listing) => {
  const { rows: cropRows } = await pgPool.query(
    'SELECT id, name FROM crops WHERE id = $1 AND is_active = TRUE LIMIT 1',
    [listing.cropId]
  );
  const crop = cropRows[0];
  if (!crop) {
    throw new ApiError(
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      'Selected crop is not in the active crop catalogue.'
    );
  }
  const { rows } = await pgPool.query(
    `INSERT INTO farmer_crop_listings (
      farmer_id, crop_id, crop_type, quantity_kg, unit, asking_price_per_kg,
       location, pickup_lat, pickup_lng, description, harvest_date
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     RETURNING ${COLS}`,
    [
      farmerId, crop.id, crop.name, listing.quantityKg, listing.unit || 'kg',
      listing.askingPricePerKg, listing.location, listing.pickupLat ?? null,
      listing.pickupLng ?? null, listing.description || null, listing.harvestDate,
    ]
  );
  return rowToListing(rows[0]);
};

const update = async (id, farmerId, updates) => {
  const columns = {
    cropType: 'crop_type',
    quantityKg: 'quantity_kg',
    unit: 'unit',
    askingPricePerKg: 'asking_price_per_kg',
    location: 'location',
    pickupLat: 'pickup_lat',
    pickupLng: 'pickup_lng',
    description: 'description',
    status: 'status',
    harvestDate: 'harvest_date',
  };
  const values = [id, farmerId];
  const clauses = [];

  for (const [field, column] of Object.entries(columns)) {
    if (updates[field] !== undefined) {
      clauses.push(`${column} = $${values.length + 1}`);
      values.push(updates[field]);
    }
  }
  if (updates.cropType !== undefined) {
    if (!updates.cropId) {
      throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY, 'Select a crop from the active catalogue.');
    }
    const { rows } = await pgPool.query(
      'SELECT id, name FROM crops WHERE id = $1 AND is_active = TRUE LIMIT 1',
      [updates.cropId]
    );
    if (!rows[0]) throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY, 'Selected crop is not active.');
    clauses.push(`crop_id = $${values.length + 1}`);
    values.push(rows[0].id);
    const typeIndex = values.length + 1;
    clauses.push(`crop_type = $${typeIndex}`);
    values.push(rows[0].name);
  }
  if (clauses.length === 0) {
    const { rows } = await pgPool.query(
      `SELECT ${COLS} FROM farmer_crop_listings WHERE id = $1 AND farmer_id = $2`,
      [id, farmerId]
    );
    return rowToListing(rows[0]);
  }

  const { rows } = await pgPool.query(
    `UPDATE farmer_crop_listings SET ${clauses.join(', ')}
     WHERE id = $1 AND farmer_id = $2 AND status NOT IN ('BOOKED','SOLD')
       AND NOT EXISTS (SELECT 1 FROM transport_requests tr WHERE tr.listing_id = farmer_crop_listings.id
         AND tr.status IN ('OPEN','MATCHED','BOOKED','IN_TRANSIT'))
     RETURNING ${COLS}`,
    values
  );
  return rowToListing(rows[0]);
};

const hasActiveRequest = async (id, farmerId) => {
  const { rowCount } = await pgPool.query(
    `SELECT 1 FROM farmer_crop_listings l
     JOIN transport_requests tr ON tr.listing_id = l.id
     WHERE l.id = $1 AND l.farmer_id = $2
       AND tr.status IN ('OPEN','MATCHED','BOOKED','IN_TRANSIT') LIMIT 1`,
    [id, farmerId]
  );
  return rowCount > 0;
};

const remove = async (id, farmerId) => {
  const result = await pgPool.query(
    `UPDATE farmer_crop_listings SET status='INACTIVE' WHERE id=$1 AND farmer_id=$2 AND status='AVAILABLE'
      AND NOT EXISTS (SELECT 1 FROM transport_requests tr WHERE tr.listing_id = farmer_crop_listings.id
        AND tr.status IN ('OPEN','MATCHED','BOOKED','IN_TRANSIT'))`,
    [id, farmerId]
  );
  return result.rowCount > 0;
};

module.exports = { list, create, update, remove, hasActiveRequest };
