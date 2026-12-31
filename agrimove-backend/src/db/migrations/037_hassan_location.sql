-- Verified Hassan district headquarters location used by transport requests.
-- Coordinates are [longitude, latitude] in the catalogue schema.
INSERT INTO location_catalogue
  (canonical_name, normalized_name, city, state, longitude, latitude, aliases, coordinate_source)
VALUES
  ('Hassan, Karnataka', 'hassan, karnataka', 'Hassan', 'Karnataka',
   76.1028972, 13.0097111,
   ARRAY['hassan', 'hassan karnataka', 'hassan district', 'hassan district, karnataka', 'hasan', 'hasan, karnataka'],
   'karnataka_ecbc_district_headquarters_table')
ON CONFLICT (normalized_name) DO UPDATE SET
  aliases = ARRAY(
    SELECT DISTINCT alias
      FROM unnest(location_catalogue.aliases || EXCLUDED.aliases) AS alias
  );
