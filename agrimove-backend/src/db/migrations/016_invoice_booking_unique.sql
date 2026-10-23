-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 016: Prevent duplicate invoices for the same booking
-- Ensures at most one invoice per booking when booking_id is provided.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE UNIQUE INDEX IF NOT EXISTS invoices_booking_id_unique
  ON invoices (booking_id)
  WHERE booking_id IS NOT NULL;
