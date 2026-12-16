'use strict';

/**
 * PricingConfigRepository — PostgreSQL access for the pricing_config table.
 *
 * The adaptive-pricing rule set is stored as a single JSONB row under the key
 * 'dynamic_pricing_rules'.  Reading always returns a row: if none exists yet,
 * the repository seeds the defaults provided by the caller (dynamicPricingService)
 * and returns them, so consumers never see a missing-config error.
 *
 * Fuel price index lives inside the same JSON document (rules.fuel.index).
 */

const { pgPool } = require('../../config/postgres');

const RULES_KEY = 'dynamic_pricing_rules';

/** Returns the stored rules JSON, or the provided defaults (persisted) when absent. */
const getRules = async (defaults) => {
  const { rows } = await pgPool.query(
    'SELECT value, updated_by, updated_at FROM pricing_config WHERE key = $1 LIMIT 1',
    [RULES_KEY]
  );
  if (rows[0]) {
    return {
      rules: rows[0].value,
      updatedBy: rows[0].updated_by || null,
      updatedAt: rows[0].updated_at,
    };
  }
  // Seed defaults so admin GETs and the pricing engine see a canonical row.
  await pgPool.query(
    `INSERT INTO pricing_config (key, value)
     VALUES ($1, $2::jsonb)
     ON CONFLICT (key) DO NOTHING`,
    [RULES_KEY, JSON.stringify(defaults)]
  );
  const seeded = await pgPool.query(
    'SELECT updated_at FROM pricing_config WHERE key = $1 LIMIT 1',
    [RULES_KEY]
  );
  return {
    rules: defaults,
    updatedBy: null,
    updatedAt: seeded.rows[0]?.updated_at || null,
  };
};

/** Persists the full rules JSON. Returns the stored row metadata. */
const saveRules = async (rules, updatedBy = null) => {
  const { rows } = await pgPool.query(
    `INSERT INTO pricing_config (key, value, updated_by)
     VALUES ($1, $2::jsonb, $3)
     ON CONFLICT (key) DO UPDATE
       SET value      = EXCLUDED.value,
           updated_by = EXCLUDED.updated_by,
           updated_at = NOW()
     RETURNING updated_at, updated_by`,
    [RULES_KEY, JSON.stringify(rules), updatedBy]
  );
  return { updatedAt: rows[0].updated_at, updatedBy: rows[0].updated_by };
};

module.exports = { RULES_KEY, getRules, saveRules };
