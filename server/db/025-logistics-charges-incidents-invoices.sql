-- Logistics PR 5 (add-only): additional charges, incidents and claims, provider invoices.
-- Unused unless LOGISTICS_ENABLED=true. Money rows here are records for reconciliation:
-- nothing in this migration moves money or triggers a refund.

-- Extra charges a provider raises on a shipment (waiting, cancellation after dispatch, etc.).
-- Who pays is chosen per charge when it is approved (Fendora policy still to be decided).
CREATE TABLE shipment_charges(
 id uuid PRIMARY KEY,
 shipment_id uuid NOT NULL REFERENCES shipments(id),
 provider_id text NOT NULL REFERENCES logistics_providers(id),
 kind text NOT NULL CHECK(kind IN ('waiting','cancellation','return','redelivery','additional_stop','other')),
 amount_kobo bigint NOT NULL CHECK(amount_kobo >= 0),
 basis jsonb NOT NULL DEFAULT '{}'::jsonb,           -- how the amount was worked out (minutes, rate, terms version)
 dedupe_key text NOT NULL CHECK(length(dedupe_key) BETWEEN 3 AND 200),
 provider_reference text,
 reason text NOT NULL CHECK(length(reason) BETWEEN 5 AND 1000),
 evidence_upload_ids uuid[] NOT NULL DEFAULT '{}',
 status text NOT NULL DEFAULT 'proposed' CHECK(status IN ('proposed','approved','rejected')),
 payer text CHECK(payer IN ('fendora','customer','vendor','provider')),
 decision_note text,
 created_by uuid NOT NULL REFERENCES users(id),
 decided_by uuid REFERENCES users(id),
 decided_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(shipment_id, kind, dedupe_key),
 CHECK(status <> 'approved' OR payer IS NOT NULL)
);
CREATE INDEX shipment_charges_shipment_idx ON shipment_charges(shipment_id);

-- Incidents (damage, loss, delay...) and their money trail, kept as three separate ledgers.
CREATE TABLE logistics_incidents(
 id uuid PRIMARY KEY,
 shipment_id uuid NOT NULL REFERENCES shipments(id),
 kind text NOT NULL CHECK(kind IN ('damage','loss','delay','wrong_item','theft','rider_conduct','other')),
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved','closed')),
 description text NOT NULL CHECK(length(description) BETWEEN 10 AND 2000),
 evidence_upload_ids uuid[] NOT NULL DEFAULT '{}',
 claim_ceiling_kobo bigint,                          -- provider liability ceiling at opening (declared value / fallback)
 resolution text,
 version integer NOT NULL DEFAULT 0,
 opened_by uuid NOT NULL REFERENCES users(id),
 resolved_by uuid REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 resolved_at timestamptz
);
CREATE INDEX logistics_incidents_shipment_idx ON logistics_incidents(shipment_id);
CREATE TABLE logistics_incident_entries(
 id uuid PRIMARY KEY,
 incident_id uuid NOT NULL REFERENCES logistics_incidents(id),
 ledger text NOT NULL CHECK(ledger IN ('customer_refund','provider_claim','vendor_recovery')),
 entry text NOT NULL CHECK(entry IN ('expected','received','paid','written_off')),
 amount_kobo bigint NOT NULL CHECK(amount_kobo > 0),
 reference text,
 note text NOT NULL CHECK(length(note) BETWEEN 5 AND 1000),
 created_by uuid NOT NULL REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX logistics_incident_entries_idx ON logistics_incident_entries(incident_id, created_at);
CREATE TRIGGER logistics_incident_entries_insert_only BEFORE UPDATE OR DELETE ON logistics_incident_entries FOR EACH ROW EXECUTE FUNCTION logistics_insert_only();

-- Provider invoices and their lines, reconciled against shipments and approved charges.
CREATE TABLE provider_invoices(
 id uuid PRIMARY KEY,
 provider_id text NOT NULL REFERENCES logistics_providers(id),
 invoice_number text NOT NULL CHECK(length(invoice_number) BETWEEN 1 AND 100),
 period_start date NOT NULL,
 period_end date NOT NULL CHECK(period_end >= period_start),
 total_kobo bigint NOT NULL CHECK(total_kobo >= 0),
 received_on date NOT NULL,
 due_on date NOT NULL,
 status text NOT NULL DEFAULT 'received' CHECK(status IN ('received','reconciled','disputed','paid')),
 status_note text,
 payment_reference text,
 paid_on date,
 version integer NOT NULL DEFAULT 0,
 created_by uuid NOT NULL REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(provider_id, invoice_number)
);
CREATE TABLE provider_invoice_lines(
 id uuid PRIMARY KEY,
 invoice_id uuid NOT NULL REFERENCES provider_invoices(id),
 booking_reference text,
 shipment_id uuid REFERENCES shipments(id),
 charge_id uuid REFERENCES shipment_charges(id),
 amount_kobo bigint NOT NULL CHECK(amount_kobo >= 0),
 description text NOT NULL CHECK(length(description) BETWEEN 2 AND 300),
 created_by uuid NOT NULL REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX provider_invoice_lines_invoice_idx ON provider_invoice_lines(invoice_id);
CREATE INDEX provider_invoice_lines_shipment_idx ON provider_invoice_lines(shipment_id);
CREATE TRIGGER provider_invoice_lines_insert_only BEFORE UPDATE OR DELETE ON provider_invoice_lines FOR EACH ROW EXECUTE FUNCTION logistics_insert_only();
