-- Logistics foundation (add-only). Nothing reads or writes these tables unless
-- LOGISTICS_ENABLED=true. Rollback: turn the flag off; the previous Worker
-- version ignores these tables. See docs/runbooks/logistics-rollback.md.

CREATE TABLE logistics_providers(
 id text PRIMARY KEY CHECK(id ~ '^[a-z0-9-]{2,40}$'),
 name text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('external','internal')),
 booking_mode text NOT NULL DEFAULT 'manual' CHECK(booking_mode IN ('manual','api')),
 active boolean NOT NULL DEFAULT false,
 version integer NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);

-- Versioned, insert-only provider terms. Each term carries status
-- proposed | confirmed | fendora_policy; the latest version is current.
CREATE TABLE logistics_provider_terms(
 id uuid PRIMARY KEY,
 provider_id text NOT NULL REFERENCES logistics_providers(id),
 version integer NOT NULL CHECK(version>0),
 terms jsonb NOT NULL,
 note text NOT NULL DEFAULT '',
 created_by uuid REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(provider_id,version)
);

-- Versioned rate cards. Zones are immutable once a card leaves draft; history is kept.
CREATE TABLE logistics_rate_cards(
 id uuid PRIMARY KEY,
 provider_id text NOT NULL REFERENCES logistics_providers(id),
 version integer NOT NULL CHECK(version>0),
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','retired')),
 contract_status text NOT NULL DEFAULT 'proposed' CHECK(contract_status IN ('proposed','confirmed','fendora_policy')),
 zones jsonb NOT NULL,
 note text NOT NULL DEFAULT '',
 created_by uuid REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 activated_by uuid REFERENCES users(id),
 activated_at timestamptz,
 retired_at timestamptz,
 UNIQUE(provider_id,version)
);
CREATE UNIQUE INDEX logistics_rate_cards_one_active ON logistics_rate_cards(provider_id) WHERE status='active';

-- Which provider zone a Fendora delivery area usually falls in (a suggestion; the
-- administrator verifies each route because zone price does not guarantee route cost).
CREATE TABLE logistics_zone_areas(
 provider_id text NOT NULL REFERENCES logistics_providers(id),
 delivery_zone_id uuid NOT NULL REFERENCES delivery_zones(id),
 zone_code text NOT NULL,
 updated_by uuid REFERENCES users(id),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(provider_id,delivery_zone_id)
);

CREATE TABLE logistics_route_overrides(
 id uuid PRIMARY KEY,
 rate_card_id uuid NOT NULL REFERENCES logistics_rate_cards(id),
 origin_area text NOT NULL,
 destination_zone_id uuid NOT NULL REFERENCES delivery_zones(id),
 fee_kobo bigint NOT NULL CHECK(fee_kobo>=0 AND fee_kobo<=9007199254740991),
 reason text NOT NULL,
 active boolean NOT NULL DEFAULT true,
 created_by uuid REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 deactivated_by uuid REFERENCES users(id),
 deactivated_at timestamptz
);
CREATE UNIQUE INDEX logistics_route_overrides_one_active ON logistics_route_overrides(rate_card_id,lower(origin_area),destination_zone_id) WHERE active;

