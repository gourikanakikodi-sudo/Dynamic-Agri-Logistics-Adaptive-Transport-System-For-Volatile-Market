-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 007: Trips
-- Depends on: bookings, transport_requests, vehicles, drivers,
--             logistics_providers, users (migrations 003, 005, 006)
--
-- deliveryConfirmation embedded sub-document → flattened columns.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS trips (
  id                          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),

  -- One trip per booking
  booking_id                  UUID        NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
  request_id                  UUID        NOT NULL REFERENCES transport_requests(id) ON DELETE RESTRICT,
  vehicle_id                  UUID        NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
  driver_id                   UUID        REFERENCES drivers(id) ON DELETE SET NULL,
  provider_id                 UUID        NOT NULL REFERENCES logistics_providers(id) ON DELETE RESTRICT,
  farmer_id                   UUID        NOT NULL REFERENCES users(id) ON DELETE RESTRICT,

  status                      trip_status NOT NULL DEFAULT 'ASSIGNED',

  -- Lifecycle timestamps
  accepted_at                 TIMESTAMPTZ,
  started_at                  TIMESTAMPTZ,
  delivered_at                TIMESTAMPTZ,
  cancelled_at                TIMESTAMPTZ,

  cancellation_reason         VARCHAR(300),
  delivery_notes              VARCHAR(500),
  proof_document_url          TEXT,

  -- Delivery confirmation (flattened from embedded deliveryConfirmation sub-doc)
  delivery_confirmed_by       UUID        REFERENCES users(id) ON DELETE SET NULL,
  delivery_confirmed_at       TIMESTAMPTZ,
  delivery_confirmation_notes VARCHAR(500),
  delivery_proof_url          TEXT,
  delivery_is_confirmed       BOOLEAN     NOT NULL DEFAULT FALSE,

  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One trip per booking
CREATE UNIQUE INDEX IF NOT EXISTS trips_booking_id_unique ON trips (booking_id);

CREATE INDEX IF NOT EXISTS trips_provider_status ON trips (provider_id, status);
CREATE INDEX IF NOT EXISTS trips_farmer_status   ON trips (farmer_id, status);
CREATE INDEX IF NOT EXISTS trips_driver_id       ON trips (driver_id);
CREATE INDEX IF NOT EXISTS trips_request_id      ON trips (request_id);
CREATE INDEX IF NOT EXISTS trips_status          ON trips (status);

CREATE OR REPLACE TRIGGER trips_updated_at
  BEFORE UPDATE ON trips
  FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
