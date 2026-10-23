-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 011: Reviews
-- Depends on: trips, users (migrations 002, 007)
--
-- review.model.js exists in the codebase but has no routes or controller yet.
-- The table is created here so the schema is complete. No data is migrated.
--
-- targetId is a polymorphic reference (LOGISTICS_PROVIDER or DRIVER) — stored
-- as UUID with no FK constraint since it references two different tables.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS reviews (
  id            UUID               PRIMARY KEY DEFAULT gen_random_uuid(),

  trip_id       UUID               NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  reviewer_id   UUID               NOT NULL REFERENCES users(id) ON DELETE CASCADE,

  -- Polymorphic target — no FK since it references either logistics_providers or drivers
  target_type   review_target_type NOT NULL,
  target_id     UUID               NOT NULL,

  rating        SMALLINT           NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment       VARCHAR(1000)      NOT NULL DEFAULT '',

  is_hidden     BOOLEAN            NOT NULL DEFAULT FALSE,

  created_at    TIMESTAMPTZ        NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ        NOT NULL DEFAULT NOW()
);

-- One review per reviewer per trip per target
CREATE UNIQUE INDEX IF NOT EXISTS reviews_unique_reviewer_trip_target
  ON reviews (trip_id, reviewer_id, target_type);

CREATE INDEX IF NOT EXISTS reviews_target ON reviews (target_id, target_type, is_hidden);
CREATE INDEX IF NOT EXISTS reviews_reviewer_id ON reviews (reviewer_id);
CREATE INDEX IF NOT EXISTS reviews_trip_id     ON reviews (trip_id);

CREATE OR REPLACE TRIGGER reviews_updated_at
  BEFORE UPDATE ON reviews
  FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
