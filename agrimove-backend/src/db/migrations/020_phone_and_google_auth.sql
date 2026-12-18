-- Phone verification and Google identity fields used by the authentication model.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS is_phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS phone_otp_hash VARCHAR(100),
  ADD COLUMN IF NOT EXISTS phone_otp_expiry TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS phone_otp_attempts SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS phone_otp_last_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS google_id VARCHAR(255),
  ADD COLUMN IF NOT EXISTS allowed_roles user_role[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS pending_role_selection BOOLEAN NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS users_google_id_unique
  ON users (google_id)
  WHERE google_id IS NOT NULL AND is_deleted = FALSE;
