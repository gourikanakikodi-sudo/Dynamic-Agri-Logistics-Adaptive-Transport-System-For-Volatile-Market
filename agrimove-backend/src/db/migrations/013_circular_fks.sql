-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 013: Circular Foreign Keys Resolution
-- Depends on: transport_requests (005), bookings (006), trips (007)
--
-- transport_requests ↔ bookings and bookings ↔ trips form circular references.
-- Both tables were created without these FKs to avoid chicken-and-egg ordering.
-- Now that all three tables exist, add the constraints using DEFERRABLE
-- INITIALLY DEFERRED so they are only checked at COMMIT time within transactions.
--
-- This is safe because:
--   - The booking_id column already exists on transport_requests (plain UUID)
--   - The trip_id column already exists on bookings (plain UUID)
--   - ALTER TABLE ... ADD CONSTRAINT IF NOT EXISTS is idempotent
-- ─────────────────────────────────────────────────────────────────────────────

-- transport_requests.booking_id → bookings.id
-- Set NULL on booking deletion so the request reverts to unbounded state
DO $$ BEGIN
  ALTER TABLE transport_requests
    ADD CONSTRAINT fk_tr_booking_id
    FOREIGN KEY (booking_id)
    REFERENCES bookings(id)
    ON DELETE SET NULL
    DEFERRABLE INITIALLY DEFERRED;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- bookings.trip_id → trips.id
-- Set NULL on trip deletion (booking would go back to a no-trip state)
DO $$ BEGIN
  ALTER TABLE bookings
    ADD CONSTRAINT fk_bookings_trip_id
    FOREIGN KEY (trip_id)
    REFERENCES trips(id)
    ON DELETE SET NULL
    DEFERRABLE INITIALLY DEFERRED;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
