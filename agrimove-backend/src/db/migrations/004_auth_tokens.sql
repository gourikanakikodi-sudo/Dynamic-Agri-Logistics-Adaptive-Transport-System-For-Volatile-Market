-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 004: Auth Token Child Tables
-- Depends on: users (migration 002)
--
-- Normalises User.refreshTokens[] and User.fcmTokens[] embedded arrays
-- into proper child tables with foreign keys.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── user_refresh_tokens ───────────────────────────────────────────────────────
-- MongoDB stored refreshTokens as [String] (array of bcrypt-hashed JWTs) on User.
-- Each row = one active device session.
-- Cap of 5 per user enforced in application code (auth.service).

CREATE TABLE IF NOT EXISTS user_refresh_tokens (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- bcrypt hash of the raw refresh JWT (same hashing as MongoDB implementation)
  token_hash  VARCHAR(100) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS urt_user_id ON user_refresh_tokens (user_id);

-- ── user_fcm_tokens ───────────────────────────────────────────────────────────
-- MongoDB stored fcmTokens as [{token, platform, updatedAt}] on User.
-- Each row = one device/browser session for push notifications.

CREATE TABLE IF NOT EXISTS user_fcm_tokens (
  id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token       TEXT         NOT NULL,
  platform    fcm_platform,
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS uft_user_id ON user_fcm_tokens (user_id);
-- FCM token lookup by raw token value (used when removing a specific device token)
CREATE INDEX IF NOT EXISTS uft_token   ON user_fcm_tokens (token);