-- One shipment per order (a multi-vendor cart is already one order per item).
CREATE TABLE shipments(
 id uuid PRIMARY KEY,
 order_id uuid NOT NULL UNIQUE REFERENCES order_requests(id),
 provider_id text NOT NULL REFERENCES logistics_providers(id),
 reference text NOT NULL UNIQUE,
 state text NOT NULL CHECK(state IN ('awaiting_vendor_confirmation','awaiting_logistics_quotation','awaiting_logistics_acceptance','ready_for_payment','paid','preparing_parcel','ready_for_pickup','rider_assigned','collected','in_transit','delivered_pending_verification','delivery_verified','delivery_failed','return_requested','returned','incident_under_investigation','cancelled')),
 version integer NOT NULL DEFAULT 0,
 delivery_mode text NOT NULL DEFAULT 'standard' CHECK(delivery_mode IN ('standard','scheduled','surprise')),
 window_start timestamptz,
 window_end timestamptz,
 origin_area text,
 origin_verified_by uuid REFERENCES users(id),
 origin_verified_at timestamptz,
 destination_zone_id uuid REFERENCES delivery_zones(id),
 destination_verified_by uuid REFERENCES users(id),
 destination_verified_at timestamptz,
 declared_value_kobo bigint CHECK(declared_value_kobo>0 AND declared_value_kobo<=9007199254740991),
 declared_value_confirmed_by uuid REFERENCES users(id),
 declared_value_confirmed_at timestamptz,
 liability_terms_version integer,
 weight_grams integer CHECK(weight_grams>0),
 length_mm integer CHECK(length_mm>0),
 width_mm integer CHECK(width_mm>0),
 height_mm integer CHECK(height_mm>0),
 categories text[] NOT NULL DEFAULT '{}',
 risk_class text NOT NULL DEFAULT 'review' CHECK(risk_class IN ('standard','review','blocked')),
 risk_reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
 high_value boolean NOT NULL DEFAULT false,
 risk_approved_by uuid REFERENCES users(id),
 risk_approved_at timestamptz,
 risk_note text,
 provider_approval_reference text,
 insurance_note text,
 accepted_quote_id uuid,
 provider_accepted_at timestamptz,
 provider_accepted_by uuid REFERENCES users(id),
 provider_acceptance_reference text,
 booking_reference text,
 private_rider text,
 booked_at timestamptz,
 collected_at timestamptz,
 delivered_at timestamptz,
 verified_at timestamptz,
 verified_by uuid REFERENCES users(id),
 created_by uuid REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(window_end IS NULL OR window_start IS NULL OR window_end>window_start),
 UNIQUE(provider_id,booking_reference)
);
CREATE INDEX shipments_state_idx ON shipments(state,updated_at);
CREATE INDEX shipments_high_value_idx ON shipments(updated_at) WHERE high_value;

-- Insert-only delivery quotations. Changing an accepted price creates an amendment row.
CREATE TABLE shipment_quotes(
 id uuid PRIMARY KEY,
 shipment_id uuid NOT NULL REFERENCES shipments(id),
 provider_id text NOT NULL REFERENCES logistics_providers(id),
 rate_card_id uuid REFERENCES logistics_rate_cards(id),
 terms_version integer NOT NULL,
 route_override_id uuid REFERENCES logistics_route_overrides(id),
 zone_code text,
 origin_area text NOT NULL,
 destination_zone_id uuid NOT NULL REFERENCES delivery_zones(id),
 breakdown jsonb NOT NULL,
 total_kobo bigint NOT NULL CHECK(total_kobo>=0 AND total_kobo<=9007199254740991),
 provider_cost_kobo bigint NOT NULL CHECK(provider_cost_kobo>=0),
 expires_at timestamptz NOT NULL,
 amends_quote_id uuid REFERENCES shipment_quotes(id),
 amendment_reason text,
 created_by uuid REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(amends_quote_id IS NULL OR length(coalesce(amendment_reason,''))>=5)
);
CREATE INDEX shipment_quotes_shipment_idx ON shipment_quotes(shipment_id,created_at DESC);
ALTER TABLE shipments ADD CONSTRAINT shipments_accepted_quote_fk FOREIGN KEY(accepted_quote_id) REFERENCES shipment_quotes(id);

-- Chain of custody and audit history (insert-only).
CREATE TABLE shipment_events(
 id uuid PRIMARY KEY,
 shipment_id uuid NOT NULL REFERENCES shipments(id),
 shipment_version integer NOT NULL,
 actor_id uuid REFERENCES users(id),
 actor_role text NOT NULL CHECK(actor_role IN ('admin','vendor','system')),
 event_type text NOT NULL,
 from_state text NOT NULL,
 to_state text NOT NULL,
 custodian text CHECK(custodian IN ('vendor','provider','recipient','fendora')),
 note text NOT NULL DEFAULT '',
 evidence_upload_ids uuid[] NOT NULL DEFAULT '{}',
 occurred_at timestamptz NOT NULL DEFAULT now(),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(shipment_id,shipment_version)
);

CREATE FUNCTION logistics_insert_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% rows are insert-only', TG_TABLE_NAME USING ERRCODE = 'P0001';
END $$;
CREATE TRIGGER shipment_quotes_insert_only BEFORE UPDATE OR DELETE ON shipment_quotes FOR EACH ROW EXECUTE FUNCTION logistics_insert_only();
CREATE TRIGGER shipment_events_insert_only BEFORE UPDATE OR DELETE ON shipment_events FOR EACH ROW EXECUTE FUNCTION logistics_insert_only();
CREATE TRIGGER logistics_provider_terms_insert_only BEFORE UPDATE OR DELETE ON logistics_provider_terms FOR EACH ROW EXECUTE FUNCTION logistics_insert_only();

