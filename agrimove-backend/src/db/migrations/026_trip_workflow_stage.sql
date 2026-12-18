ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS workflow_stage VARCHAR(30)
  CHECK (workflow_stage IN (
    'ASSIGNED',
    'EN_ROUTE_PICKUP',
    'AT_PICKUP',
    'PICKED_UP',
    'IN_TRANSIT',
    'ARRIVED',
    'AT_DELIVERY',
    'DELIVERED',
    'COMPLETED',
    'CANCELLED'
  ));
