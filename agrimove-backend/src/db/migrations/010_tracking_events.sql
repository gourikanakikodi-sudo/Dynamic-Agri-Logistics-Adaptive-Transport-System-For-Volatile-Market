-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 010: Tracking Events
-- Depends on: trips, bookings, transport_requests, users, logistics_providers
--             (migrations 003, 005, 006, 007)
--
-- Append-only log of discrete trip lifecycle events.
-- location sub-document flattened to lat/lng/address columns.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS tracking_events (
  id              UUID                  PRIMARY KEY DEFAULT gen_random_uuid(),

  trip_id         UUID                  NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  booking_id      UUID                  REFERENCES bookings(id) ON DELETE SET NULL,
  request_id      UUID                  REFERENCES transport_requests(id) ON DELETE SET NULL,

  -- Denormalized for RBAC queries without joining trips
  farmer_id       UUID                  REFERENCES users(id) ON DELETE SET NULL,
  provider_id     UUID                  REFERENCES logistics_providers(id) ON DELETE SET NULL,

  event_type      tracking_event_type   NOT NULL,

  -- Optional GPS location at the time of the event
  location_lat    DOUBLE PRECISION,
  location_lng    DOUBLE PRECISION,
  location_address VARCHAR(300),

  notes           VARCHAR(500)          NOT NULL DEFAULT '',

  recorded_by     UUID                  NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  occurred_at     TIMESTAMPTZ           NOT NULL DEFAULT NOW(),

  created_at      TIMESTAMPTZ           NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ           NOT NULL DEFAULT NOW()
);

-- Primary query: latest event for a trip (sorted by created_at DESC)
CREATE INDEX IF NOT EXISTS te_trip_id_created     ON tracking_events (trip_id, created_at DESC);
CREATE INDEX IF NOT EXISTS te_farmer_id_created   ON tracking_events (farmer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS te_provider_id_created ON tracking_events (provider_id, created_at DESC);
CREATE INDEX IF NOT EXISTS te_trip_id             ON tracking_events (trip_id);

CREATE OR REPLACE TRIGGER te_updated_at
  BEFORE UPDATE ON tracking_events
  FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
