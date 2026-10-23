-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 017: Allow Nullable Actor for System Audit Logs
--
-- Enables system-generated events, background tasks, and unauthenticated
-- security events (e.g. failed login attempts) to be recorded in audit_logs
-- while preserving the FK constraint to users(id) for all user-initiated events.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE audit_logs ALTER COLUMN actor_id DROP NOT NULL;
