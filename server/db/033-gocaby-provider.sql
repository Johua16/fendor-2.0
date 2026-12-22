-- 033: GoCaby ("GoApp") as a second courier, provider comparison and booking cancellation.
-- Additive: new tables, nullable columns, two widened CHECKs and seed rows. Nothing becomes active:
-- GoCaby is seeded inactive, sandbox and paused. Rollback: leave in place; the previous Worker
-- ignores all of it.

-- An API booking can now be cancelled, which frees the shipment for one new booking.
ALTER TABLE shipment_api_bookings DROP CONSTRAINT shipment_api_bookings_status_check;
ALTER TABLE shipment_api_bookings ADD CONSTRAINT shipment_api_bookings_status_check CHECK(status IN ('pending','confirmed','uncertain','failed','not_created','cancelled'));

-- What GoCaby's API cannot tell us, recorded by an admin before live bookings:
-- {billing|coverage|liability|recipient_messages|controlled_test: {at, by, note}}.
ALTER TABLE logistics_provider_api ADD COLUMN readiness jsonb NOT NULL DEFAULT '{}'::jsonb;

-- The courier's own handover PIN, sealed with OUTBOX_KEY. Shown only to the customer.
ALTER TABLE shipments ADD COLUMN provider_pin_sealed text;
-- Last time the courier was asked for this shipment's status (paces the background sync).
ALTER TABLE shipments ADD COLUMN provider_checked_at timestamptz;

-- Provider comparisons for a shipment: every offer as it was seen, the recommendation, and the
-- administrator's choice (with a reason when it differs).
CREATE TABLE shipment_provider_comparisons(
 id uuid PRIMARY KEY,
 shipment_id uuid NOT NULL REFERENCES shipments(id),
 offers jsonb NOT NULL,
 recommended_provider_id text REFERENCES logistics_providers(id),
 created_by uuid NOT NULL REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 selected_provider_id text REFERENCES logistics_providers(id),
 selected_by uuid REFERENCES users(id),
 selected_at timestamptz,
 selection_reason text,
 CHECK((selected_provider_id IS NULL)=(selected_at IS NULL)),
 CHECK(selected_provider_id IS NULL OR selected_provider_id=recommended_provider_id OR length(coalesce(selection_reason,''))>=10)
);
CREATE INDEX shipment_provider_comparisons_idx ON shipment_provider_comparisons(shipment_id,created_at DESC);

INSERT INTO logistics_providers(id,name,kind,booking_mode,active) VALUES('gocaby','GoCaby','external','manual',false) ON CONFLICT(id) DO NOTHING;
-- GoCaby's guide states no commercial terms. These are cautious placeholders, all "proposed", so
-- accepting a quote needs a recorded override until they are agreed.
INSERT INTO logistics_provider_terms(id,provider_id,version,terms,note)
SELECT '9c0a5b7e-33d1-4f0e-8a44-6b1f0c2d3301','gocaby',1,'{
  "declaredValueLimitKobo":{"value":2000000,"status":"proposed","note":"Not stated by GoCaby. Placeholder: anything above needs their written approval."},
  "fallbackCompensationKobo":{"value":0,"status":"proposed","note":"GoCaby states no compensation for loss or damage."},
  "weightLimitGrams":{"value":10000,"status":"proposed","note":"Not stated by GoCaby. Placeholder for a motorbike."},
  "dimensionLimitInches":{"value":[16,16,16],"status":"proposed","note":"Not stated by GoCaby. Placeholder for a motorbike box."},
  "freeWaitingMinutes":{"value":0,"status":"proposed","note":"Not stated by GoCaby."},
  "waitingBlockMinutes":{"value":10,"status":"proposed","note":"Not stated by GoCaby."},
  "waitingBlockFeeKobo":{"value":0,"status":"proposed","note":"Not stated by GoCaby."},
  "waitingRounding":{"value":"up","status":"proposed"},
  "cancellationAfterDispatchBps":{"value":10000,"status":"proposed","note":"Not stated by GoCaby; their API cannot cancel once a rider is assigned. Assume the full fee."},
  "returnsPricing":{"value":"quoted","status":"proposed"},
  "additionalStopPricing":{"value":"quoted","status":"proposed"},
  "paymentTermDays":{"value":0,"status":"proposed","note":"Billing arrangement not stated by GoCaby."},
  "evidenceRetentionMonths":{"value":6,"status":"proposed"},
  "marginTiers":{"value":[{"upToGiftKobo":null,"bps":0}],"status":"fendora_policy"},
  "marginBasis":{"value":"delivery_fee","status":"fendora_policy"},
  "highValueCeilingKobo":{"value":30000000,"status":"fendora_policy"},
  "taxMode":{"value":"inclusive","status":"fendora_policy","note":"Estimates treated as VAT-inclusive until confirmed."},
  "taxRateBps":{"value":750,"status":"fendora_policy","note":"Nigerian VAT 7.5%."},
  "quoteValidityMinutes":{"value":30,"status":"fendora_policy","note":"Estimates are live prices and may change."},
  "reviewCategories":{"value":["fragile","perishable","electronics","high_value"],"status":"fendora_policy"},
  "restrictedCategories":{"value":["restricted","hazardous","cash","documents_of_value"],"status":"fendora_policy"}
 }'::jsonb,'Placeholders, 22 Dec 2026. GoCaby has not agreed any of these.'
WHERE NOT EXISTS(SELECT 1 FROM logistics_provider_terms WHERE provider_id='gocaby');
INSERT INTO logistics_provider_api(provider_id,adapter,environment,bookings_paused,paused_reason) VALUES('gocaby','gocaby','sandbox',true,'Not activated yet') ON CONFLICT(provider_id) DO NOTHING;
