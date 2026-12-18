CREATE TABLE IF NOT EXISTS farmer_crop_listings (
  id                 UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id          UUID          NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  crop_id            UUID          REFERENCES crops(id) ON DELETE SET NULL,
  crop_type          VARCHAR(100)  NOT NULL,
  quantity_kg        NUMERIC(12,2) NOT NULL CHECK (quantity_kg > 0),
  unit               VARCHAR(20)   NOT NULL DEFAULT 'kg',
  asking_price_per_kg NUMERIC(12,2) NOT NULL CHECK (asking_price_per_kg >= 0),
  location           VARCHAR(300)  NOT NULL,
  pickup_lat         DOUBLE PRECISION,
  pickup_lng         DOUBLE PRECISION,
  description        VARCHAR(1000),
  status             VARCHAR(20)   NOT NULL DEFAULT 'AVAILABLE'
                     CHECK (status IN ('AVAILABLE', 'BOOKED', 'SOLD', 'INACTIVE')),
  harvest_date       DATE          NOT NULL,
  created_at         TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS farmer_crop_listings_owner_status
  ON farmer_crop_listings (farmer_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS farmer_crop_listings_crop_id
  ON farmer_crop_listings (crop_id);

CREATE OR REPLACE TRIGGER farmer_crop_listings_updated_at
  BEFORE UPDATE ON farmer_crop_listings
  FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
