-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 006: Bookings
-- Depends on: transport_requests, users, vehicles, logistics_providers (003, 005)
--
-- NOTE: trip_id FK is intentionally OMITTED here due to the circular
-- reference between bookings ↔ trips.
-- It is added in migration 013_circular_fks.sql after trips table exists.
--
-- scoreBreakdown stored as JSONB — matches MongoDB Mixed type.
-- Structure: { capacity, cost, rating, reliability, perishability, deadline, distance }
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS bookings (
  id                  UUID            PRIMARY KEY DEFAULT gen_random_uuid(),

  -- One booking per transport request (enforced by UNIQUE constraint)
  request_id          UUID            NOT NULL REFERENCES transport_requests(id) ON DELETE RESTRICT,
  farmer_id           UUID            NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  vehicle_id          UUID            NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
  provider_id         UUID            NOT NULL REFERENCES logistics_providers(id) ON DELETE RESTRICT,

  -- Matching research fields
  matching_score      NUMERIC(5,2),
  score_breakdown     JSONB           NOT NULL DEFAULT '{}',
  matching_mode       matching_mode   NOT NULL DEFAULT 'MULTIFACTOR',

  estimated_cost      NUMERIC(12,2),
  agreed_cost         NUMERIC(12,2),

  status              booking_status  NOT NULL DEFAULT 'PENDING',

  -- Lifecycle timestamps
  confirmed_at        TIMESTAMPTZ,
  rejected_at         TIMESTAMPTZ,
  cancelled_at        TIMESTAMPTZ,
  completed_at        TIMESTAMPTZ,

  rejection_reason    VARCHAR(300),
  cancellation_reason VARCHAR(300),

  -- trip_id column present; FK constraint added in 013_circular_fks.sql
  trip_id             UUID,

  created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- One booking per request
CREATE UNIQUE INDEX IF NOT EXISTS bookings_request_id_unique ON bookings (request_id);

CREATE INDEX IF NOT EXISTS bookings_farmer_status   ON bookings (farmer_id, status);
CREATE INDEX IF NOT EXISTS bookings_provider_status ON bookings (provider_id, status);
CREATE INDEX IF NOT EXISTS bookings_vehicle_status  ON bookings (vehicle_id, status);
CREATE INDEX IF NOT EXISTS bookings_trip_id         ON bookings (trip_id);

CREATE OR REPLACE TRIGGER bookings_updated_at
  BEFORE UPDATE ON bookings
  FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
