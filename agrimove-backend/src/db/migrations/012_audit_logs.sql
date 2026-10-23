-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 012: Audit Logs
-- Depends on: users (migration 002)
--
-- Append-only tamper-evident log. Documents are immutable after creation.
-- metadata stored as JSONB (replaces MongoDB Mixed type).
-- ip_address uses PostgreSQL INET type for proper IP validation.
--
-- MongoDB TTL: auto-deleted 90 days after creation via TTL index.
-- PostgreSQL equivalent: see migration 014_audit_log_cleanup.sql for the
-- scheduled deletion approach.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS audit_logs (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),

  -- What happened
  event_type    VARCHAR(80) NOT NULL,

  -- Who did it
  actor_id      UUID        NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  actor_role    VARCHAR(30) NOT NULL,

  -- What was affected (polymorphic — no FK)
  target_id     UUID,
  target_model  VARCHAR(50),

  -- Human-readable description
  description   VARCHAR(500) NOT NULL,

  -- Before/after snapshot (no passwords/tokens ever stored here)
  metadata      JSONB        NOT NULL DEFAULT '{}',

  -- Request context
  ip_address    INET,
  user_agent    TEXT,

  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Compound indexes mirror MongoDB index definitions
CREATE INDEX IF NOT EXISTS al_actor_created    ON audit_logs (actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS al_target_created   ON audit_logs (target_id, created_at DESC);
CREATE INDEX IF NOT EXISTS al_event_type       ON audit_logs (event_type);
-- created_at index used by the 90-day cleanup job (replaces MongoDB TTL index)
CREATE INDEX IF NOT EXISTS al_created_at       ON audit_logs (created_at);

-- NOTE: audit_logs are intentionally NOT given an updated_at trigger.
-- These documents are immutable once created — updates should never occur.
-- The updated_at column is kept for schema consistency only.
