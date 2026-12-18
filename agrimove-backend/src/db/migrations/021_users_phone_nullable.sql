-- OAuth and account recovery allow a user to register before adding a phone.
ALTER TABLE users
  ALTER COLUMN email DROP NOT NULL,
  ALTER COLUMN phone DROP NOT NULL,
  ALTER COLUMN password_hash DROP NOT NULL,
  ALTER COLUMN role DROP NOT NULL;

DROP INDEX IF EXISTS users_email_unique;
CREATE UNIQUE INDEX users_email_unique
  ON users (email)
  WHERE email IS NOT NULL AND is_deleted = FALSE;

DROP INDEX IF EXISTS users_phone_unique;
CREATE UNIQUE INDEX users_phone_unique
  ON users (phone)
  WHERE phone IS NOT NULL AND is_deleted = FALSE;

CREATE INDEX IF NOT EXISTS users_phone_idx
  ON users (phone)
  WHERE is_deleted = FALSE;
