-- Store dynamic pricing inputs as structured JSON without hard-coded estimates.
CREATE TABLE IF NOT EXISTS pricing_config (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  key        VARCHAR(100) NOT NULL UNIQUE,
  value      JSONB       NOT NULL DEFAULT '{}',
  updated_by UUID        REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS pricing_config_updated_at
  ON pricing_config (updated_at DESC);
