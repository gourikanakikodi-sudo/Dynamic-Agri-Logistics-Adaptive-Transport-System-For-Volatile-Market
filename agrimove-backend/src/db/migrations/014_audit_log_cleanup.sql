-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 014: Audit Log 90-Day Cleanup Infrastructure
--
-- MongoDB equivalent: TTL index { createdAt: 1 } expireAfterSeconds: 7776000
-- PostgreSQL has no built-in TTL index.
--
-- This migration creates the monitoring view and documents the cleanup approach.
-- The actual scheduled deletion is a DEPLOYMENT-TIME configuration step, not
-- a schema migration, because it requires pg_cron (optional extension) or an
-- external scheduler — neither of which is guaranteed to be present during
-- schema setup.
--
-- ── DEPLOYMENT REQUIREMENT ────────────────────────────────────────────────────
-- After deploying to production, implement ONE of:
--
-- OPTION A — pg_cron (recommended; available on AWS RDS 12.5+, Supabase, etc.)
--   Run this ONCE as a superuser after confirming pg_cron is installed:
--
--     CREATE EXTENSION IF NOT EXISTS pg_cron;
--     SELECT cron.schedule(
--       'audit_log_cleanup_90d',
--       '0 3 * * *',
--       $sql$ DELETE FROM audit_logs WHERE created_at < NOW() - INTERVAL '90 days'; $sql$
--     );
--
-- OPTION B — External scheduler (OS cron, CI/CD job, application startup hook)
--   Run this SQL daily from any PostgreSQL client:
--
--     DELETE FROM audit_logs WHERE created_at < NOW() - INTERVAL '90 days';
--
--   For large tables, use batched deletion (see comment below).
--
-- ── BATCH DELETION TEMPLATE (for Option B with large tables) ─────────────────
--   Run from psql or application:
--
--   DO $$
--   DECLARE deleted_count INT;
--   BEGIN
--     LOOP
--       DELETE FROM audit_logs
--       WHERE id IN (
--         SELECT id FROM audit_logs
--         WHERE created_at < NOW() - INTERVAL '90 days'
--         LIMIT 1000
--       );
--       GET DIAGNOSTICS deleted_count = ROW_COUNT;
--       EXIT WHEN deleted_count = 0;
--       PERFORM pg_sleep(0.1);
--     END LOOP;
--   END;
--   $$;
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Retention monitoring view ─────────────────────────────────────────────────
-- Shows current retention status without running the cleanup.
-- Query: SELECT * FROM v_audit_log_retention;

CREATE OR REPLACE VIEW v_audit_log_retention AS
SELECT
  COUNT(*)                                                AS total_rows,
  MIN(created_at)                                         AS oldest_entry,
  MAX(created_at)                                         AS newest_entry,
  COUNT(*) FILTER (
    WHERE created_at < NOW() - INTERVAL '90 days'
  )                                                       AS rows_past_90_days,
  NOW() - INTERVAL '90 days'                              AS cutoff_date
FROM audit_logs;
