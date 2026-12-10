-- Logistics PR 2 (add-only, plus one widened CHECK): vendor pickup area and the
-- mandatory parcel preparation checklist. Unused unless LOGISTICS_ENABLED=true.

-- Vendors upload private parcel evidence (owner and Fendora admins only can view it).
ALTER TABLE uploads DROP CONSTRAINT uploads_purpose_check;
ALTER TABLE uploads ADD CONSTRAINT uploads_purpose_check CHECK(purpose IN ('product','document','proof','parcel'));

-- Area used for delivery pricing. The full pickup address stays sealed in vendor_profiles.
CREATE TABLE vendor_pickup_areas(
 vendor_user_id uuid PRIMARY KEY REFERENCES users(id),
 area text NOT NULL CHECK(length(area) BETWEEN 2 AND 120),
 version integer NOT NULL DEFAULT 0,
 updated_at timestamptz NOT NULL DEFAULT now()
);

-- Insert-only evidence history; the latest entry per task is current.
CREATE TABLE shipment_preparation_entries(
 id uuid PRIMARY KEY,
 shipment_id uuid NOT NULL REFERENCES shipments(id),
 task text NOT NULL CHECK(task IN ('product_inspection','product_photos','serial_numbers','packaging_condition','sealed_parcel_photo','weight_dimensions','shipment_reference','readiness_confirmation')),
 data jsonb NOT NULL DEFAULT '{}'::jsonb,
 upload_ids uuid[] NOT NULL DEFAULT '{}',
 actor_id uuid NOT NULL REFERENCES users(id),
 actor_role text NOT NULL CHECK(actor_role IN ('vendor','admin')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX shipment_preparation_entries_idx ON shipment_preparation_entries(shipment_id,created_at);
CREATE TRIGGER shipment_preparation_entries_insert_only BEFORE UPDATE OR DELETE ON shipment_preparation_entries FOR EACH ROW EXECUTE FUNCTION logistics_insert_only();
