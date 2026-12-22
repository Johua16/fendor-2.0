-- 031: provider API integration (JAM-Forte first). Add-only: new tables and nullable columns.
-- Nothing here books a courier: API bookings also need LOGISTICS_API_BOOKINGS=true and an
-- unpaused provider API row. Rollback: leave in place (unused) or drop the four new tables
-- and the added shipment columns after a snapshot.

-- One row per provider that has an API adapter. API keys are never stored here: they are
-- Worker secrets named by the adapter (see docs/handoffs/jamforte-integration.md).
CREATE TABLE logistics_provider_api(
 provider_id text PRIMARY KEY REFERENCES logistics_providers(id),
 adapter text NOT NULL CHECK(adapter IN ('jamforte','gocaby','gig')),
 environment text NOT NULL DEFAULT 'sandbox' CHECK(environment IN ('sandbox','live')),
 -- Kill switch: paused stops NEW bookings only; webhooks and monitoring carry on.
 bookings_paused boolean NOT NULL DEFAULT true,
 paused_reason text,
 -- Last account check (GET pricing / billing / notification settings), redacted of credentials.
 checked_at timestamptz,
 billing_mode text,
 dispatch_suspended boolean,
 receiver_notifications jsonb,
 account_snapshot jsonb,
 -- Webhook registered from admin: Fendora generates the signing secret and keeps it sealed
 -- with OUTBOX_KEY (a JAMFORTE_WEBHOOK_SECRET Worker secret, if set, takes precedence).
 webhook_url text,
 webhook_secret_sealed text,
 webhook_registered_at timestamptz,
 version integer NOT NULL DEFAULT 0,
 updated_by uuid REFERENCES users(id),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(bookings_paused OR paused_reason IS NULL OR length(paused_reason)>0)
);
INSERT INTO logistics_provider_api(provider_id,adapter,environment,bookings_paused,paused_reason)
SELECT 'jam-forte','jamforte','sandbox',true,'Not activated yet' WHERE EXISTS(SELECT 1 FROM logistics_providers WHERE id='jam-forte');

ALTER TABLE shipments ADD COLUMN provider_order_id text;
ALTER TABLE shipments ADD COLUMN tracking_number text;
ALTER TABLE shipments ADD COLUMN provider_status text;
ALTER TABLE shipments ADD COLUMN provider_payment_status text;
ALTER TABLE shipments ADD COLUMN provider_status_at timestamptz;
ALTER TABLE shipments ADD COLUMN provider_delivered_at timestamptz;
-- Coordinates entered by an admin when the route is checked (the provider prices by distance).
ALTER TABLE shipments ADD COLUMN pickup_point jsonb;
ALTER TABLE shipments ADD COLUMN delivery_point jsonb;
CREATE UNIQUE INDEX shipments_provider_order_idx ON shipments(provider_id,provider_order_id) WHERE provider_order_id IS NOT NULL;
CREATE UNIQUE INDEX shipments_tracking_idx ON shipments(provider_id,tracking_number) WHERE tracking_number IS NOT NULL;

-- Every API booking attempt. At most one attempt per shipment may be pending, uncertain or
-- confirmed: a second request is refused until an admin resolves the first. "uncertain" means the
-- request may have reached the provider (timeout, network error, 5xx, unreadable reply).
CREATE TABLE shipment_api_bookings(
 id uuid PRIMARY KEY,
 shipment_id uuid NOT NULL REFERENCES shipments(id),
 provider_id text NOT NULL REFERENCES logistics_providers(id),
 environment text NOT NULL CHECK(environment IN ('sandbox','live')),
 status text NOT NULL CHECK(status IN ('pending','confirmed','uncertain','failed','not_created')),
 request_digest text NOT NULL,
 quoted_fee_kobo bigint CHECK(quoted_fee_kobo>=0),
 provider_order_id text,
 tracking_number text,
 payment_status text,
 http_status integer,
 error_code text,
 response_excerpt jsonb,
 requested_by uuid REFERENCES users(id),
 resolved_by uuid REFERENCES users(id),
 resolution_note text,
 created_at timestamptz NOT NULL DEFAULT now(),
 resolved_at timestamptz,
 CHECK(status<>'confirmed' OR provider_order_id IS NOT NULL OR tracking_number IS NOT NULL),
 CHECK(status NOT IN ('not_created') OR length(coalesce(resolution_note,''))>=5)
);
CREATE UNIQUE INDEX shipment_api_bookings_open_idx ON shipment_api_bookings(shipment_id) WHERE status IN ('pending','uncertain','confirmed');
CREATE INDEX shipment_api_bookings_status_idx ON shipment_api_bookings(status,created_at) WHERE status IN ('pending','uncertain');

-- Signed provider webhooks, stored before processing (raw body kept for re-verification and
-- reprocessing, sealed). dedupe_key = provider event id when one is sent, else SHA-256 of the raw body.
CREATE TABLE logistics_webhook_events(
 id uuid PRIMARY KEY,
 provider_id text NOT NULL REFERENCES logistics_providers(id),
 dedupe_key text NOT NULL,
 event_type text NOT NULL,
 provider_order_id text,
 tracking_number text,
 shipment_id uuid REFERENCES shipments(id),
 event_at timestamptz,
 sealed_body text NOT NULL, -- raw body sealed with OUTBOX_KEY (may hold recipient details)
 outcome text NOT NULL DEFAULT 'received' CHECK(outcome IN ('received','applied','ignored_stale','ignored_duplicate_state','unmatched','billing_recorded','failed')),
 detail text,
 attempts integer NOT NULL DEFAULT 0,
 received_at timestamptz NOT NULL DEFAULT now(),
 processed_at timestamptz,
 UNIQUE(provider_id,dedupe_key)
);
CREATE INDEX logistics_webhook_events_shipment_idx ON logistics_webhook_events(shipment_id,received_at DESC);
CREATE INDEX logistics_webhook_events_outcome_idx ON logistics_webhook_events(outcome,received_at DESC);
