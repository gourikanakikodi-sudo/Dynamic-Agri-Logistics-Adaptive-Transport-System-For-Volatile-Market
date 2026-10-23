-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 019: Add AGENT to user_role enum
-- Supports Phase 3B: Complete Buyer and Agent Experiences
-- ─────────────────────────────────────────────────────────────────────────────

DO $$ BEGIN
  ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'AGENT';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
