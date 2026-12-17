-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 002: Foundation Tables — users, crops
-- No application-level foreign keys to other tables.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── users ─────────────────────────────────────────────────────────────────────
-- Central identity table. Mirrors MongoDB User model.
-- GeoJSON address.coordinates → address_lng / address_lat columns.
-- Embedded avatar, address, notificationPreferences → flattened columns.
-- Arrays refreshTokens + fcmTokens → child tables (migration 004).

CREATE TABLE IF NOT EXISTS users (
  id                      UUID        PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Identity
  full_name               VARCHAR(100) NOT NULL,
  email                   VARCHAR(255) NOT NULL,
  phone                   VARCHAR(15)  NOT NULL,

  -- Auth credentials
  password_hash           VARCHAR(100) NOT NULL,
  role                    user_role    NOT NULL,
  status                  user_status  NOT NULL DEFAULT 'PENDING_VERIFICATION',

  -- Email verification
  is_email_verified       BOOLEAN      NOT NULL DEFAULT FALSE,
  email_otp_hash          VARCHAR(100),
  email_otp_expiry        TIMESTAMPTZ,

  -- Password reset
  password_reset_otp_hash VARCHAR(100),
  password_reset_otp_expiry TIMESTAMPTZ,

  -- OTP brute-force protection
  email_otp_attempts      SMALLINT     NOT NULL DEFAULT 0,
  password_otp_attempts   SMALLINT     NOT NULL DEFAULT 0,
  otp_locked_until        TIMESTAMPTZ,

  -- Avatar (embedded)
  avatar_url              TEXT,
  avatar_public_id        TEXT,

  -- Address (flattened from embedded sub-document)
  address_street          VARCHAR(200) DEFAULT '',
  address_city            VARCHAR(100) DEFAULT '',
  address_state           VARCHAR(100) DEFAULT '',
  address_pin_code        CHAR(6),
  -- GeoJSON address.coordinates split to explicit columns
  -- Convention: [longitude, latitude] from MongoDB → stored as separate DOUBLE PRECISION
  address_lng             DOUBLE PRECISION,
  address_lat             DOUBLE PRECISION,

  -- Notification preferences (flattened)
  notif_email_status      BOOLEAN      NOT NULL DEFAULT TRUE,
  notif_email_invoice     BOOLEAN      NOT NULL DEFAULT TRUE,
  notif_email_announce    BOOLEAN      NOT NULL DEFAULT TRUE,

  -- Activity tracking
  last_login_at           TIMESTAMPTZ,
  login_count             INT          NOT NULL DEFAULT 0,

  -- Soft delete
  is_deleted              BOOLEAN      NOT NULL DEFAULT FALSE,
  deleted_at              TIMESTAMPTZ,

  -- Timestamps
  created_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Unique constraints
CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique  ON users (email)  WHERE is_deleted = FALSE;
CREATE UNIQUE INDEX IF NOT EXISTS users_phone_unique  ON users (phone)  WHERE is_deleted = FALSE;

-- Indexes
CREATE INDEX IF NOT EXISTS users_role_status    ON users (role, status);
CREATE INDEX IF NOT EXISTS users_status         ON users (status);
CREATE INDEX IF NOT EXISTS users_is_deleted     ON users (is_deleted);
CREATE INDEX IF NOT EXISTS users_address_coords ON users (address_lng, address_lat)
  WHERE address_lng IS NOT NULL AND address_lat IS NOT NULL;

-- updated_at auto-update trigger function (shared by all tables)
CREATE OR REPLACE FUNCTION trigger_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();

-- ── crops ─────────────────────────────────────────────────────────────────────
-- Crop catalogue. Core reference crops are seeded by migration
-- 022_seed_core_crops.sql (idempotent, ON CONFLICT (name) DO NOTHING).
-- preferredVehicleTypes stored as vehicle_type[] (native PostgreSQL array).

CREATE TABLE IF NOT EXISTS crops (
  id                      UUID              PRIMARY KEY DEFAULT gen_random_uuid(),
  name                    VARCHAR(100)      NOT NULL,
  category                crop_category     NOT NULL,
  perishability_level     perishability_level NOT NULL,
  shelf_life_hours        SMALLINT          CHECK (shelf_life_hours >= 1),
  requires_refrigeration  BOOLEAN           NOT NULL DEFAULT FALSE,
  -- Array of preferred vehicle types for this crop
  preferred_vehicle_types vehicle_type[]    NOT NULL DEFAULT '{}',
  description             VARCHAR(500),
  is_active               BOOLEAN           NOT NULL DEFAULT TRUE,
  created_at              TIMESTAMPTZ       NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ       NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS crops_name_unique ON crops (name);
CREATE INDEX IF NOT EXISTS crops_category           ON crops (category);
CREATE INDEX IF NOT EXISTS crops_perishability      ON crops (perishability_level);
CREATE INDEX IF NOT EXISTS crops_is_active          ON crops (is_active);

CREATE OR REPLACE TRIGGER crops_updated_at
  BEFORE UPDATE ON crops
  FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
