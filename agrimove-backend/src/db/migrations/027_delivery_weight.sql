-- Null on historic trips. Keep all existing proof and confirmation fields.
ALTER TABLE trips ADD COLUMN IF NOT EXISTS delivered_quantity_kg numeric(14,3)
  CHECK (delivered_quantity_kg > 0);
