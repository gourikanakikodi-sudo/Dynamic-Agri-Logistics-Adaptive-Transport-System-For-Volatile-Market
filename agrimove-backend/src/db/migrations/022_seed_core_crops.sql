-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 022: Seed the core crop catalogue
--
-- seedCrops.js (MongoDB era) was archived, so a fresh database would boot with
-- an empty crops table and every transport-request validation against known
-- crops would fail.  This migration restores a core reference catalogue.
--
-- Idempotent: ON CONFLICT (name) DO NOTHING — existing rows (demo data, admin
-- edits) are never overwritten.
--
-- Enum values verified against migration 001:
--   crop_category      → GRAIN, VEGETABLE, FRUIT, DAIRY, SPICE, OILSEED, PULSE, OTHER
--   perishability_level → LOW, MEDIUM, HIGH, CRITICAL
--   vehicle_type       → TRUCK, MINI_TRUCK, PICKUP_VAN, TEMPO, CONTAINER_TRUCK,
--                        REFRIGERATED_TRUCK
-- ─────────────────────────────────────────────────────────────────────────────

INSERT INTO crops (
  name, category, perishability_level, shelf_life_hours,
  requires_refrigeration, preferred_vehicle_types, description, is_active
) VALUES
  -- Grains
  ('Wheat',            'GRAIN',     'LOW',      8760, FALSE, ARRAY['TRUCK','CONTAINER_TRUCK']::vehicle_type[], 'Common wheat grain for flour milling.', TRUE),
  ('Rice (Paddy)',     'GRAIN',     'LOW',      8760, FALSE, ARRAY['TRUCK','CONTAINER_TRUCK']::vehicle_type[], 'Raw paddy rice.', TRUE),
  ('Maize (Corn)',     'GRAIN',     'LOW',      4320, FALSE, ARRAY['TRUCK']::vehicle_type[], 'Maize/corn grain.', TRUE),

  -- Pulses
  ('Toor Dal',         'PULSE',     'LOW',      8760, FALSE, ARRAY['TRUCK']::vehicle_type[], 'Pigeon pea / arhar dal.', TRUE),
  ('Chana (Chickpea)', 'PULSE',     'LOW',      8760, FALSE, ARRAY['TRUCK']::vehicle_type[], 'Bengal gram / chickpea.', TRUE),

  -- Vegetables
  ('Tomato',           'VEGETABLE', 'MEDIUM',     72, FALSE, ARRAY['TRUCK','TEMPO']::vehicle_type[], 'Fresh tomatoes.', TRUE),
  ('Onion',            'VEGETABLE', 'LOW',        720, FALSE, ARRAY['TRUCK']::vehicle_type[], 'Red/white onions.', TRUE),
  ('Potato',           'VEGETABLE', 'LOW',       1440, FALSE, ARRAY['TRUCK']::vehicle_type[], 'Fresh potatoes.', TRUE),
  ('Cauliflower',      'VEGETABLE', 'HIGH',        48, FALSE, ARRAY['TRUCK']::vehicle_type[], 'Fresh cauliflower heads.', TRUE),
  ('Spinach',          'VEGETABLE', 'HIGH',        24, TRUE,  ARRAY['REFRIGERATED_TRUCK']::vehicle_type[], 'Fresh spinach leaves.', TRUE),

  -- Fruits
  ('Mango',            'FRUIT',     'HIGH',        72, FALSE, ARRAY['TRUCK','REFRIGERATED_TRUCK']::vehicle_type[], 'Alphonso / Kesar / Dasheri mangoes.', TRUE),
  ('Banana',           'FRUIT',     'HIGH',        48, FALSE, ARRAY['TRUCK','REFRIGERATED_TRUCK']::vehicle_type[], 'Fresh bananas.', TRUE),

  -- Dairy (critical chain)
  ('Milk (Raw)',       'DAIRY',     'CRITICAL',    6, TRUE,  ARRAY['REFRIGERATED_TRUCK']::vehicle_type[], 'Raw/unprocessed milk.', TRUE),
  ('Paneer',           'DAIRY',     'CRITICAL',   48, TRUE,  ARRAY['REFRIGERATED_TRUCK']::vehicle_type[], 'Fresh cottage cheese.', TRUE),

  -- Spices
  ('Turmeric',         'SPICE',     'LOW',       8760, FALSE, ARRAY['TRUCK']::vehicle_type[], 'Raw / dry turmeric.', TRUE),

  -- Other
  ('Sugarcane',        'OTHER',     'MEDIUM',      48, FALSE, ARRAY['TRUCK']::vehicle_type[], 'Raw sugarcane stalks.', TRUE)

ON CONFLICT (name) DO NOTHING;
