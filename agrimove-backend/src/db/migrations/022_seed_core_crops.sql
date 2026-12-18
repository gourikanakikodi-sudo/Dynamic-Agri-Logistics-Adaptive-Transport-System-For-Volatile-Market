-- Keep a usable reference catalogue when provisioning an empty database.
INSERT INTO crops (
  name, category, perishability_level, shelf_life_hours,
  requires_refrigeration, preferred_vehicle_types, description, is_active
)
VALUES
  ('Tomato', 'VEGETABLE', 'MEDIUM', 72, FALSE, '{}', 'Fresh tomatoes.', TRUE),
  ('Potato', 'VEGETABLE', 'LOW', 1440, FALSE, '{}', 'Fresh potatoes.', TRUE),
  ('Onion', 'VEGETABLE', 'LOW', 720, FALSE, '{}', 'Red or white onions.', TRUE),
  ('Mango', 'FRUIT', 'HIGH', 72, FALSE, '{}', 'Fresh mangoes.', TRUE),
  ('Rice (Paddy)', 'GRAIN', 'LOW', 8760, FALSE, '{}', 'Raw paddy rice.', TRUE),
  ('Wheat', 'GRAIN', 'LOW', 8760, FALSE, '{}', 'Common wheat grain.', TRUE),
  ('Maize (Corn)', 'GRAIN', 'LOW', 4320, FALSE, '{}', 'Maize grain.', TRUE),
  ('Banana', 'FRUIT', 'HIGH', 48, FALSE, '{}', 'Fresh bananas.', TRUE),
  ('Grapes', 'FRUIT', 'HIGH', 48, TRUE, '{}', 'Fresh grapes.', TRUE),
  ('Milk (Raw Cow)', 'DAIRY', 'CRITICAL', 12, TRUE, '{}', 'Fresh unpasteurised cow milk.', TRUE)
ON CONFLICT (name) DO NOTHING;
