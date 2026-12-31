CREATE UNIQUE INDEX IF NOT EXISTS quotations_one_pending_per_provider_request
  ON quotations (transport_request_id, provider_id)
  WHERE status = 'PENDING';
