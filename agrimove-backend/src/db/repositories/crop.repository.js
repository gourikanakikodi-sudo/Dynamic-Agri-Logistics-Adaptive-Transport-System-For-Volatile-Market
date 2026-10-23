'use strict';

/**
 * CropRepository — PostgreSQL data-access layer for crops.
 *
 * Maps DB rows (snake_case) to the application shape (camelCase)
 * that matches the former Mongoose Crop document.
 */

const { pgPool } = require('../../config/postgres');

// ─── Column list ─────────────────────────────────────────────────────────────

const COLS = `
  id, name, category, perishability_level, shelf_life_hours,
  requires_refrigeration, preferred_vehicle_types, description,
  is_active, created_at, updated_at
`;

// ─── Row mapper ───────────────────────────────────────────────────────────────

const rowToCrop = (row) => {
  if (!row) {return null;}
  return {
    _id:                   row.id,
    id:                    row.id,
    name:                  row.name,
    category:              row.category,
    perishabilityLevel:    row.perishability_level,
    shelfLifeHours:        row.shelf_life_hours,
    requiresRefrigeration: row.requires_refrigeration,
    preferredVehicleTypes: row.preferred_vehicle_types || [],
    description:           row.description,
    isActive:              row.is_active,
    createdAt:             row.created_at,
    updatedAt:             row.updated_at,
  };
};

// ─── Read ─────────────────────────────────────────────────────────────────────

const findById = async (id) => {
  if (!id) {return null;}
  const { rows } = await pgPool.query(
    `SELECT ${COLS} FROM crops WHERE id = $1 LIMIT 1`,
    [id]
  );
  return rowToCrop(rows[0]);
};

const findByName = async (name) => {
  const { rows } = await pgPool.query(
    `SELECT ${COLS} FROM crops WHERE LOWER(name) = LOWER($1) LIMIT 1`,
    [name]
  );
  return rowToCrop(rows[0]);
};

/**
 * Paginated list with optional filters.
 */
const list = async ({
  page = 1, limit = 10, sort = 'name', order = 'asc',
  category, perishabilityLevel, isActive, search,
} = {}) => {
  const offset = (page - 1) * limit;
  const conditions = [];
  const params = [];
  let pi = 1;

  if (category)           { conditions.push(`category = $${pi++}`);            params.push(category); }
  if (perishabilityLevel) { conditions.push(`perishability_level = $${pi++}`); params.push(perishabilityLevel); }
  if (isActive !== undefined && isActive !== null) {
    conditions.push(`is_active = $${pi++}`);
    params.push(isActive);
  }
  if (search) {
    conditions.push(`name ILIKE $${pi++}`);
    params.push(`%${search}%`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  // Whitelist sort columns
  const sortCol = ['name','category','perishability_level','created_at','updated_at'].includes(sort)
    ? sort : 'name';
  const sortDir = order === 'desc' ? 'DESC' : 'ASC';

  const dataQ  = `SELECT ${COLS} FROM crops ${where} ORDER BY ${sortCol} ${sortDir} LIMIT $${pi} OFFSET $${pi+1}`;
  const countQ = `SELECT COUNT(*) FROM crops ${where}`;

  const [dataRes, countRes] = await Promise.all([
    pgPool.query(dataQ,  [...params, limit, offset]),
    pgPool.query(countQ, params),
  ]);

  const total      = parseInt(countRes.rows[0].count, 10);
  const totalPages = Math.ceil(total / limit);

  return {
    data: dataRes.rows.map(rowToCrop),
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
  name, category, perishabilityLevel, shelfLifeHours,
  requiresRefrigeration = false, preferredVehicleTypes = [],
  description, isActive = true,
}) => {
  const { rows } = await pgPool.query(
    `INSERT INTO crops (
       name, category, perishability_level, shelf_life_hours,
       requires_refrigeration, preferred_vehicle_types, description, is_active
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     RETURNING ${COLS}`,
    [
      name, category, perishabilityLevel, shelfLifeHours || null,
      requiresRefrigeration, preferredVehicleTypes,
      description || null, isActive,
    ]
  );
  return rowToCrop(rows[0]);
};

// ─── Update ───────────────────────────────────────────────────────────────────

const update = async (id, updates) => {
  // Map camelCase updates → snake_case columns
  const colMap = {
    name:                  'name',
    category:              'category',
    perishabilityLevel:    'perishability_level',
    shelfLifeHours:        'shelf_life_hours',
    requiresRefrigeration: 'requires_refrigeration',
    preferredVehicleTypes: 'preferred_vehicle_types',
    description:           'description',
    isActive:              'is_active',
  };

  const setClauses = [];
  const values = [id];
  let pi = 2;

  for (const [key, col] of Object.entries(colMap)) {
    if (updates[key] !== undefined) {
      setClauses.push(`${col} = $${pi++}`);
      values.push(updates[key]);
    }
  }

  if (setClauses.length === 0) {return findById(id);}

  const { rows } = await pgPool.query(
    `UPDATE crops SET ${setClauses.join(', ')}, updated_at = NOW()
     WHERE id = $1
     RETURNING ${COLS}`,
    values
  );
  return rowToCrop(rows[0]);
};

module.exports = { findById, findByName, list, create, update };
