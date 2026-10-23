-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 018: Add index on audit_logs(actor_role, created_at DESC)
--
-- Supports efficient filtering by actor role in admin audit views and reports.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS al_actor_role_created ON audit_logs (actor_role, created_at DESC);
