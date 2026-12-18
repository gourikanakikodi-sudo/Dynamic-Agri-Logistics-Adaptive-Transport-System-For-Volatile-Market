-- Prevent a vehicle from being assigned to more than one active trip.
CREATE UNIQUE INDEX IF NOT EXISTS trips_one_active_per_vehicle
  ON trips (vehicle_id)
  WHERE status NOT IN ('DELIVERED', 'CANCELLED');
