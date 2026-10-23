-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 015: Allow booking without immediately assigned vehicle
-- Supports quotation acceptance where vehicle assignment may happen post-acceptance.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE bookings ALTER COLUMN vehicle_id DROP NOT NULL;
