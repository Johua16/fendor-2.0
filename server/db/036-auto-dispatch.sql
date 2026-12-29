-- Automatic delivery (LOGISTICS_AUTO_DISPATCH, off by default). Add-only, plus one relaxed NOT NULL.
-- Rollback: leave in place; the previous Worker ignores the new columns and always writes created_by.

-- The vendor's exact pickup pin, sealed like the pickup address.
ALTER TABLE vendor_pickup_areas ADD COLUMN private_point text;
-- Fendora's own worker can compare couriers; then no person made the comparison.
ALTER TABLE shipment_provider_comparisons ALTER COLUMN created_by DROP NOT NULL;
-- What automatic booking did with this shipment. NULL = not tried yet.
ALTER TABLE shipments ADD COLUMN auto_dispatch text CHECK(auto_dispatch IN ('working','booked','needs_admin'));
ALTER TABLE shipments ADD COLUMN auto_dispatch_at timestamptz;
ALTER TABLE shipments ADD COLUMN auto_dispatch_attempts integer NOT NULL DEFAULT 0;
ALTER TABLE shipments ADD COLUMN auto_dispatch_note text;
CREATE INDEX shipments_auto_dispatch_idx ON shipments(updated_at) WHERE state='ready_for_pickup' AND booking_reference IS NULL;
