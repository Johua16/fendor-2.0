-- Vendor Premium plans (founder request 2026-12-17: prepare paid vendor subscriptions, not launched).
-- Nothing here changes what vendors or customers see until VENDOR_PLANS_ENABLED is set, and no vendor
-- can pay until VENDOR_PLAN_CHECKOUT_ENABLED is also set (founder approval). Plans never affect the
-- verified tick, stock confirmation, customer payment verification or vendor payouts.
-- Vendors pay ahead for 1, 3 or 12 months (prepaid periods, no automatic renewal).
CREATE TABLE vendor_plans (
 code text PRIMARY KEY CHECK (code ~ '^[a-z][a-z0-9_]{1,30}$'),
 name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 40),
 rank integer NOT NULL UNIQUE CHECK (rank >= 0),
 monthly_kobo bigint NOT NULL CHECK (monthly_kobo >= 0 AND monthly_kobo <= 100000000),
 yearly_kobo bigint NOT NULL CHECK (yearly_kobo >= 0 AND yearly_kobo <= 1200000000),
 summary text NOT NULL DEFAULT '' CHECK (char_length(summary) <= 160),
 perks text[] NOT NULL DEFAULT '{}' CHECK (cardinality(perks) <= 12),
 -- Limits the code reads through vendorEntitlements(); unknown keys are ignored.
 benefits jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(benefits) = 'object'),
 active boolean NOT NULL DEFAULT true,
 version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
 updated_by uuid REFERENCES users(id),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((rank = 0) = (code = 'standard')),
 CHECK (code <> 'standard' OR (monthly_kobo = 0 AND yearly_kobo = 0 AND active))
);
-- Starting prices from the 9 Dec 2026 plan (admin can change them before launch).
INSERT INTO vendor_plans(code,name,rank,monthly_kobo,yearly_kobo,summary,perks,benefits) VALUES
 ('standard','Standard',0,0,0,'Everything Fendora vendors have today.',
  ARRAY['Your own store page','Verified tick once approved','Promo codes and flash sales','Sales overview'],
  '{"featuredStore":false,"prioritySupport":false,"advancedAnalytics":false,"staffAccounts":0,"seasonalCampaigns":false}'),
 ('plus','Plus',1,500000,5000000,'Polish your store and sell with better tools.',
  ARRAY['Everything in Standard','Extra store themes and pinned products','Deeper sales analytics','Seasonal campaign features'],
  '{"featuredStore":false,"prioritySupport":false,"advancedAnalytics":true,"staffAccounts":0,"seasonalCampaigns":true}'),
 ('pro','Pro',2,1500000,15000000,'Maximum visibility and hands-on support.',
  ARRAY['Everything in Plus','Featured store slots (labelled)','Priority WhatsApp support','2 staff accounts','Quarterly product photo session in Abuja'],
  '{"featuredStore":true,"prioritySupport":true,"advancedAnalytics":true,"staffAccounts":2,"seasonalCampaigns":true}');

-- One row per checkout. Kept apart from customer order payments: references start FSUB- and never
-- touch payment_attempts, order totals or the payout ledger.
CREATE TABLE vendor_plan_payments (
 id uuid PRIMARY KEY,
 vendor_id uuid NOT NULL REFERENCES users(id),
 plan_code text NOT NULL REFERENCES vendor_plans(code),
 months integer NOT NULL CHECK (months IN (1,3,12)),
 amount_kobo bigint NOT NULL CHECK (amount_kobo > 0),
 provider text NOT NULL CHECK (provider = 'paystack'),
 reference text NOT NULL UNIQUE CHECK (reference ~ '^FSUB-[A-Z0-9-]{8,60}$'),
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','succeeded','failed','expired')),
 provider_payment_id text,
 failure_reason text,
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 verified_at timestamptz,
 CHECK ((status = 'succeeded') = (verified_at IS NOT NULL))
);
CREATE INDEX vendor_plan_payments_vendor_idx ON vendor_plan_payments(vendor_id, created_at DESC);

-- Paid or granted periods. The vendor's plan right now is the highest-ranked period covering now().
CREATE TABLE vendor_plan_periods (
 id uuid PRIMARY KEY,
 vendor_id uuid NOT NULL REFERENCES users(id),
 plan_code text NOT NULL REFERENCES vendor_plans(code),
 starts_at timestamptz NOT NULL,
 ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
 source text NOT NULL CHECK (source IN ('payment','admin_grant')),
 payment_id uuid UNIQUE REFERENCES vendor_plan_payments(id),
 granted_by uuid REFERENCES users(id),
 note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
 cancelled_at timestamptz,
 cancelled_by uuid REFERENCES users(id),
 cancel_reason text CHECK (cancel_reason IS NULL OR char_length(cancel_reason) <= 500),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((source = 'payment') = (payment_id IS NOT NULL)),
 CHECK ((source = 'admin_grant') = (granted_by IS NOT NULL)),
 CHECK ((cancelled_at IS NULL) = (cancel_reason IS NULL)),
 CHECK (plan_code <> 'standard')
);
CREATE INDEX vendor_plan_periods_vendor_idx ON vendor_plan_periods(vendor_id, ends_at DESC);
