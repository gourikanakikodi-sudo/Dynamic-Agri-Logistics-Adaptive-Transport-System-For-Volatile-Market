'use strict';

const { pgPool } = require('../../config/postgres');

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
  quantityKg: Number(row.quantity_kg),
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

const catalogCropIdByName = async (name) => {
  const { rows } = await pgPool.query(
    'SELECT id FROM crops WHERE LOWER(name) = LOWER($1) AND is_active = TRUE LIMIT 1',
    [name]
  );
  return rows[0]?.id || null;
};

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
    `SELECT ${COLS} FROM farmer_crop_listings ${where} ORDER BY created_at DESC`,
    values
  );
  return rows.map(rowToListing);
};

const create = async (farmerId, listing) => {
  const cropId = await catalogCropIdByName(listing.cropType);
  const { rows } = await pgPool.query(
    `INSERT INTO farmer_crop_listings (
       farmer_id, crop_id, crop_type, quantity_kg, unit, asking_price_per_kg,
       location, pickup_lat, pickup_lng, description, harvest_date
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     RETURNING ${COLS}`,
    [
      farmerId, cropId, listing.cropType, listing.quantityKg, listing.unit || 'kg',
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
    clauses.push(`crop_id = $${values.length + 1}`);
    values.push(await catalogCropIdByName(updates.cropType));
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
     WHERE id = $1 AND farmer_id = $2
     RETURNING ${COLS}`,
    values
  );
  return rowToListing(rows[0]);
};

const remove = async (id, farmerId) => {
  const result = await pgPool.query(
    'DELETE FROM farmer_crop_listings WHERE id = $1 AND farmer_id = $2',
    [id, farmerId]
  );
  return result.rowCount > 0;
};

module.exports = { list, create, update, remove };
