-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 008: Quotations
-- Depends on: transport_requests, logistics_providers (migrations 003, 005)
--
-- Note: The "one PENDING per provider per request" uniqueness rule is
-- enforced in the service layer (not a DB constraint), because terminal
-- statuses must allow a provider to re-quote after withdrawal/rejection.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS quotations (
  id                      UUID              PRIMARY KEY DEFAULT gen_random_uuid(),

  transport_request_id    UUID              NOT NULL REFERENCES transport_requests(id) ON DELETE RESTRICT,
  provider_id             UUID              NOT NULL REFERENCES logistics_providers(id) ON DELETE RESTRICT,

  proposed_price          NUMERIC(12,2)     NOT NULL CHECK (proposed_price > 0),
  estimated_pickup_date   TIMESTAMPTZ,
  estimated_delivery_date TIMESTAMPTZ,
  notes                   VARCHAR(1000)     NOT NULL DEFAULT '',

  status                  quotation_status  NOT NULL DEFAULT 'PENDING',

  created_at              TIMESTAMPTZ       NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ       NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS quotations_tr_status       ON quotations (transport_request_id, status);
CREATE INDEX IF NOT EXISTS quotations_provider_status ON quotations (provider_id, status);

CREATE OR REPLACE TRIGGER quotations_updated_at
  BEFORE UPDATE ON quotations
  FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
