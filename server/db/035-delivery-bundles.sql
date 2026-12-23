-- Multi-vendor gift bundles ("deliver together"): several orders of one customer, going to one recipient,
-- collected by one courier trip. Additive only. Nothing uses these tables unless LOGISTICS_BUNDLES=true.
-- A bundle never invents a price: it is quoted either from the courier's own multi-stop estimate or from
-- a price the courier confirmed in writing (reference recorded). Each order keeps its own payment; the
-- combined fee is split across the orders and the trip is booked only when every order is paid.
-- Rollback: leave in place (the previous Worker ignores it). GIG Logistics is added inactive, manual.
CREATE TABLE delivery_bundles(
 id uuid PRIMARY KEY,
 reference text NOT NULL UNIQUE CHECK(reference ~ '^FDB-[0-9A-F]{8}$'),
 customer_id uuid NOT NULL REFERENCES users(id),
 state text NOT NULL DEFAULT 'awaiting_quote' CHECK(state IN ('awaiting_quote','quoted','booked','split','cancelled')),
 provider_id text REFERENCES logistics_providers(id),
 lead_shipment_id uuid REFERENCES shipments(id),
 quote_source text CHECK(quote_source IN ('provider_estimate','provider_confirmed')),
 quote_reference text,
 total_kobo bigint CHECK(total_kobo >= 0 AND total_kobo <= 9007199254740991),
 provider_cost_kobo bigint CHECK(provider_cost_kobo >= 0 AND provider_cost_kobo <= 9007199254740991),
 separate_kobo bigint CHECK(separate_kobo >= 0),
 duration_minutes integer,
 pickup_order jsonb NOT NULL DEFAULT '[]'::jsonb,
 quoted_by uuid REFERENCES users(id),
 quoted_at timestamptz,
 expires_at timestamptz,
 closed_reason text,
 version integer NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(state <> 'quoted' OR (provider_id IS NOT NULL AND total_kobo IS NOT NULL AND provider_cost_kobo IS NOT NULL AND expires_at IS NOT NULL AND quoted_at IS NOT NULL))
);
CREATE INDEX delivery_bundles_state_idx ON delivery_bundles(state,updated_at);
CREATE INDEX delivery_bundles_customer_idx ON delivery_bundles(customer_id,created_at DESC);
CREATE TABLE delivery_bundle_members(
 bundle_id uuid NOT NULL REFERENCES delivery_bundles(id),
 order_id uuid NOT NULL REFERENCES order_requests(id),
 active boolean NOT NULL DEFAULT true,
 share_kobo bigint CHECK(share_kobo >= 0),
 cost_share_kobo bigint CHECK(cost_share_kobo >= 0),
 added_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(bundle_id,order_id)
);
-- An order is in at most one live bundle.
CREATE UNIQUE INDEX delivery_bundle_members_active_idx ON delivery_bundle_members(order_id) WHERE active;
ALTER TABLE shipments ADD COLUMN bundle_id uuid REFERENCES delivery_bundles(id);
CREATE INDEX shipments_bundle_idx ON shipments(bundle_id) WHERE bundle_id IS NOT NULL;

INSERT INTO logistics_providers(id,name,kind,booking_mode,active) VALUES('gig','GIG Logistics','external','manual',false) ON CONFLICT(id) DO NOTHING;
