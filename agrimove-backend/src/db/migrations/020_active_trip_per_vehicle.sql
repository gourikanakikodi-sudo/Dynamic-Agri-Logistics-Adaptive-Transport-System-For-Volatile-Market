-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 020: Enforce one active trip per vehicle at the DB level
--
-- A vehicle may have many historical (DELIVERED or CANCELLED) trips but only
-- one active trip at a time.  The partial unique index covers all statuses
-- that are NOT terminal so the constraint fires before a duplicate is inserted.
--
-- Active (non-terminal) trip_status values:
--   ASSIGNED, ACCEPTED, IN_PROGRESS
--
-- Terminal trip_status values (excluded from the constraint):
--   DELIVERED, CANCELLED
--
-- This is a database-level guard that complements the application-level
-- SELECT ... FOR UPDATE lock introduced in booking.service.js (Phase 3).
-- ─────────────────────────────────────────────────────────────────────────────

CREATE UNIQUE INDEX IF NOT EXISTS trips_one_active_per_vehicle
  ON trips (vehicle_id)
  WHERE status NOT IN ('DELIVERED', 'CANCELLED');
