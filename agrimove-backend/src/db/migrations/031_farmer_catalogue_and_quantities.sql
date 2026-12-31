-- Keep legacy farmer listings attached to a catalogue crop and add the common
-- Ragi option without replacing any existing catalogue or listing data.
INSERT INTO crops (
  name, category, perishability_level, shelf_life_hours,
  requires_refrigeration, preferred_vehicle_types, description, is_active
)
VALUES ('Ragi', 'GRAIN', 'LOW', 8760, FALSE, '{}', 'Finger millet grain.', TRUE)
ON CONFLICT (name) DO NOTHING;

INSERT INTO crops (
  name, category, perishability_level, shelf_life_hours,
  requires_refrigeration, preferred_vehicle_types, description, is_active
)
SELECT DISTINCT l.crop_type, 'GRAIN'::crop_category, 'LOW'::perishability_level, 8760, FALSE, ARRAY[]::vehicle_type[],
       'Catalogue entry retained for an existing farmer produce listing.', TRUE
FROM farmer_crop_listings l
WHERE l.crop_id IS NULL
ON CONFLICT (name) DO NOTHING;

UPDATE farmer_crop_listings l
SET crop_id = c.id
FROM crops c
WHERE l.crop_id IS NULL AND LOWER(c.name) = LOWER(l.crop_type);

ALTER TABLE farmer_crop_listings ALTER COLUMN crop_id SET NOT NULL;
ALTER TABLE farmer_crop_listings DROP CONSTRAINT IF EXISTS farmer_crop_listings_quantity_kg_check;
ALTER TABLE farmer_crop_listings ADD CONSTRAINT farmer_crop_listings_quantity_kg_check CHECK (quantity_kg >= 0);
ALTER TABLE farmer_crop_listings DROP CONSTRAINT IF EXISTS farmer_crop_listings_quantity_kg_check;
ALTER TABLE farmer_crop_listings ADD CONSTRAINT farmer_crop_listings_quantity_kg_check CHECK (quantity_kg >= 0);

-- Previous releases left the reserved amount in quantity_kg for fully booked
-- listings. Active request rows already preserve that quantity.
UPDATE farmer_crop_listings l
SET quantity_kg = 0
WHERE l.status = 'BOOKED'
  AND EXISTS (SELECT 1 FROM transport_requests tr WHERE tr.listing_id = l.id
    AND tr.status IN ('OPEN','MATCHED','BOOKED','IN_TRANSIT'));

-- A completely reserved listing has zero available kilograms. The linked
-- request rows retain the reserved amount and make it visible to the farmer.
CREATE OR REPLACE FUNCTION reserve_shipment_produce() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  kg numeric := NEW.quantity_tonnes * 1000;
BEGIN
  IF NEW.listing_id IS NULL THEN RETURN NEW; END IF;
  IF OLD.status='DRAFT' AND NEW.status='OPEN' THEN
    UPDATE farmer_crop_listings
    SET status=CASE WHEN quantity_kg=kg THEN 'BOOKED' ELSE 'AVAILABLE' END,
        quantity_kg=CASE WHEN quantity_kg=kg THEN 0 ELSE quantity_kg-kg END
    WHERE id=NEW.listing_id AND farmer_id=NEW.requester_id AND crop_id=NEW.crop_id
      AND status='AVAILABLE' AND quantity_kg>=kg;
    IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient available produce' USING ERRCODE='23514'; END IF;
  ELSIF NEW.status IN ('CANCELLED','EXPIRED') AND OLD.status IN ('OPEN','MATCHED','BOOKED') THEN
    UPDATE farmer_crop_listings SET quantity_kg=quantity_kg+kg, status='AVAILABLE'
      WHERE id=NEW.listing_id;
  ELSIF NEW.status='DELIVERED' AND OLD.status <> 'DELIVERED' THEN
    UPDATE farmer_crop_listings SET status='SOLD' WHERE id=NEW.listing_id AND status='BOOKED'
      AND NOT EXISTS (SELECT 1 FROM transport_requests WHERE listing_id=NEW.listing_id AND id<>NEW.id
        AND status IN ('OPEN','MATCHED','BOOKED','IN_TRANSIT'));
  END IF;
  RETURN NEW;
END $$;
