-- Record a provider's decision without changing the farmer's request status.
CREATE TABLE IF NOT EXISTS provider_request_rejections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES transport_requests(id) ON DELETE CASCADE,
  provider_id UUID NOT NULL REFERENCES logistics_providers(id) ON DELETE CASCADE,
  reason VARCHAR(300) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT provider_request_rejections_unique UNIQUE (request_id, provider_id)
);

CREATE INDEX IF NOT EXISTS provider_request_rejections_provider_created
  ON provider_request_rejections (provider_id, created_at DESC);
