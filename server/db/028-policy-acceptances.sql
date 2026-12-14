-- 028: records of customers and vendors accepting Fendora's published policies (add-only).
-- Legal, Trust & Governance Review Pack v0.9 (14 Dec 2026): Terms clause 17 and Privacy clause 16 say
-- Fendora records the policy version, acceptance time, account and source of every acceptance, and
-- the vendor clickwrap specification (document 11) asks for the exact wording shown and the action type.
-- Nothing here changes an existing row.

CREATE TABLE policy_acceptances(
 id uuid PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES users(id),
 policy text NOT NULL CHECK(policy IN ('terms','privacy','vendor_terms')),
 version text NOT NULL CHECK(char_length(version) BETWEEN 1 AND 40),
 source text NOT NULL CHECK(source IN ('signup','vendor_application')),
 acceptance_text text NOT NULL,
 ip_address text,
 user_agent text,
 accepted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX policy_acceptances_user_idx ON policy_acceptances(user_id,policy,accepted_at);
CREATE TRIGGER policy_acceptances_insert_only BEFORE UPDATE OR DELETE ON policy_acceptances FOR EACH ROW EXECUTE FUNCTION payout_insert_only();

-- Vendor agreement acceptances also keep the exact checkbox wording, the privacy notice version shown,
-- and whether this replaced an earlier acceptance.
ALTER TABLE vendor_agreement_acceptances
 ADD COLUMN acceptance_text text,
 ADD COLUMN privacy_notice_version text,
 ADD COLUMN action_type text NOT NULL DEFAULT 'explicit_checkbox_submit' CHECK(action_type IN ('explicit_checkbox_submit','renewed_acceptance')),
 ADD COLUMN supersedes_acceptance_id uuid REFERENCES vendor_agreement_acceptances(id);
