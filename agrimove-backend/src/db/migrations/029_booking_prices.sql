ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS base_price numeric(12,2),
  ADD COLUMN IF NOT EXISTS dynamic_multiplier numeric(6,3),
  ADD COLUMN IF NOT EXISTS pricing_breakdown jsonb;
