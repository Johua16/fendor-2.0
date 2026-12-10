-- 024: delivery confirmation codes for logistics shipments (add-only, logistics PR 4).
-- The code is generated when a rider is assigned, sealed with OUTBOX_KEY, and shown only to the
-- customer who placed the order. Admins never see it: they type the code the rider reports.
ALTER TABLE shipments ADD COLUMN delivery_code text;
ALTER TABLE shipments ADD COLUMN delivery_code_issued_at timestamptz;
ALTER TABLE shipments ADD COLUMN delivery_code_attempts integer NOT NULL DEFAULT 0 CHECK(delivery_code_attempts>=0);
ALTER TABLE shipments ADD COLUMN delivery_code_verified_at timestamptz;