-- Seed: JAM-Forte (inactive, manual booking) with the 10 Dec 2026 proposal, and
-- Fendora's own delivery (inactive). Every JAM-Forte contract value is "proposed".
INSERT INTO logistics_providers(id,name,kind,booking_mode,active) VALUES
 ('jam-forte','JAM-Forte Logistics Co. Ltd','external','manual',false),
 ('fendora-own','Fendora delivery','internal','manual',false);
INSERT INTO logistics_provider_terms(id,provider_id,version,terms,note) VALUES
 ('7f1d2c4e-0a6b-4c1e-9a51-2b7e8c3d1a01','jam-forte',1,'{
  "declaredValueLimitKobo":{"value":10000000,"status":"proposed","note":"Standard declared-value limit."},
  "fallbackCompensationKobo":{"value":2000000,"status":"proposed","note":"Standard fallback compensation limit."},
  "weightLimitGrams":{"value":25000,"status":"proposed"},
  "dimensionLimitInches":{"value":[20,18,23],"status":"proposed"},
  "freeWaitingMinutes":{"value":15,"status":"proposed"},
  "waitingBlockMinutes":{"value":10,"status":"proposed"},
  "waitingBlockFeeKobo":{"value":50000,"status":"proposed"},
  "waitingRounding":{"value":"up","status":"proposed","note":"Rounding not yet agreed: each started block is charged."},
  "cancellationAfterDispatchBps":{"value":5000,"status":"proposed","note":"50% of the delivery fee after rider dispatch."},
  "returnsPricing":{"value":"quoted","status":"proposed"},
  "additionalStopPricing":{"value":"quoted","status":"proposed"},
  "paymentTermDays":{"value":7,"status":"proposed","note":"Seven calendar days, subject to contract."},
  "evidenceRetentionMonths":{"value":6,"status":"proposed","note":"Held longer for active disputes, audits or claims."},
  "marginTiers":{"value":[{"upToGiftKobo":null,"bps":0}],"status":"fendora_policy","note":"Founder (10 Dec): a percentage margin that depends on the gift price. Bands and percentages not set yet."},
  "marginBasis":{"value":"delivery_fee","status":"fendora_policy","note":"Percentage applied to the delivery fee; switch to gift_value if the margin is a share of the gift price."},
  "highValueCeilingKobo":{"value":30000000,"status":"fendora_policy","note":"Recommended pilot ceiling: above this, the provider is not used without founder approval."},
  "taxMode":{"value":"inclusive","status":"fendora_policy","note":"Rates treated as VAT-inclusive until confirmed."},
  "taxRateBps":{"value":750,"status":"fendora_policy","note":"Nigerian VAT 7.5%."},
  "quoteValidityMinutes":{"value":120,"status":"fendora_policy","note":"How long a delivery quote stays valid for acceptance."},
  "reviewCategories":{"value":["fragile","perishable","electronics","high_value"],"status":"fendora_policy"},
  "restrictedCategories":{"value":["restricted","hazardous","cash","documents_of_value"],"status":"fendora_policy"}
 }'::jsonb,'JAM-Forte proposal, 10 Dec 2026. Not contractually confirmed.');
INSERT INTO logistics_rate_cards(id,provider_id,version,status,contract_status,zones,note) VALUES
 ('7f1d2c4e-0a6b-4c1e-9a51-2b7e8c3d1a02','jam-forte',1,'draft','proposed','[
  {"code":"1A","name":"Zone 1A","feeKobo":170000,"areas":["Kubwa","Dutse","Gado Nasko","Byazhin","Arab Road"]},
  {"code":"1B","name":"Zone 1B","feeKobo":300000,"areas":["Ushafa","Bwari Main","Dawaki","Gwarinpa","Kagini"]},
  {"code":"2","name":"Zone 2","feeKobo":400000,"areas":["Wuse","Maitama","Jabi","Utako","Garki","Central Area","Life Camp","Katampe","Jahi","Wuse 2","Wuye"]},
  {"code":"3","name":"Zone 3","feeKobo":600000,"areas":["Lugbe","Apo","Gudu","Karu","Nyanya","Asokoro","Guzape","Dei-Dei"]},
  {"code":"4","name":"Zone 4","feeKobo":700000,"areas":["Kuje","Gwagwalada","Kurudu","Mararaba","Suleja","Airport Road"]}
 ]'::jsonb,'JAM-Forte proposed base rates, 10 Dec 2026. Area lists from the founder, 10 Dec 2026 (zones appear Kubwa-centred; origin not confirmed).');
