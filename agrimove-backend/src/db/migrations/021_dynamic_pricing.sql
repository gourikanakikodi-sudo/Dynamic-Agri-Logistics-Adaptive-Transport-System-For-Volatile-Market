-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 021: Adaptive dynamic pricing for volatile markets (Phase 5)
--
-- 1. pricing_config — single-row-per-key JSONB configuration store.
--    Key 'dynamic_pricing_rules' holds the multiplier rule set (weights,
--    elasticities, clamps, fuel index, seasonal factors, perishability
--    surcharges). Admins mutate it via PATCH /api/v1/admin/pricing/rules;
--    every mutation is audit-logged.
--
-- 2. quotations / bookings gain pricing auditability columns so the inputs
--    and the resulting multiplier are persisted with the price they shaped:
--      base_price         — pre-multiplier fare the dynamic price extended
--      dynamic_multiplier — total multiplier applied (after clamping)
--      pricing_breakdown  — full JSONB breakdown (inputs + per-factor values)
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS pricing_config (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  key         VARCHAR(60) NOT NULL UNIQUE,
  value       JSONB       NOT NULL DEFAULT '{}',
  updated_by  UUID        REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS pricing_config_key ON pricing_config (key);

CREATE OR REPLACE TRIGGER pricing_config_updated_at
  BEFORE UPDATE ON pricing_config
  FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();

-- ── Quotation pricing auditability ───────────────────────────────────────────

ALTER TABLE quotations ADD COLUMN IF NOT EXISTS base_price         NUMERIC(12,2);
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS dynamic_multiplier NUMERIC(6,3);
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS pricing_breakdown JSONB;

-- ── Booking pricing auditability ────────────────────────────────────────────

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS base_price         NUMERIC(12,2);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS dynamic_multiplier NUMERIC(6,3);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS pricing_breakdown  JSONB;
