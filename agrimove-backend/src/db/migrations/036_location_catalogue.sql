-- Keep verified geocoding results available even after shipment history is reset.
CREATE TABLE IF NOT EXISTS location_catalogue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  canonical_name TEXT NOT NULL,
  normalized_name TEXT NOT NULL UNIQUE,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  longitude NUMERIC(10, 7) NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  latitude NUMERIC(9, 7) NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  aliases TEXT[] NOT NULL DEFAULT '{}',
  coordinate_source TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS location_catalogue_aliases_gin
  ON location_catalogue USING GIN (aliases);

INSERT INTO location_catalogue
  (canonical_name, normalized_name, city, state, longitude, latitude, aliases, coordinate_source)
VALUES
  ('Belagavi, Karnataka', 'belagavi, karnataka', 'Belagavi', 'Karnataka', 74.5000000, 15.8500000,
   ARRAY['belagavi', 'belagavi karnataka', 'belgaum', 'belgaum, karnataka', 'belgaum karnataka'],
   'previously_verified_transport_request'),
  ('Davangere, Karnataka', 'davangere, karnataka', 'Davangere', 'Karnataka', 75.9269400, 14.4669300,
   ARRAY['davangere', 'davangere karnataka', 'davanagere', 'davanagere, karnataka', 'davanagere karnataka'],
   'previously_verified_transport_request'),
  ('Chikkamagaluru, Karnataka', 'chikkamagaluru, karnataka', 'Chikkamagaluru', 'Karnataka', 75.7740000, 13.3223100,
   ARRAY['chikkamagaluru', 'chikkamagaluru karnataka', 'chikmagalur', 'chikmagalur, karnataka', 'chikmagalur karnataka'],
   'previously_verified_transport_request'),
  ('Mandya, Karnataka', 'mandya, karnataka', 'Mandya', 'Karnataka', 76.9000000, 12.5200000,
   ARRAY['mandya', 'mandya karnataka'],
   'previously_verified_transport_request'),
  ('Kolar, Karnataka', 'kolar, karnataka', 'Kolar', 'Karnataka', 78.1290000, 13.1360000,
   ARRAY['kolar', 'kolar karnataka'],
   'previously_verified_transport_request'),
  ('Mysuru, Karnataka', 'mysuru, karnataka', 'Mysuru', 'Karnataka', 76.6400000, 12.3000000,
   ARRAY['mysuru', 'mysuru karnataka', 'mysore', 'mysore, karnataka', 'mysore karnataka'],
   'previously_verified_transport_request'),
  ('Bijapura, Karnataka', 'bijapura, karnataka', 'Bijapura', 'Karnataka', 75.7153700, 16.8244200,
   ARRAY['bijapura', 'bijapura karnataka', 'bijapur', 'bijapur, karnataka', 'bijapur karnataka', 'bijapura, karnakata'],
   'previously_verified_transport_request'),
  ('Bengaluru Fresh Produce Hub', 'bengaluru fresh produce hub', 'Bengaluru', 'Karnataka', 77.5500000, 13.0230000,
   ARRAY['bengaluru fresh produce hub, karnataka', 'bangalore fresh produce hub', 'bangalore fresh produce hub, karnataka', 'bengaluru, karnataka', 'bengaluru karnataka', 'bangalore, karnataka', 'bangalore karnataka'],
   'previously_verified_transport_request')
ON CONFLICT (normalized_name) DO UPDATE SET
  canonical_name = EXCLUDED.canonical_name,
  city = EXCLUDED.city,
  state = EXCLUDED.state,
  longitude = EXCLUDED.longitude,
  latitude = EXCLUDED.latitude,
  aliases = EXCLUDED.aliases,
  coordinate_source = EXCLUDED.coordinate_source;
