-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 005: Transport Requests
-- Depends on: users, crops (migrations 002)
--
-- NOTE: booking_id FK is intentionally OMITTED here due to the circular
-- reference between transport_requests ↔ bookings.
-- It is added in migration 013_circular_fks.sql after both tables exist.
--
-- matchingResults stored as JSONB — always written/read as a unit,
-- structure: [{vehicleId, providerId, overallScore, rank, scoreBreakdown,
--             estimatedCost, reason}]
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS transport_requests (
  id                      UUID              PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id            UUID              NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  crop_id                 UUID              NOT NULL REFERENCES crops(id) ON DELETE RESTRICT,

  -- Denormalized crop info (avoids join on every list render)
  crop_name               VARCHAR(100),
  crop_category           VARCHAR(50),
  perishability_level     VARCHAR(20),

  quantity_tonnes         NUMERIC(8,3)      NOT NULL CHECK (quantity_tonnes >= 0.1),
  unit                    transport_unit    NOT NULL DEFAULT 'TONNE',

  -- Pickup location (flattened from embedded locationSchema)
  pickup_address          TEXT              NOT NULL,
  pickup_city             VARCHAR(100),
  pickup_state            VARCHAR(100),
  -- GeoJSON coordinates[0]=lng, coordinates[1]=lat
  pickup_lng              DOUBLE PRECISION,
  pickup_lat              DOUBLE PRECISION,

  -- Destination location
  destination_address     TEXT              NOT NULL,
  destination_city        VARCHAR(100),
  destination_state       VARCHAR(100),
  destination_lng         DOUBLE PRECISION,
  destination_lat         DOUBLE PRECISION,

  requested_pickup_time   TIMESTAMPTZ       NOT NULL,
  delivery_deadline       TIMESTAMPTZ       NOT NULL,

  preferred_vehicle_type  vehicle_type,
  budget_max              NUMERIC(12,2)     CHECK (budget_max >= 0),
  special_requirements    VARCHAR(500),
  notes                   VARCHAR(1000),

  status                  request_status    NOT NULL DEFAULT 'DRAFT',

  -- Matching engine results stored as JSONB (written once, read as whole blob)
  matching_results        JSONB             NOT NULL DEFAULT '[]',

  -- booking_id FK added later in 013_circular_fks.sql
  -- Column present as plain UUID now; constraint added post-bookings
  booking_id              UUID,

  cancellation_reason     VARCHAR(300),

  created_at              TIMESTAMPTZ       NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ       NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS tr_requester_status    ON transport_requests (requester_id, status);
CREATE INDEX IF NOT EXISTS tr_status_deadline     ON transport_requests (status, delivery_deadline);
CREATE INDEX IF NOT EXISTS tr_booking_id          ON transport_requests (booking_id);
CREATE INDEX IF NOT EXISTS tr_pickup_coords       ON transport_requests (pickup_lng, pickup_lat)
  WHERE pickup_lng IS NOT NULL AND pickup_lat IS NOT NULL;
CREATE INDEX IF NOT EXISTS tr_matching_results_gin ON transport_requests USING GIN (matching_results);

CREATE OR REPLACE TRIGGER tr_updated_at
  BEFORE UPDATE ON transport_requests
  FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
