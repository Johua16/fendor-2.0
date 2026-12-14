-- 027: vendor commissions, earnings ledger and delivery-verified payouts (add-only).
-- Founder directive 14 Dec 2026: customers pay when an order is confirmed; vendors are paid only
-- after the gift is delivered AND that delivery is independently verified. Nothing in this
-- migration moves money, publishes legal terms or changes any existing row. Every payout switch
-- is an environment flag that is off by default (see docs/payouts/runbook.md).

CREATE FUNCTION payout_insert_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END $$;

-- Ledger start (key ledger_started_at): written the first time the app runs with
-- PAYOUT_LEDGER_ENABLED=true, not when this migration is applied. Orders paid before that moment
-- (including any paid while the ledger switch was off, which may already have been settled with the
-- vendor by hand) stay outside the ledger and are never paid out by it.
CREATE TABLE payout_settings(key text PRIMARY KEY, value text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());

-- Versioned commission rules. Tiers and basis never change once written; only status moves.
CREATE TABLE commission_schedules(
 id uuid PRIMARY KEY,
 version integer NOT NULL UNIQUE CHECK(version>0),
 tiers jsonb NOT NULL,
 basis jsonb NOT NULL,
 status text NOT NULL CHECK(status IN ('draft','active','retired')),
 approval text NOT NULL CHECK(approval IN ('founder_directive','approved','proposed')),
 effective_from timestamptz NOT NULL,
 note text NOT NULL,
 created_by uuid REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX commission_schedules_one_active ON commission_schedules((true)) WHERE status='active';
CREATE FUNCTION commission_schedule_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' OR NEW.tiers<>OLD.tiers OR NEW.basis<>OLD.basis OR NEW.version<>OLD.version OR NEW.id<>OLD.id THEN
    RAISE EXCEPTION 'commission schedule % is frozen; publish a new version', OLD.version;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER commission_schedules_frozen BEFORE UPDATE OR DELETE ON commission_schedules FOR EACH ROW EXECUTE FUNCTION commission_schedule_frozen();
INSERT INTO commission_schedules(id,version,tiers,basis,status,approval,effective_from,note) VALUES(
 '7c0d2b1e-6f4a-4c11-9a51-0000000000a1',1,
 '[{"minUnitKobo":100000,"maxUnitKobo":10000000,"rateBps":1000},{"minUnitKobo":10000001,"maxUnitKobo":null,"rateBps":300}]',
 '{"tierBy":"unit_price","rounding":"half_up_per_unit_kobo","commissionable":"final_agreed_product_price","excluded":["packaging","delivery","taxes","separately_itemised_charges"],"vendorFundedDiscounts":"reduce_commission_base","fendoraFundedDiscounts":"fendora_pays_subsidy_commission_on_agreed_price","processingFees":"borne_by_fendora","belowMinimum":"hold_until_founder_decides"}',
 'active','founder_directive',now(),
 'Founder directive 14 Dec 2026: 10% for products from N1,000 to N100,000 inclusive; 3% above N100,000. Below N1,000 needs a founder decision.');

-- Vendor Marketplace Agreement versions. A version is a draft until an administrator publishes it
-- after legal review; vendors can only accept a published version. The body hash is what they accept.
CREATE TABLE vendor_agreement_versions(
 id uuid PRIMARY KEY,
 version integer NOT NULL UNIQUE CHECK(version>0),
 title text NOT NULL,
 body text NOT NULL,
 body_sha256 text NOT NULL CHECK(body_sha256 ~ '^[0-9a-f]{64}$'),
 commission_schedule_id uuid NOT NULL REFERENCES commission_schedules(id),
 status text NOT NULL DEFAULT 'published' CHECK(status IN ('published','retired')),
 notice_days integer NOT NULL DEFAULT 0 CHECK(notice_days>=0),
 legal_review_reference text NOT NULL,
 published_by uuid NOT NULL REFERENCES users(id),
 published_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION agreement_version_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' OR NEW.body<>OLD.body OR NEW.body_sha256<>OLD.body_sha256 OR NEW.version<>OLD.version OR NEW.commission_schedule_id<>OLD.commission_schedule_id THEN
    RAISE EXCEPTION 'agreement version % is frozen', OLD.version;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER vendor_agreement_versions_frozen BEFORE UPDATE OR DELETE ON vendor_agreement_versions FOR EACH ROW EXECUTE FUNCTION agreement_version_frozen();
CREATE TABLE vendor_agreement_acceptances(
 id uuid PRIMARY KEY,
 vendor_id uuid NOT NULL REFERENCES users(id),
 agreement_id uuid NOT NULL REFERENCES vendor_agreement_versions(id),
 agreement_version integer NOT NULL,
 body_sha256 text NOT NULL,
 commission_schedule_version integer NOT NULL,
 accepted_name text NOT NULL,
 business_name text NOT NULL,
 ip_address text,
 user_agent text,
 accepted_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(vendor_id,agreement_id)
);
CREATE TRIGGER vendor_agreement_acceptances_insert_only BEFORE UPDATE OR DELETE ON vendor_agreement_acceptances FOR EACH ROW EXECUTE FUNCTION payout_insert_only();

-- Payout bank accounts. The account number is sealed with OUTBOX_KEY; only its last four digits are
-- ever shown. A new account supersedes the old one and pauses payouts until it is verified.
CREATE TABLE vendor_payout_accounts(
 id uuid PRIMARY KEY,
 vendor_id uuid NOT NULL REFERENCES users(id),
 bank_code text NOT NULL CHECK(bank_code ~ '^[0-9A-Za-z]{2,12}$'),
 bank_name text NOT NULL,
 account_last4 text NOT NULL CHECK(account_last4 ~ '^[0-9]{4}$'),
 account_number_sealed text NOT NULL,
 account_fingerprint text NOT NULL CHECK(account_fingerprint ~ '^[0-9a-f]{64}$'),
 account_name_given text NOT NULL,
 resolved_account_name text,
 resolved_at timestamptz,
 name_matches boolean,
 status text NOT NULL DEFAULT 'pending_verification' CHECK(status IN ('pending_verification','verified','rejected','superseded')),
 ownership_check text CHECK(ownership_check IN ('name_match','documented_exception')),
 identity_checked boolean NOT NULL DEFAULT false,
 reviewed_by uuid REFERENCES users(id),
 reviewed_at timestamptz,
 review_note text,
 provider_recipient_code text,
 version integer NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(status<>'verified' OR (reviewed_by IS NOT NULL AND identity_checked AND ownership_check IS NOT NULL AND reviewed_by<>vendor_id))
);
CREATE UNIQUE INDEX vendor_payout_accounts_current ON vendor_payout_accounts(vendor_id) WHERE status IN ('pending_verification','verified');
CREATE INDEX vendor_payout_accounts_fingerprint_idx ON vendor_payout_accounts(account_fingerprint);

-- Manual delivery verification, used only when the order has no logistics shipment (or logistics is
-- switched off). A rider's or vendor's report is never enough on its own.
CREATE TABLE delivery_verifications(
 id uuid PRIMARY KEY,
 order_id uuid NOT NULL UNIQUE REFERENCES order_requests(id),
 method text NOT NULL CHECK(method IN ('recipient_signature','recipient_confirmed_by_call','customer_confirmed','documented_exception')),
 evidence_upload_ids uuid[] NOT NULL CHECK(cardinality(evidence_upload_ids)>=1),
 verified_by uuid NOT NULL REFERENCES users(id),
 note text NOT NULL CHECK(char_length(note) BETWEEN 10 AND 1000),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER delivery_verifications_insert_only BEFORE UPDATE OR DELETE ON delivery_verifications FOR EACH ROW EXECUTE FUNCTION payout_insert_only();

-- One earnings record per paid order (orders are one product line each). The commission snapshot is
-- frozen at payment verification; later adjustments are separate ledger journals.
CREATE TABLE vendor_earnings(
 id uuid PRIMARY KEY,
 order_id uuid NOT NULL UNIQUE REFERENCES order_requests(id),
 vendor_id uuid NOT NULL REFERENCES users(id),
 commission_schedule_id uuid NOT NULL REFERENCES commission_schedules(id),
 commission_schedule_version integer NOT NULL,
 quote_id uuid REFERENCES order_quotes(id),
 quantity integer NOT NULL CHECK(quantity>0),
 customer_paid_kobo bigint NOT NULL CHECK(customer_paid_kobo>0),
 customer_product_paid_kobo bigint NOT NULL CHECK(customer_product_paid_kobo>0),
 vendor_funded_discount_kobo bigint NOT NULL DEFAULT 0 CHECK(vendor_funded_discount_kobo>=0),
 fendora_funded_discount_kobo bigint NOT NULL DEFAULT 0 CHECK(fendora_funded_discount_kobo>=0),
 commission_base_kobo bigint NOT NULL CHECK(commission_base_kobo>0),
 commission_kobo bigint NOT NULL CHECK(commission_kobo>=0),
 vendor_earnings_kobo bigint NOT NULL CHECK(vendor_earnings_kobo>=0),
 packaging_kobo bigint NOT NULL DEFAULT 0 CHECK(packaging_kobo>=0),
 delivery_kobo bigint NOT NULL DEFAULT 0 CHECK(delivery_kobo>=0),
 breakdown jsonb NOT NULL,
 calculation_status text NOT NULL CHECK(calculation_status IN ('ok','rate_undecided')),
 is_test boolean NOT NULL DEFAULT false,
 payment_verified_at timestamptz NOT NULL,
 state text NOT NULL CHECK(state IN ('earnings_pending','delivery_verified','payout_eligible','payout_processing','payout_paid','payout_on_hold','payout_failed','payout_reversed','order_cancelled','refund_pending','disputed')),
 hold_reasons jsonb NOT NULL DEFAULT '[]',
 adjustments_kobo bigint NOT NULL DEFAULT 0,
 refunds_allocated_kobo bigint NOT NULL DEFAULT 0 CHECK(refunds_allocated_kobo>=0),
 excess_refunds_kobo bigint NOT NULL DEFAULT 0 CHECK(excess_refunds_kobo>=0),
 vendor_borne_refunds_kobo bigint NOT NULL DEFAULT 0 CHECK(vendor_borne_refunds_kobo>=0),
 payout_block text CHECK(payout_block IN ('failed','reversed')),
 delivery_verified_at timestamptz,
 delivery_evidence text,
 eligible_at timestamptz,
 paid_at timestamptz,
 version integer NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(commission_kobo+vendor_earnings_kobo=commission_base_kobo),
 CHECK(customer_product_paid_kobo+fendora_funded_discount_kobo=commission_base_kobo)
);
CREATE INDEX vendor_earnings_vendor_idx ON vendor_earnings(vendor_id,state);
CREATE INDEX vendor_earnings_state_idx ON vendor_earnings(state,updated_at);
CREATE FUNCTION vendor_earnings_snapshot_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.commission_kobo<>OLD.commission_kobo OR NEW.vendor_earnings_kobo<>OLD.vendor_earnings_kobo OR NEW.commission_base_kobo<>OLD.commission_base_kobo
     OR NEW.commission_schedule_id<>OLD.commission_schedule_id OR NEW.order_id<>OLD.order_id OR NEW.vendor_id<>OLD.vendor_id OR NEW.breakdown<>OLD.breakdown THEN
    RAISE EXCEPTION 'the commission snapshot of earning % is frozen; post an adjustment instead', OLD.id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER vendor_earnings_snapshot_frozen BEFORE UPDATE ON vendor_earnings FOR EACH ROW EXECUTE FUNCTION vendor_earnings_snapshot_frozen();
CREATE TRIGGER vendor_earnings_no_delete BEFORE DELETE ON vendor_earnings FOR EACH ROW EXECUTE FUNCTION payout_insert_only();

CREATE TABLE vendor_earning_events(
 id uuid PRIMARY KEY,
 earning_id uuid NOT NULL REFERENCES vendor_earnings(id),
 from_state text,
 to_state text NOT NULL,
 actor_id uuid REFERENCES users(id),
 event_type text NOT NULL,
 reason text NOT NULL DEFAULT '',
 details jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX vendor_earning_events_earning_idx ON vendor_earning_events(earning_id,created_at);
CREATE TRIGGER vendor_earning_events_insert_only BEFORE UPDATE OR DELETE ON vendor_earning_events FOR EACH ROW EXECUTE FUNCTION payout_insert_only();

-- Holds: disputes, chargebacks, fraud reviews and manual holds. Opening is a row; release fills the release columns once.
CREATE TABLE earning_holds(
 id uuid PRIMARY KEY,
 earning_id uuid NOT NULL REFERENCES vendor_earnings(id),
 kind text NOT NULL CHECK(kind IN ('dispute','chargeback','fraud','manual')),
 reason text NOT NULL CHECK(char_length(reason) BETWEEN 5 AND 1000),
 provider_reference text,
 opened_by uuid REFERENCES users(id),
 opened_at timestamptz NOT NULL DEFAULT now(),
 released_by uuid REFERENCES users(id),
 released_at timestamptz,
 release_note text,
 CHECK((released_at IS NULL)=(release_note IS NULL))
);
CREATE INDEX earning_holds_open_idx ON earning_holds(earning_id) WHERE released_at IS NULL;
CREATE UNIQUE INDEX earning_holds_provider_ref ON earning_holds(kind,provider_reference) WHERE provider_reference IS NOT NULL;

-- Disclosed balance adjustments after a payout (e.g. a refund the vendor must bear). Never a silent
-- bank debit: an open recovery is shown on the vendor statement and can only be netted against a
-- later payout, or waived.
CREATE TABLE vendor_balance_adjustments(
 id uuid PRIMARY KEY,
 vendor_id uuid NOT NULL REFERENCES users(id),
 earning_id uuid NOT NULL REFERENCES vendor_earnings(id),
 amount_kobo bigint NOT NULL CHECK(amount_kobo<0),
 reason text NOT NULL,
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','offset','waived')),
 offset_payout_id uuid,
 created_by uuid NOT NULL REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 closed_by uuid REFERENCES users(id),
 closed_at timestamptz
);
CREATE INDEX vendor_balance_adjustments_open_idx ON vendor_balance_adjustments(vendor_id) WHERE status='open';

-- Double-entry ledger. A journal's lines must sum to zero (checked at commit). Journals and lines are
-- append-only; a correction is a new journal. Idempotency keys stop duplicate postings.
CREATE TABLE ledger_journals(
 id uuid PRIMARY KEY,
 idempotency_key text NOT NULL UNIQUE,
 kind text NOT NULL,
 earning_id uuid REFERENCES vendor_earnings(id),
 payout_id uuid,
 order_id uuid REFERENCES order_requests(id),
 vendor_id uuid REFERENCES users(id),
 memo text NOT NULL,
 created_by uuid REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ledger_journals_earning_idx ON ledger_journals(earning_id);
CREATE INDEX ledger_journals_vendor_idx ON ledger_journals(vendor_id,created_at);
CREATE TABLE ledger_lines(
 id uuid PRIMARY KEY,
 journal_id uuid NOT NULL REFERENCES ledger_journals(id),
 account text NOT NULL CHECK(account IN ('customer_receipts','vendor_payable','commission_revenue','promo_subsidy_expense','fulfilment_revenue','payouts_in_transit','payout_bank','refunds_paid','fendora_loss','vendor_recovery_receivable')),
 vendor_id uuid REFERENCES users(id),
 amount_kobo bigint NOT NULL CHECK(amount_kobo<>0)
);
CREATE INDEX ledger_lines_journal_idx ON ledger_lines(journal_id);
CREATE INDEX ledger_lines_account_idx ON ledger_lines(account,vendor_id);
CREATE TRIGGER ledger_journals_insert_only BEFORE UPDATE OR DELETE ON ledger_journals FOR EACH ROW EXECUTE FUNCTION payout_insert_only();
CREATE TRIGGER ledger_lines_insert_only BEFORE UPDATE OR DELETE ON ledger_lines FOR EACH ROW EXECUTE FUNCTION payout_insert_only();
CREATE FUNCTION ledger_journal_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT coalesce(sum(amount_kobo),0) FROM ledger_lines WHERE journal_id=NEW.journal_id)<>0 THEN
    RAISE EXCEPTION 'ledger journal % does not balance', NEW.journal_id;
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER ledger_lines_balanced AFTER INSERT ON ledger_lines DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ledger_journal_balanced();

-- Payouts. reference is the unique idempotency reference sent to the provider; request_key makes the
-- create call safe to retry. An earning can be in at most one unreleased payout item.
CREATE TABLE vendor_payouts(
 id uuid PRIMARY KEY,
 vendor_id uuid NOT NULL REFERENCES users(id),
 payout_account_id uuid NOT NULL REFERENCES vendor_payout_accounts(id),
 amount_kobo bigint NOT NULL CHECK(amount_kobo>0 AND amount_kobo<=9007199254740991),
 method text NOT NULL CHECK(method IN ('manual_bank_transfer','paystack_transfer','sandbox')),
 state text NOT NULL DEFAULT 'pending_approval' CHECK(state IN ('pending_approval','approved','processing','paid','failed','reversed','cancelled')),
 reference text NOT NULL UNIQUE CHECK(reference ~ '^FDP-[A-Z0-9-]{8,60}$'),
 request_key uuid NOT NULL UNIQUE,
 provider_transfer_code text,
 provider_transfer_id text,
 provider_status text,
 bank_reference text UNIQUE,
 requested_by uuid NOT NULL REFERENCES users(id),
 requested_at timestamptz NOT NULL DEFAULT now(),
 approved_by uuid REFERENCES users(id),
 approved_at timestamptz,
 funds_confirmed_by uuid REFERENCES users(id),
 initiated_at timestamptz,
 completed_at timestamptz,
 failure_reason text,
 version integer NOT NULL DEFAULT 0,
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(state IN ('pending_approval','cancelled') OR approved_by IS NOT NULL)
);
CREATE INDEX vendor_payouts_vendor_idx ON vendor_payouts(vendor_id,requested_at);
CREATE INDEX vendor_payouts_state_idx ON vendor_payouts(state,updated_at);
CREATE TABLE vendor_payout_items(
 payout_id uuid NOT NULL REFERENCES vendor_payouts(id),
 earning_id uuid REFERENCES vendor_earnings(id),
 adjustment_id uuid REFERENCES vendor_balance_adjustments(id),
 amount_kobo bigint NOT NULL,
 released boolean NOT NULL DEFAULT false,
 CHECK((earning_id IS NULL)<>(adjustment_id IS NULL))
);
CREATE UNIQUE INDEX vendor_payout_items_one_live_earning ON vendor_payout_items(earning_id) WHERE NOT released AND earning_id IS NOT NULL;
CREATE UNIQUE INDEX vendor_payout_items_one_live_adjustment ON vendor_payout_items(adjustment_id) WHERE NOT released AND adjustment_id IS NOT NULL;
CREATE INDEX vendor_payout_items_payout_idx ON vendor_payout_items(payout_id);
CREATE TABLE vendor_payout_events(
 id uuid PRIMARY KEY,
 payout_id uuid NOT NULL REFERENCES vendor_payouts(id),
 from_state text,
 to_state text NOT NULL,
 actor_id uuid REFERENCES users(id),
 event_type text NOT NULL,
 note text NOT NULL DEFAULT '',
 details jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX vendor_payout_events_payout_idx ON vendor_payout_events(payout_id,created_at);
CREATE TRIGGER vendor_payout_events_insert_only BEFORE UPDATE OR DELETE ON vendor_payout_events FOR EACH ROW EXECUTE FUNCTION payout_insert_only();

-- Signed provider events for transfers and disputes, stored before processing so a crash or a
-- duplicate delivery is replayed safely.
CREATE TABLE payout_webhook_events(
 id uuid PRIMARY KEY,
 provider text NOT NULL,
 event_key text NOT NULL,
 event_type text NOT NULL,
 reference text NOT NULL,
 payload jsonb NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','processed','failed','ignored')),
 attempts integer NOT NULL DEFAULT 0,
 next_attempt_at timestamptz NOT NULL DEFAULT now(),
 last_error text,
 received_at timestamptz NOT NULL DEFAULT now(),
 processed_at timestamptz,
 UNIQUE(provider,event_key)
);
CREATE INDEX payout_webhook_events_due_idx ON payout_webhook_events(status,next_attempt_at);
