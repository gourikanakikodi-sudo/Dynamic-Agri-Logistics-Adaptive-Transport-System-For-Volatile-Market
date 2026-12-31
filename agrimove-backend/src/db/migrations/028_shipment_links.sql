ALTER TABLE quotations ADD COLUMN IF NOT EXISTS vehicle_id uuid REFERENCES vehicles(id);
ALTER TABLE transport_requests ADD COLUMN IF NOT EXISTS listing_id uuid REFERENCES farmer_crop_listings(id);
CREATE UNIQUE INDEX IF NOT EXISTS trips_one_active_driver ON trips(driver_id)
  WHERE driver_id IS NOT NULL AND status IN ('ASSIGNED','ACCEPTED','IN_PROGRESS');
