'use strict';

/**
 * Crop Test Helper
 *
 * transport_requests.crop_id is NOT NULL and references crops(id), and the
 * transport-request create schema requires a valid cropId UUID. Test suites
 * truncate transport_requests (jest.setup.js), so tests must create their own
 * crop row instead of relying on migration 022 seed data.
 *
 * ensureCrop() is idempotent: ON CONFLICT (name) DO UPDATE ... RETURNING id
 * always yields a usable crop id, whether the row was inserted or already
 * existed (crops is intentionally NOT truncated between suites).
 */

const { pgPool } = require('../../src/config/postgres');

/**
 * @param {object} [opts]
 * @param {string}  [opts.name='Wheat']
 * @param {string}  [opts.category='GRAIN']        — crop_category enum value
 * @param {string}  [opts.perishability='LOW']     — perishability_level enum value
 * @param {number}  [opts.shelfLifeHours=8760]
 * @param {boolean} [opts.requiresRefrigeration=false]
 * @returns {Promise<string>} crop UUID
 */
const ensureCrop = async ({
  name = 'Wheat',
  category = 'GRAIN',
  perishability = 'LOW',
  shelfLifeHours = 8760,
  requiresRefrigeration = false,
} = {}) => {
  const { rows } = await pgPool.query(
    `INSERT INTO crops (
       name, category, perishability_level,
       shelf_life_hours, requires_refrigeration, is_active
     ) VALUES ($1, $2, $3, $4, $5, TRUE)
     ON CONFLICT (name) DO UPDATE
       SET category               = EXCLUDED.category,
           perishability_level     = EXCLUDED.perishability_level,
           shelf_life_hours        = EXCLUDED.shelf_life_hours,
           requires_refrigeration  = EXCLUDED.requires_refrigeration,
           updated_at              = NOW()
     RETURNING id`,
    [name, category, perishability, shelfLifeHours, requiresRefrigeration]
  );
  return rows[0].id;
};

module.exports = { ensureCrop };
