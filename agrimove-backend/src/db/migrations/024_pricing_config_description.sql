ALTER TABLE pricing_config
  ADD COLUMN IF NOT EXISTS description VARCHAR(500);
