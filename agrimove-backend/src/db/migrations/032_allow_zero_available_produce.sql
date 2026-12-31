-- A fully reserved listing has no available kilograms. Keep zero available
-- stock valid while active request rows retain the reserved quantity.
ALTER TABLE farmer_crop_listings DROP CONSTRAINT IF EXISTS farmer_crop_listings_quantity_kg_check;
ALTER TABLE farmer_crop_listings ADD CONSTRAINT farmer_crop_listings_quantity_kg_check CHECK (quantity_kg >= 0);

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
