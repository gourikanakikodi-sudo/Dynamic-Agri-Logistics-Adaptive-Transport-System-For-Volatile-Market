CREATE TABLE IF NOT EXISTS driver_provider_invitations (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_user_id     UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  provider_id        UUID NOT NULL REFERENCES logistics_providers(id) ON DELETE RESTRICT,
  invited_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  employee_id        VARCHAR(30),
  license_number     VARCHAR(20) NOT NULL,
  license_type       license_type NOT NULL,
  license_expiry     DATE NOT NULL,
  status             VARCHAR(12) NOT NULL DEFAULT 'PENDING'
                     CHECK (status IN ('PENDING','ACCEPTED','DECLINED','CANCELLED','EXPIRED')),
  expires_at         TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  responded_at       TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS driver_provider_invitation_pending_user
  ON driver_provider_invitations (driver_user_id)
  WHERE status = 'PENDING';

CREATE UNIQUE INDEX IF NOT EXISTS driver_provider_invitation_pending_license
  ON driver_provider_invitations (license_number)
  WHERE status = 'PENDING';

CREATE INDEX IF NOT EXISTS driver_provider_invitation_provider_status
  ON driver_provider_invitations (provider_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS driver_provider_invitation_driver_status
  ON driver_provider_invitations (driver_user_id, status, created_at DESC);
