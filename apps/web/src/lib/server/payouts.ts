// Vendor payouts: agreement acceptance, payout bank accounts, manual delivery verification, holds,
// refund allocation and the payout approval → transfer → reconciliation workflow.
// Fail closed: without PAYOUTS_ENABLED=true and PAYOUT_PROVIDER_ARRANGEMENT_APPROVED=true no payout
// can be created, approved or sent. Automated transfers additionally need PAYOUT_AUTOMATED_TRANSFERS=true.
import { createHash, createHmac, randomUUID } from 'node:crypto';
import type { Database, Sql } from './database.ts';
import { actor, uuid } from './catalogue.ts';
import { fail, text } from './identity.ts';
import { seal, unseal, digest } from './security.ts';
import { notify, notifyAdmins } from './notifications.ts';
import { currentPolicies } from '../legal/policy-versions.ts';
import { calculateCommission, type CommissionTier } from './commission.ts';
import {
  eligibilityReasons, payableKobo, payoutFlags, postJournal, recordEarning, syncEarning,
  type EarningRow, type HoldReason,
  IDENTITY_APPROVED_SQL,
} from './payout-ledger.ts';
import {
  availableBalanceKobo, createRecipient, initiateTransfer, payoutMethod, PayoutProviderError, resolveAccount, verifyTransfer,
  type PayoutMethod, type PayoutWebhook, type TransferOutcome,
} from './payout-providers.ts';
import { AGREEMENT_DRAFT_BODY, AGREEMENT_DRAFT_OPEN_DECISIONS, AGREEMENT_DRAFT_TITLE, AGREEMENT_DRAFT_VERSION, agreementAcceptanceText } from '../legal/vendor-agreement-draft.ts';

/** Paystack bank codes for common Nigerian banks (fallback list; the live list comes from Paystack when configured). */
export const BANKS: { code: string; name: string }[] = [
  { code: '044', name: 'Access Bank' }, { code: '063', name: 'Access Bank (Diamond)' }, { code: '050', name: 'Ecobank Nigeria' },
  { code: '070', name: 'Fidelity Bank' }, { code: '011', name: 'First Bank of Nigeria' }, { code: '214', name: 'First City Monument Bank' },
  { code: '058', name: 'Guaranty Trust Bank' }, { code: '030', name: 'Heritage Bank' }, { code: '301', name: 'Jaiz Bank' },
  { code: '082', name: 'Keystone Bank' }, { code: '50211', name: 'Kuda Bank' }, { code: '50515', name: 'Moniepoint MFB' },
  { code: '999992', name: 'OPay' }, { code: '999991', name: 'PalmPay' }, { code: '076', name: 'Polaris Bank' },
  { code: '101', name: 'Providus Bank' }, { code: '221', name: 'Stanbic IBTC Bank' }, { code: '068', name: 'Standard Chartered Bank' },
  { code: '232', name: 'Sterling Bank' }, { code: '100', name: 'Suntrust Bank' }, { code: '032', name: 'Union Bank of Nigeria' },
  { code: '033', name: 'United Bank For Africa' }, { code: '215', name: 'Unity Bank' }, { code: '035', name: 'Wema Bank' },
  { code: '057', name: 'Zenith Bank' },
];

export const HOLD_TEXT: Record<HoldReason, string> = {
  test_payment: 'Test order: never paid out.',
  payment_not_verified: 'The customer payment is not verified.',
  amount_mismatch: 'The amount received does not match the order. Fendora is checking it.',
  financial_hold: 'Fendora is reviewing the payment on this order.',
  commission_rate_undecided: 'This product is below ₦1,000. Fendora will confirm the fee before paying.',
  agreement_not_accepted: 'Accept the vendor agreement in Settings to get paid.',
  bank_account_not_verified: 'Add a bank account in Settings. Fendora verifies it before paying.',
  vendor_not_approved: 'Your vendor account is not active.',
  identity_not_verified: 'Fendora needs your ID because your bank account name differs from your name or business name. Upload it in Settings → Vendor readiness.',
  fraud_review: 'Fendora is carrying out a routine security check.',
  manual_hold: 'Fendora has paused this payout while it checks something.',
  release_window: 'Delivery confirmed. Payment releases shortly.',
  delivery_unverified: 'Waiting for delivery to be confirmed.',
  refund_open: 'A refund or return is being handled for this order.',
  dispute_open: 'The customer’s bank opened a dispute on this payment.',
  order_not_active: 'The order was cancelled or returned.',
};

const PAYOUT_STATES_LIVE = ['pending_approval', 'approved', 'processing'];
type Payout = { id: string; vendor_id: string; payout_account_id: string; amount_kobo: string; method: PayoutMethod; state: string; reference: string; request_key: string; provider_transfer_code: string | null; provider_status: string | null; bank_reference: string | null; requested_by: string; approved_by: string | null; initiated_at: Date | null; completed_at: Date | null; failure_reason: string | null; version: number; requested_at: Date; approved_at: Date | null };
type Account = { id: string; vendor_id: string; bank_code: string; bank_name: string; account_last4: string; account_number_sealed: string; account_fingerprint: string; account_name_given: string; resolved_account_name: string | null; name_matches: boolean | null; status: string; ownership_check: string | null; identity_checked: boolean; reviewed_by: string | null; provider_recipient_code: string | null; version: number; created_at: Date };

function int(v: unknown, field: string, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < min || v > max) fail(400, 'INVALID_INPUT', `Invalid ${field}.`);
  return v;
}
function version(v: unknown) { return int(v, 'version'); }
export function normaliseName(value: string) { return value.toUpperCase().replace(/[^A-Z ]/g, ' ').split(/\s+/).filter(t => t.length > 1 && !['LTD', 'LIMITED', 'NIG', 'NIGERIA', 'ENTERPRISE', 'ENTERPRISES', 'VENTURES', 'GLOBAL', 'AND', 'THE', 'MRS', 'MR', 'MISS'].includes(t)); }
/** Does the bank's account-holder name belong to this vendor? Two name tokens, or the whole business name. */
export function namesMatch(resolved: string, owners: string[]) {
  const got = new Set(normaliseName(resolved));
  return owners.some(owner => { const want = normaliseName(owner); if (!want.length) return false; const hits = want.filter(t => got.has(t)).length; return hits >= Math.min(2, want.length); });
}
/** The bank's name matches the vendor owner's own name or their business name (never the vendor's self-typed account name alone). */
export function ownerNamesMatch(resolved: string | null, owner: { full_name?: string | null; business_name?: string | null }) {
  return resolved ? namesMatch(resolved, [owner.full_name ?? '', owner.business_name ?? '']) : null;
}
export function maskReference(reference: string) { return reference.length > 10 ? `${reference.slice(0, 4)}…${reference.slice(-6)}` : reference; }
function fingerprint(key: string, bankCode: string, accountNumber: string) { return createHmac('sha256', Buffer.from(key, 'hex')).update(`payout-account:${bankCode}:${accountNumber}`).digest('hex'); }
async function earningEvent(tx: Sql, e: { id: string; state: string }, by: string | null, type: string, reason: string, details: Record<string, unknown> = {}) {
  await tx.query('INSERT INTO vendor_earning_events(id,earning_id,from_state,to_state,actor_id,event_type,reason,details) VALUES($1,$2,$3,$3,$4,$5,$6,$7)', [randomUUID(), e.id, e.state, by, type, reason.slice(0, 1000), JSON.stringify(details)]);
}
async function payoutEvent(tx: Sql, p: { id: string; state: string }, to: string, by: string | null, type: string, note = '', details: Record<string, unknown> = {}) {
  await tx.query('INSERT INTO vendor_payout_events(id,payout_id,from_state,to_state,actor_id,event_type,note,details) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [randomUUID(), p.id, p.state, to, by, type, note.slice(0, 1000), JSON.stringify(details)]);
}
function requirePayoutsOn() {
  const f = payoutFlags();
  if (!f.payouts) fail(503, 'PAYOUTS_DISABLED', 'Vendor payouts are switched off. The founder must enable them.');
  if (!f.arrangementApproved) fail(503, 'PROVIDER_ARRANGEMENT_UNCONFIRMED', 'The payment provider has not confirmed Fendora’s delayed vendor payout arrangement yet.');
  return f;
}
function requireApprover(by: string) {
  const f = payoutFlags();
  if (!f.approvers.size) fail(503, 'NO_PAYOUT_APPROVERS', 'No founder/finance payout approver is configured.');
  if (!f.approvers.has(by.toLowerCase())) fail(403, 'NOT_PAYOUT_APPROVER', 'Only the founder or finance officer can approve vendor payouts.');
  return f;
}

export function payouts(db: Database, key: string, origin = '', options: { openDecisions?: string[] } = {}) {
  const openDecisions = options.openDecisions ?? AGREEMENT_DRAFT_OPEN_DECISIONS;
  const tx = <T>(fn: (t: Sql) => Promise<T>) => db.transaction(fn);

  /** An approved vendor, or someone whose vendor application is still being completed or reviewed,
   * so a bank account can be added while registering. Rejected and suspended applicants cannot. */
  async function vendorOrApplicant(t: Sql, secret: string | undefined) {
    if (!secret || !/^[A-Za-z0-9_-]{43}$/.test(secret)) fail(401, 'UNAUTHENTICATED', 'Sign in to continue.');
    const row = (await t.query<{ id: string; verified: boolean; status: string | null }>(`SELECT u.id,u.email_verified_at IS NOT NULL AS verified,va.status
      FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN vendor_applications va ON va.user_id=u.id WHERE s.token_hash=$1 AND s.expires_at>now()`, [digest(secret)])).rows[0];
    if (!row) fail(401, 'UNAUTHENTICATED', 'Sign in to continue.');
    if (!row.verified) fail(403, 'EMAIL_UNVERIFIED', 'Verify your email first.');
    if (!row.status || !['draft', 'submitted', 'under_review', 'changes_requested', 'approved'].includes(row.status)) fail(403, 'VENDOR_NOT_APPROVED', 'Submit your vendor application first.');
    return row.id;
  }

  async function currentAgreement(t: Sql) {
    return (await t.query<{ id: string; version: number; title: string; body: string; body_sha256: string; commission_schedule_id: string; schedule_version: number; tiers: CommissionTier[]; published_at: Date; notice_days: number }>(
      `SELECT v.id,v.version,v.title,v.body,v.body_sha256,v.commission_schedule_id,c.version AS schedule_version,c.tiers,v.published_at,v.notice_days FROM vendor_agreement_versions v
       JOIN commission_schedules c ON c.id=v.commission_schedule_id WHERE v.status='published' ORDER BY v.version DESC LIMIT 1`)).rows[0] ?? null;
  }
  async function verifiedAccount(t: Sql, vendorId: string) {
    return (await t.query<Account>("SELECT * FROM vendor_payout_accounts WHERE vendor_id=$1 AND status='verified'", [vendorId])).rows[0] ?? null;
  }

  /** Recheck every condition for a payout's items immediately before a money step. Throws when anything fails. */
  async function recheck(t: Sql, p: Payout, stage: string) {
    const f = requirePayoutsOn();
    if (p.method === 'paystack_transfer' && !f.automated) fail(503, 'AUTOMATED_TRANSFERS_DISABLED', 'Automated transfers are switched off.');
    const account = await verifiedAccount(t, p.vendor_id);
    if (!account || account.id !== p.payout_account_id) fail(409, 'BANK_ACCOUNT_CHANGED', 'The vendor’s verified bank account changed. Cancel this payout and create a new one.');
    const vendor = (await t.query<{ status: string }>('SELECT status FROM vendor_applications WHERE user_id=$1 FOR SHARE', [p.vendor_id])).rows[0];
    if (vendor?.status !== 'approved') fail(409, 'VENDOR_NOT_APPROVED', 'The vendor is not approved.');
    const items = (await t.query<{ earning_id: string | null; adjustment_id: string | null; amount_kobo: string }>('SELECT earning_id,adjustment_id,amount_kobo FROM vendor_payout_items WHERE payout_id=$1 AND NOT released ORDER BY earning_id NULLS LAST,adjustment_id', [p.id])).rows;
    let total = 0;
    for (const item of items) {
      if (item.earning_id) {
        const synced = await syncEarning(t, item.earning_id, null, `Recheck before ${stage}.`);
        if (!synced) fail(409, 'EARNING_MISSING', 'An earning in this payout no longer exists.');
        const reasons = eligibilityReasons(synced.facts);
        if (reasons.length) fail(409, 'PAYOUT_NOT_ELIGIBLE', `Order ${synced.order_id.slice(0, 8).toUpperCase()} is no longer eligible: ${reasons.map(r => HOLD_TEXT[r]).join(' ')}`);
        if (payableKobo(synced) !== Number(item.amount_kobo)) fail(409, 'PAYOUT_AMOUNT_CHANGED', 'An earning changed after this payout was created. Cancel it and create a new one.');
      } else {
        const adj = (await t.query<{ status: string; amount_kobo: string }>('SELECT status,amount_kobo FROM vendor_balance_adjustments WHERE id=$1 FOR UPDATE', [item.adjustment_id])).rows[0];
        if (!adj || adj.status !== 'open' || Number(adj.amount_kobo) !== Number(item.amount_kobo)) fail(409, 'PAYOUT_AMOUNT_CHANGED', 'A balance adjustment changed. Cancel this payout and create a new one.');
      }
      total += Number(item.amount_kobo);
    }
    if (!items.length || total !== Number(p.amount_kobo) || total <= 0) fail(409, 'PAYOUT_AMOUNT_CHANGED', 'Payout items do not add up. Cancel and recreate it.');
    return account;
  }

  async function lockPayout(t: Sql, id: string, expected?: unknown) {
    const p = (await t.query<Payout>('SELECT * FROM vendor_payouts WHERE id=$1 FOR UPDATE', [uuid(id)])).rows[0];
    if (!p) fail(404, 'NOT_FOUND', 'Payout not found.');
    if (expected !== undefined && p.version !== version(expected)) fail(409, 'STALE_VERSION', 'Reload the payout.');
    return p;
  }

  async function itemsOf(t: Sql, payoutId: string) {
    return (await t.query<{ earning_id: string | null; adjustment_id: string | null; amount_kobo: string }>('SELECT earning_id,adjustment_id,amount_kobo FROM vendor_payout_items WHERE payout_id=$1 AND NOT released', [payoutId])).rows;
  }
  async function transitLines(t: Sql, p: Payout) {
    const items = await itemsOf(t, p.id);
    const earnings = items.filter(i => i.earning_id).reduce((s, i) => s + Number(i.amount_kobo), 0);
    const offsets = items.filter(i => i.adjustment_id).reduce((s, i) => s + Number(i.amount_kobo), 0);
    return [
      { account: 'vendor_payable' as const, amount: earnings, vendorId: p.vendor_id },
      { account: 'vendor_recovery_receivable' as const, amount: offsets, vendorId: p.vendor_id },
      { account: 'payouts_in_transit' as const, amount: -Number(p.amount_kobo) },
    ];
  }
  async function postTransit(t: Sql, p: Payout, by: string | null) {
    await postJournal(t, { key: `transit:${p.id}`, kind: 'payout_in_transit', payoutId: p.id, vendorId: p.vendor_id, by, memo: `Payout ${p.reference} committed.`, lines: await transitLines(t, p) });
  }
  async function markPaid(t: Sql, p: Payout, by: string | null, note: string, bankReference?: string) {
    await t.query("UPDATE vendor_payouts SET state='paid',completed_at=now(),bank_reference=coalesce($2,bank_reference),version=version+1,updated_at=now() WHERE id=$1", [p.id, bankReference ?? null]);
    await postTransit(t, p, by); // manual payouts reach paid straight from approved
    await postJournal(t, { key: `paid:${p.id}`, kind: 'payout_paid', payoutId: p.id, vendorId: p.vendor_id, by, memo: `Payout ${p.reference} paid to the vendor's verified account.`,
      lines: [{ account: 'payouts_in_transit', amount: Number(p.amount_kobo) }, { account: 'payout_bank', amount: -Number(p.amount_kobo) }] });
    await t.query("UPDATE vendor_balance_adjustments SET status='offset',closed_at=now(),closed_by=$2 WHERE offset_payout_id=$1 AND status='open'", [p.id, by]);
    await payoutEvent(t, p, 'paid', by, 'payout_paid', note);
    for (const item of await itemsOf(t, p.id)) if (item.earning_id) await syncEarning(t, item.earning_id, by, 'Payout paid.');
  }
  /** Claim (commit processing first), then call the provider. A crash after the claim leaves a processing payout for reconciliation, never a second transfer. */
  async function execute(id: string, by: string | null) {
    const prepared = await tx(async t => {
      const p = await lockPayout(t, id);
      if (p.state !== 'approved' || p.method === 'manual_bank_transfer') return null;
      const account = await recheck(t, p, 'transfer');
      const balance = await availableBalanceKobo().catch(() => null);
      if (balance === null || balance < Number(p.amount_kobo)) fail(409, 'INSUFFICIENT_SETTLEMENT_FUNDS', 'The payout balance could not be confirmed as sufficient. Nothing was sent.');
      let recipient = account.provider_recipient_code;
      if (!recipient) {
        const number = (unseal(account.account_number_sealed, key) as { accountNumber: string }).accountNumber;
        recipient = await createRecipient({ bankCode: account.bank_code, accountNumber: number, name: account.resolved_account_name ?? account.account_name_given });
        await t.query('UPDATE vendor_payout_accounts SET provider_recipient_code=$2 WHERE id=$1', [account.id, recipient]);
      }
      await t.query("UPDATE vendor_payouts SET state='processing',initiated_at=now(),version=version+1,updated_at=now() WHERE id=$1", [p.id]);
      await postTransit(t, p, by);
      await payoutEvent(t, p, 'processing', by, 'transfer_initiated', 'Recheck passed; transfer sent to the provider.', { balanceChecked: true });
      for (const item of await itemsOf(t, p.id)) if (item.earning_id) await syncEarning(t, item.earning_id, by, 'Transfer initiated.');
      return { p: { ...p, state: 'processing' }, recipient };
    });
    if (!prepared) return { id, state: 'unchanged' };
    try {
      const outcome = await initiateTransfer({ reference: prepared.p.reference, amountKobo: Number(prepared.p.amount_kobo), recipientCode: prepared.recipient, reason: `Fendora payout ${prepared.p.reference}` });
      return sharedApply(prepared.p, outcome, by, 'Transfer request');
    } catch (error) {
      if (error instanceof PayoutProviderError && error.definite) return sharedApply(prepared.p, { status: 'failed', providerStatus: 'rejected', reason: error.message }, by, 'Transfer request');
      await tx(async t => payoutEvent(t, prepared.p, 'processing', by, 'provider_unconfirmed', 'The provider did not confirm the transfer. Reconcile by reference; do not resend.'));
      return { id, state: 'processing', unconfirmed: true };
    }
  }

  return {
    // ---------------- vendor ----------------
    async vendorAgreement(secret: string | undefined) {
      return tx(async t => {
        const by = await actor(t, secret, 'vendor');
        const a = await currentAgreement(t);
        if (!a) return { agreement: null, accepted: null };
        const accepted = (await t.query<{ accepted_at: Date; agreement_version: number }>('SELECT accepted_at,agreement_version FROM vendor_agreement_acceptances WHERE vendor_id=$1 AND agreement_id=$2', [by, a.id])).rows[0] ?? null;
        const previous = (await t.query<{ agreement_version: number; accepted_at: Date }>('SELECT agreement_version,accepted_at FROM vendor_agreement_acceptances WHERE vendor_id=$1 ORDER BY accepted_at DESC LIMIT 1', [by])).rows[0] ?? null;
        return { agreement: { id: a.id, version: a.version, title: a.title, body: a.body, bodySha256: a.body_sha256, publishedAt: a.published_at, tiers: a.tiers }, accepted, previous };
      });
    },
    async acceptAgreement(secret: string | undefined, input: Record<string, unknown>, meta: { ip: string | null; userAgent: string | null }) {
      if (input.accepted !== true) fail(400, 'ACCEPTANCE_REQUIRED', 'Tick the box to accept the agreement.');
      const agreementId = uuid(input.agreementId), hash = text(input.bodySha256, 'agreement hash', 64, 64);
      return tx(async t => {
        const by = await actor(t, secret, 'vendor');
        const a = await currentAgreement(t);
        if (!a || a.id !== agreementId || a.body_sha256 !== hash) fail(409, 'AGREEMENT_CHANGED', 'The agreement was updated. Read the current version and accept again.');
        const who = (await t.query<{ full_name: string; business_name: string }>('SELECT u.full_name,va.business_name FROM users u JOIN vendor_applications va ON va.user_id=u.id WHERE u.id=$1', [by])).rows[0];
        const previous = (await t.query<{ id: string }>('SELECT id FROM vendor_agreement_acceptances WHERE vendor_id=$1 AND agreement_id<>$2 ORDER BY accepted_at DESC LIMIT 1', [by, a.id])).rows[0] ?? null;
        const values = [randomUUID(), by, a.id, a.version, a.body_sha256, a.schedule_version, who?.full_name ?? '', who?.business_name ?? '', meta.ip?.slice(0, 64) ?? null, meta.userAgent?.slice(0, 300) ?? null];
        // Migration 028 adds the exact wording shown, the privacy version and the link to the acceptance this replaces.
        await t.query('SAVEPOINT agreement_acceptance');
        try {
          await t.query(`INSERT INTO vendor_agreement_acceptances(id,vendor_id,agreement_id,agreement_version,body_sha256,commission_schedule_version,accepted_name,business_name,ip_address,user_agent,acceptance_text,privacy_notice_version,action_type,supersedes_acceptance_id)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) ON CONFLICT(vendor_id,agreement_id) DO NOTHING`,
          [...values, agreementAcceptanceText(a.version), currentPolicies().privacy, previous ? 'renewed_acceptance' : 'explicit_checkbox_submit', previous?.id ?? null]);
          await t.query('RELEASE SAVEPOINT agreement_acceptance');
        } catch (error) {
          await t.query('ROLLBACK TO SAVEPOINT agreement_acceptance');
          if ((error as { code?: string }).code !== '42703') throw error;
          await t.query(`INSERT INTO vendor_agreement_acceptances(id,vendor_id,agreement_id,agreement_version,body_sha256,commission_schedule_version,accepted_name,business_name,ip_address,user_agent)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(vendor_id,agreement_id) DO NOTHING`, values);
        }
        const earnings = (await t.query<{ id: string }>("SELECT id FROM vendor_earnings WHERE vendor_id=$1 AND state IN ('payout_on_hold','earnings_pending') ORDER BY id", [by])).rows;
        for (const e of earnings) await syncEarning(t, e.id, by, 'Vendor accepted the agreement.');
        return { accepted: true, version: a.version };
      });
    },
    /** The vendor's own copy: the version they accepted (or the current one) with an acceptance receipt. */
    async agreementCopy(secret: string | undefined) {
      return tx(async t => {
        const by = await actor(t, secret, 'vendor');
        const row = (await t.query<{ version: number; title: string; body: string; body_sha256: string; accepted_at: Date | null; accepted_name: string | null; business_name: string | null }>(
          `SELECT v.version,v.title,v.body,v.body_sha256,x.accepted_at,x.accepted_name,x.business_name FROM vendor_agreement_versions v
           LEFT JOIN vendor_agreement_acceptances x ON x.agreement_id=v.id AND x.vendor_id=$1
           WHERE v.status='published' OR x.id IS NOT NULL ORDER BY (x.id IS NOT NULL) DESC, v.version DESC LIMIT 1`, [by])).rows[0];
        if (!row) fail(404, 'NOT_FOUND', 'No vendor agreement has been published yet.');
        const receipt = row.accepted_at
          ? `ACCEPTANCE RECEIPT\nYou accepted ${row.title} version ${row.version} on ${new Date(row.accepted_at).toISOString()} (UTC) as ${row.accepted_name} for ${row.business_name}.\nText fingerprint (SHA-256): ${row.body_sha256}`
          : `NOT YET ACCEPTED\nThis is ${row.title} version ${row.version}. Text fingerprint (SHA-256): ${row.body_sha256}`;
        return { version: row.version, text: `${receipt}\n\n${row.body}\n` };
      });
    },
    banks() { return BANKS; },
    async payoutAccount(secret: string | undefined) {
      return tx(async t => {
        const by = await vendorOrApplicant(t, secret);
        const a = (await t.query<Account>("SELECT * FROM vendor_payout_accounts WHERE vendor_id=$1 AND status IN ('pending_verification','verified') ORDER BY created_at DESC LIMIT 1", [by])).rows[0];
        const rejected = a ? null : (await t.query<{ review_note: string | null }>("SELECT review_note FROM vendor_payout_accounts WHERE vendor_id=$1 AND status='rejected' ORDER BY created_at DESC LIMIT 1", [by])).rows[0] ?? null;
        return { account: a ? { status: a.status, bankName: a.bank_name, last4: a.account_last4, accountName: a.resolved_account_name ?? a.account_name_given, version: a.version } : null, lastRejection: rejected?.review_note ?? null };
      });
    },
    async submitPayoutAccount(secret: string | undefined, input: Record<string, unknown>) {
      const bankCode = text(input.bankCode, 'bank', 2, 12), accountNumber = text(input.accountNumber, 'account number', 10, 10), accountName = text(input.accountName, 'account name', 3, 120);
      if (!/^\d{10}$/.test(accountNumber)) fail(400, 'INVALID_INPUT', 'Enter your 10-digit NUBAN account number.');
      const bank = BANKS.find(b => b.code === bankCode);
      if (!bank) fail(400, 'INVALID_INPUT', 'Choose your bank from the list.');
      // Sign-in first, and at most 5 accounts a day: the bank name check must not become a name-lookup tool.
      await tx(async t => {
        const by = await vendorOrApplicant(t, secret);
        const recent = Number((await t.query<{ n: string }>("SELECT count(*)::text AS n FROM vendor_payout_accounts WHERE vendor_id=$1 AND created_at>now()-interval '1 day'", [by])).rows[0].n);
        if (recent >= 5) fail(429, 'TOO_MANY_ACCOUNTS', 'You have changed your bank account too many times today. Try again tomorrow or contact Fendora support.');
      });
      const resolved = await resolveAccount(bankCode, accountNumber);
      return tx(async t => {
        const by = await vendorOrApplicant(t, secret);
        const owner = (await t.query<{ full_name: string; business_name: string }>('SELECT u.full_name,va.business_name FROM users u JOIN vendor_applications va ON va.user_id=u.id WHERE u.id=$1', [by])).rows[0];
        const print = fingerprint(key, bankCode, accountNumber);
        const current = (await t.query<Account>("SELECT * FROM vendor_payout_accounts WHERE vendor_id=$1 AND status IN ('pending_verification','verified') FOR UPDATE", [by])).rows[0];
        if (current?.account_fingerprint === print) return { status: current.status, bankName: current.bank_name, last4: current.account_last4 };
        if (current) await t.query("UPDATE vendor_payout_accounts SET status='superseded',version=version+1 WHERE id=$1", [current.id]);
        const id = randomUUID(), matches = resolved ? ownerNamesMatch(resolved.accountName, owner ?? {}) : null;
        await t.query(`INSERT INTO vendor_payout_accounts(id,vendor_id,bank_code,bank_name,account_last4,account_number_sealed,account_fingerprint,account_name_given,resolved_account_name,resolved_at,name_matches)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [id, by, bankCode, bank.name, accountNumber.slice(-4), seal({ accountNumber }, key), print, accountName, resolved?.accountName ?? null, resolved ? new Date() : null, matches]);
        await t.query("INSERT INTO operation_audit(id,actor_id,subject_id,action,note) VALUES($1,$2,$3,'payout_account_submitted',$4)", [randomUUID(), by, id, `${bank.name} ••••${accountNumber.slice(-4)}${current ? ' (replaces previous account; payouts paused until verified)' : ''}`]);
        // Tell every admin: nobody can be paid until someone verifies the account.
        const who = owner?.business_name || owner?.full_name || 'A vendor';
        const check = resolved ? (matches ? 'The bank’s account name matches the vendor.' : `The bank says the account belongs to ${resolved.accountName}, which does not match the vendor. Check carefully.`) : 'The bank name check was not available, so confirm the account holder by hand.';
        await notifyAdmins(t, `payout-account:${id}`, current ? 'Vendor changed their payout bank account' : 'Vendor added a payout bank account',
          `${who} ${current ? 'changed their payout account to' : 'added'} ${bank.name} ••••${accountNumber.slice(-4)} (${accountName}). ${check} Open Payouts → Bank accounts to verify or reject it.`,
          key, origin, '/admin/payouts?tab=accounts');
        const earnings = (await t.query<{ id: string }>("SELECT id FROM vendor_earnings WHERE vendor_id=$1 AND state IN ('payout_eligible','payout_on_hold') ORDER BY id", [by])).rows;
        for (const e of earnings) await syncEarning(t, e.id, by, 'Payout bank account changed.');
        return { status: 'pending_verification', bankName: bank.name, last4: accountNumber.slice(-4), resolvedName: resolved?.accountName ?? null, nameMatches: matches };
      });
    },
    async vendorSummary(secret: string | undefined) {
      return tx(async t => {
        const by = await actor(t, secret, 'vendor');
        const rows = (await t.query<EarningRow & { title: string | null }>(`SELECT e.*,p.title FROM vendor_earnings e JOIN order_requests o ON o.id=e.order_id
          LEFT JOIN product_variants v ON v.id=o.product_variant_id LEFT JOIN products p ON p.id=v.product_id WHERE e.vendor_id=$1 AND NOT e.is_test ORDER BY e.created_at DESC LIMIT 200`, [by])).rows;
        const sum = (states: string[]) => rows.filter(r => states.includes(r.state)).reduce((s, r) => s + payableKobo(r), 0);
        const payoutRows = (await t.query<Payout>('SELECT * FROM vendor_payouts WHERE vendor_id=$1 ORDER BY requested_at DESC LIMIT 50', [by])).rows;
        const recoveries = (await t.query<{ id: string; amount_kobo: string; reason: string; created_at: Date }>("SELECT id,amount_kobo,reason,created_at FROM vendor_balance_adjustments WHERE vendor_id=$1 AND status='open' ORDER BY created_at", [by])).rows;
        const account = (await t.query<Account>("SELECT * FROM vendor_payout_accounts WHERE vendor_id=$1 AND status IN ('pending_verification','verified') LIMIT 1", [by])).rows[0];
        const agreement = await currentAgreement(t);
        const accepted = agreement ? (await t.query('SELECT 1 FROM vendor_agreement_acceptances WHERE vendor_id=$1 AND agreement_id=$2', [by, agreement.id])).rows.length > 0 : false;
        return {
          totals: {
            waitingForDeliveryKobo: sum(['earnings_pending', 'delivery_verified']),
            readyKobo: sum(['payout_eligible']),
            onHoldKobo: sum(['payout_on_hold', 'refund_pending', 'disputed', 'payout_failed', 'payout_reversed']),
            onTheWayKobo: sum(['payout_processing']),
            paidKobo: sum(['payout_paid']),
            feesKobo: rows.filter(r => r.state !== 'order_cancelled').reduce((s, r) => s + Number(r.commission_kobo), 0),
            recoveriesKobo: recoveries.reduce((s, r) => s + Number(r.amount_kobo), 0),
          },
          setup: { agreementPublished: !!agreement, agreementAccepted: accepted, bankStatus: account?.status ?? 'missing', bankName: account?.bank_name ?? null, bankLast4: account?.account_last4 ?? null },
          earnings: rows.map(r => ({ id: r.id, orderRef: r.order_id.slice(0, 8).toUpperCase(), product: r.title ?? 'Product', quantity: r.quantity, saleKobo: Number(r.commission_base_kobo), feeKobo: Number(r.commission_kobo), earningsKobo: payableKobo(r), adjustmentsKobo: Number(r.adjustments_kobo), state: r.state, holds: (r.hold_reasons ?? []).map(h => HOLD_TEXT[h] ?? h), paidAt: r.paid_at, createdAt: r.created_at, deliveryVerifiedAt: r.delivery_verified_at })),
          payouts: payoutRows.map(p => ({ id: p.id, reference: p.reference, amountKobo: Number(p.amount_kobo), state: p.state, requestedAt: p.requested_at, completedAt: p.completed_at })),
          recoveries: recoveries.map(r => ({ id: r.id, amountKobo: Number(r.amount_kobo), reason: r.reason, createdAt: r.created_at })),
        };
      });
    },
    async vendorStatementCsv(secret: string | undefined) {
      return tx(async t => {
        const by = await actor(t, secret, 'vendor');
        return statementCsv(t, by);
      });
    },

    // ---------------- admin ----------------
    async overview(secret: string | undefined) {
      return tx(async t => {
        await actor(t, secret, 'admin');
        const totals = (await t.query<{ state: string; count: string; payable: string; commission: string }>(`SELECT state,count(*)::text AS count,coalesce(sum(greatest(vendor_earnings_kobo+adjustments_kobo,0)),0)::text AS payable,coalesce(sum(commission_kobo),0)::text AS commission
          FROM vendor_earnings WHERE NOT is_test GROUP BY state`)).rows;
        const ledger = (await t.query<{ account: string; total: string }>('SELECT account,sum(amount_kobo)::text AS total FROM ledger_lines GROUP BY account')).rows;
        const payoutsByState = (await t.query<{ state: string; count: string; amount: string }>('SELECT state,count(*)::text AS count,sum(amount_kobo)::text AS amount FROM vendor_payouts GROUP BY state')).rows;
        const exposure = (await t.query<{ amount: string; count: string }>(`SELECT coalesce(sum(greatest(e.vendor_earnings_kobo+e.adjustments_kobo,0)),0)::text AS amount,count(*)::text AS count FROM vendor_earnings e WHERE e.state IN ('refund_pending','disputed')`)).rows[0];
        const recoveries = (await t.query<{ amount: string }>("SELECT coalesce(sum(amount_kobo),0)::text AS amount FROM vendor_balance_adjustments WHERE status='open'")).rows[0];
        const pendingAccounts = Number((await t.query<{ n: string }>("SELECT count(*)::text AS n FROM vendor_payout_accounts WHERE status='pending_verification'")).rows[0].n);
        const f = payoutFlags();
        return {
          flags: { ledger: f.ledger, payouts: f.payouts, arrangementApproved: f.arrangementApproved, automated: f.automated, fourEyes: f.fourEyes, approverConfigured: f.approvers.size > 0, releaseHours: f.releaseHours, method: (() => { try { return payoutMethod(); } catch { return 'unavailable'; } })() },
          earnings: totals.map(r => ({ state: r.state, count: Number(r.count), payableKobo: Number(r.payable), commissionKobo: Number(r.commission) })),
          ledger: ledger.map(r => ({ account: r.account, balanceKobo: Number(r.total) })),
          payouts: payoutsByState.map(r => ({ state: r.state, count: Number(r.count), amountKobo: Number(r.amount) })),
          refundExposureKobo: Number(exposure.amount), refundExposureCount: Number(exposure.count), openRecoveriesKobo: Number(recoveries.amount), pendingAccounts,
          agreementPublished: !!(await currentAgreement(t)),
        };
      });
    },
    async adminEarnings(secret: string | undefined, query: URLSearchParams) {
      return tx(async t => {
        await actor(t, secret, 'admin');
        const state = query.get('state'), vendor = query.get('vendorId'), limit = Math.min(200, Math.max(1, Number(query.get('limit') ?? 100) || 100));
        const args: unknown[] = []; const where: string[] = [];
        if (state) { args.push(state); where.push(`e.state=$${args.length}`); }
        if (vendor) { args.push(uuid(vendor)); where.push(`e.vendor_id=$${args.length}`); }
        args.push(limit);
        const rows = (await t.query<EarningRow & { business_name: string | null; order_state: string; has_shipment: boolean; payment_ref: string | null; payout_ref: string | null; payout_state: string | null }>(`SELECT e.*,va.business_name,o.state AS order_state,EXISTS(SELECT 1 FROM shipments s WHERE s.order_id=e.order_id) AS has_shipment,
            (SELECT pr.bank_reference FROM payment_records pr WHERE pr.order_id=e.order_id AND pr.status='verified' ORDER BY pr.verified_at DESC NULLS LAST LIMIT 1) AS payment_ref,
            (SELECT p.reference FROM vendor_payout_items i JOIN vendor_payouts p ON p.id=i.payout_id WHERE i.earning_id=e.id ORDER BY p.requested_at DESC LIMIT 1) AS payout_ref,
            (SELECT p.state FROM vendor_payout_items i JOIN vendor_payouts p ON p.id=i.payout_id WHERE i.earning_id=e.id ORDER BY p.requested_at DESC LIMIT 1) AS payout_state
          FROM vendor_earnings e JOIN order_requests o ON o.id=e.order_id LEFT JOIN vendor_applications va ON va.user_id=e.vendor_id
          ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY e.updated_at DESC LIMIT $${args.length}`, args)).rows;
        return { earnings: rows.map(r => ({ id: r.id, orderId: r.order_id, vendorId: r.vendor_id, vendor: r.business_name, orderState: r.order_state, state: r.state, holds: r.hold_reasons, holdText: (r.hold_reasons ?? []).map(h => HOLD_TEXT[h] ?? h),
          saleKobo: Number(r.commission_base_kobo), commissionKobo: Number(r.commission_kobo), payableKobo: payableKobo(r), customerPaidKobo: Number(r.customer_paid_kobo), fendoraSubsidyKobo: Number(r.fendora_funded_discount_kobo),
          isTest: r.is_test, calculation: r.calculation_status, scheduleVersion: r.commission_schedule_version, deliveryVerifiedAt: r.delivery_verified_at, deliveryEvidence: r.delivery_evidence, hasShipment: r.has_shipment,
          paymentReference: r.payment_ref, payoutReference: r.payout_ref, payoutState: r.payout_state, payoutBlock: r.payout_block, version: r.version, createdAt: r.created_at })) };
      });
    },
    async earningDetail(secret: string | undefined, id: string) {
      return tx(async t => {
        await actor(t, secret, 'admin');
        const e = (await t.query<EarningRow>('SELECT * FROM vendor_earnings WHERE id=$1', [uuid(id)])).rows[0];
        if (!e) fail(404, 'NOT_FOUND', 'Earning not found.');
        const events = (await t.query('SELECT from_state AS "from",to_state AS "to",event_type AS type,reason,details,actor_id AS "actorId",created_at AS "at" FROM vendor_earning_events WHERE earning_id=$1 ORDER BY created_at,id', [e.id])).rows;
        const journals = (await t.query(`SELECT j.kind,j.memo,j.idempotency_key AS key,j.created_at AS at,json_agg(json_build_object('account',l.account,'amountKobo',l.amount_kobo) ORDER BY l.account) AS lines
          FROM ledger_journals j JOIN ledger_lines l ON l.journal_id=j.id WHERE j.earning_id=$1 OR j.payout_id IN (SELECT payout_id FROM vendor_payout_items WHERE earning_id=$1) GROUP BY j.id ORDER BY j.created_at`, [e.id])).rows;
        const holds = (await t.query('SELECT id,kind,reason,provider_reference AS "providerReference",opened_at AS "openedAt",released_at AS "releasedAt",release_note AS "releaseNote" FROM earning_holds WHERE earning_id=$1 ORDER BY opened_at', [e.id])).rows;
        return { earning: { ...e, payableKobo: payableKobo(e) }, events, journals, holds, facts: (await syncEarning(t, e.id, null, ''))?.facts };
      });
    },
    /** Manual delivery verification for orders without a logistics shipment (or with logistics switched off). */
    async verifyDelivery(secret: string | undefined, orderId: string, input: Record<string, unknown>) {
      if (!payoutFlags().ledger) fail(503, 'PAYOUT_LEDGER_OFF', 'Vendor earnings are not switched on yet.');
      const method = text(input.method, 'verification method', 3, 40);
      if (!['recipient_signature', 'recipient_confirmed_by_call', 'customer_confirmed', 'documented_exception'].includes(method)) fail(400, 'INVALID_INPUT', 'Choose how delivery was confirmed.');
      if (input.evidenceChecked !== true) fail(400, 'EVIDENCE_CHECK_REQUIRED', 'Confirm you checked the delivery evidence yourself.');
      const note = text(input.note, 'verification note', 10, 1000);
      const ids = Array.isArray(input.evidenceUploadIds) ? input.evidenceUploadIds.map(uuid) : [];
      if (!ids.length || ids.length > 6) fail(400, 'EVIDENCE_REQUIRED', 'Attach the delivery evidence (signature, photo or call record).');
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const o = (await t.query<{ id: string; state: string; customer_id: string; vendor_id: string; payment_verified: boolean }>('SELECT id,state,customer_id,vendor_id,payment_verified FROM order_requests WHERE id=$1 FOR UPDATE', [uuid(orderId)])).rows[0];
        if (!o) fail(404, 'NOT_FOUND', 'Order not found.');
        if (by === o.customer_id || by === o.vendor_id) fail(403, 'SELF_REVIEW', 'Another operator must verify this delivery.');
        if (!o.payment_verified || o.state !== 'delivered') fail(409, 'NOT_DELIVERED', 'Only an order marked delivered (with its proof) can be verified.');
        const shipment = (await t.query<{ state: string }>('SELECT state FROM shipments WHERE order_id=$1', [o.id])).rows[0];
        if (shipment && process.env.LOGISTICS_ENABLED === 'true') fail(409, 'USE_LOGISTICS', 'This order has a logistics shipment: verify delivery there with the recipient code or signature.');
        const reporter = (await t.query<{ actor_id: string | null }>("SELECT actor_id FROM order_events WHERE order_id=$1 AND event_type='delivered' ORDER BY created_at DESC LIMIT 1", [o.id])).rows[0];
        if (payoutFlags().fourEyes && reporter?.actor_id === by) fail(403, 'FOUR_EYES', 'The operator who marked the order delivered cannot also verify it.');
        const files = (await t.query<{ id: string }>("SELECT id FROM uploads WHERE id = ANY($1) AND purpose IN ('proof','parcel') AND status='approved'", [ids])).rows;
        if (files.length !== new Set(ids).size) fail(400, 'EVIDENCE_REQUIRED', 'Every evidence file must be an approved delivery proof upload.');
        if (method === 'documented_exception' && input.exceptionApproved !== true) fail(400, 'EXCEPTION_APPROVAL_REQUIRED', 'A documented exception needs an explicit authorised approval.');
        const inserted = (await t.query('INSERT INTO delivery_verifications(id,order_id,method,evidence_upload_ids,verified_by,note) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(order_id) DO NOTHING RETURNING id', [randomUUID(), o.id, method, ids, by, note])).rows.length;
        if (!inserted) fail(409, 'ALREADY_VERIFIED', 'Delivery is already verified for this order.');
        await t.query("INSERT INTO order_events(id,order_id,actor_id,from_state,to_state,order_version,event_type,review_note) SELECT $1,id,$2,state,state,version+1,'delivery_verified_for_payout',$3 FROM order_requests WHERE id=$4", [randomUUID(), by, `${method}: ${note}`, o.id]);
        await t.query('UPDATE order_requests SET version=version+1 WHERE id=$1', [o.id]);
        const e = await recordEarning(t, o.id, by);
        const synced = e ? await syncEarning(t, e.id, by, 'Delivery verified by an operator.') : null;
        return { orderId: o.id, verified: true, earningState: synced?.state ?? null };
      });
    },
    async placeHold(secret: string | undefined, earningId: string, input: Record<string, unknown>) {
      const kind = text(input.kind, 'hold type', 3, 20), reason = text(input.reason, 'hold reason', 5, 1000);
      if (!['dispute', 'chargeback', 'fraud', 'manual'].includes(kind)) fail(400, 'INVALID_INPUT', 'Choose a hold type.');
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const e = (await t.query<EarningRow>('SELECT * FROM vendor_earnings WHERE id=$1 FOR UPDATE', [uuid(earningId)])).rows[0];
        if (!e) fail(404, 'NOT_FOUND', 'Earning not found.');
        const id = randomUUID();
        await t.query('INSERT INTO earning_holds(id,earning_id,kind,reason,opened_by) VALUES($1,$2,$3,$4,$5)', [id, e.id, kind, reason, by]);
        await earningEvent(t, e, by, 'hold_opened', `${kind}: ${reason}`);
        const synced = await syncEarning(t, e.id, by, `Hold opened (${kind}).`);
        return { holdId: id, state: synced?.state };
      });
    },
    async releaseHold(secret: string | undefined, holdId: string, input: Record<string, unknown>) {
      const note = text(input.note, 'release note', 5, 1000);
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const h = (await t.query<{ id: string; earning_id: string; kind: string; opened_by: string | null; released_at: Date | null }>('SELECT * FROM earning_holds WHERE id=$1 FOR UPDATE', [uuid(holdId)])).rows[0];
        if (!h) fail(404, 'NOT_FOUND', 'Hold not found.');
        if (h.released_at) return { released: true };
        if (['fraud', 'chargeback'].includes(h.kind) && payoutFlags().fourEyes && h.opened_by === by) fail(403, 'FOUR_EYES', 'Another operator must release a fraud or chargeback hold.');
        await t.query('UPDATE earning_holds SET released_at=now(),released_by=$2,release_note=$3 WHERE id=$1', [h.id, by, note]);
        const e = (await t.query<EarningRow>('SELECT * FROM vendor_earnings WHERE id=$1', [h.earning_id])).rows[0];
        await earningEvent(t, e, by, 'hold_released', `${h.kind}: ${note}`);
        const synced = await syncEarning(t, e.id, by, `Hold released (${h.kind}).`);
        return { released: true, state: synced?.state };
      });
    },
    /**
     * Allocate a recorded customer refund to the earning. kind: excess (overpayment returned),
     * fulfilment (packaging/delivery), product. bearer for product refunds: vendor or fendora.
     */
    async allocateRefund(secret: string | undefined, earningId: string, input: Record<string, unknown>) {
      const amount = int(input.amountKobo, 'refund amount', 1), kind = text(input.kind, 'refund type', 3, 20), note = text(input.note, 'allocation note', 10, 1000);
      if (!['excess', 'fulfilment', 'product'].includes(kind)) fail(400, 'INVALID_INPUT', 'Choose what the refund was for.');
      const bearer = kind === 'product' ? text(input.bearer, 'who bears the refund', 5, 10) : 'fendora';
      if (!['vendor', 'fendora'].includes(bearer)) fail(400, 'INVALID_INPUT', 'Choose who bears this refund.');
      const requestKey = uuid(input.requestKey);
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const e = (await t.query<EarningRow>('SELECT * FROM vendor_earnings WHERE id=$1 FOR UPDATE', [uuid(earningId)])).rows[0];
        if (!e) fail(404, 'NOT_FOUND', 'Earning not found.');
        const o = (await t.query<{ customer_id: string; vendor_id: string }>('SELECT customer_id,vendor_id FROM order_requests WHERE id=$1 FOR UPDATE', [e.order_id])).rows[0];
        if (by === o.customer_id || by === o.vendor_id) fail(403, 'SELF_REVIEW', 'Another operator must allocate this refund.');
        if ((await t.query('SELECT 1 FROM ledger_journals WHERE idempotency_key=$1', [`refund:${requestKey}`])).rows.length) return { earningId: e.id, duplicate: true };
        const live = (await t.query("SELECT 1 FROM vendor_payout_items i JOIN vendor_payouts p ON p.id=i.payout_id WHERE i.earning_id=$1 AND NOT i.released AND p.state IN ('pending_approval','approved','processing')", [e.id])).rows.length;
        if (live) fail(409, 'PAYOUT_IN_PROGRESS', 'A payout including this order is in progress. Wait for it to finish or cancel it first.');
        const refunded = (await t.query<{ total: string }>('SELECT coalesce(sum(r.amount_kobo),0)::text AS total FROM payment_refunds r JOIN payment_records p ON p.id=r.payment_id WHERE p.order_id=$1', [e.order_id])).rows[0];
        const unallocated = Number(refunded.total) - Number(e.refunds_allocated_kobo);
        if (amount > unallocated) fail(409, 'REFUND_NOT_RECORDED', 'Record the actual customer refund first; only recorded refunds can be allocated.');
        const paidOut = (await t.query("SELECT 1 FROM vendor_payout_items i JOIN vendor_payouts p ON p.id=i.payout_id WHERE i.earning_id=$1 AND NOT i.released AND p.state='paid'", [e.id])).rows.length > 0;
        let vendorDelta = 0, commissionDelta = 0;
        const lines: { account: 'customer_receipts' | 'refunds_paid' | 'fulfilment_revenue' | 'fendora_loss' | 'vendor_payable' | 'commission_revenue' | 'vendor_recovery_receivable'; amount: number; vendorId?: string }[] = [];
        if (kind === 'excess') {
          await t.query('UPDATE vendor_earnings SET excess_refunds_kobo=excess_refunds_kobo+$2 WHERE id=$1', [e.id, amount]);
        } else if (kind === 'fulfilment') {
          lines.push({ account: 'fulfilment_revenue', amount }, { account: 'refunds_paid', amount: -amount });
        } else if (bearer === 'fendora') {
          lines.push({ account: 'fendora_loss', amount }, { account: 'refunds_paid', amount: -amount });
        } else {
          const schedule = (await t.query<{ tiers: CommissionTier[] }>('SELECT tiers FROM commission_schedules WHERE id=$1', [e.commission_schedule_id])).rows[0];
          const base = Number(e.commission_base_kobo), before = Number(e.vendor_borne_refunds_kobo), after = before + amount;
          if (after >= base) fail(409, 'FULL_REFUND', 'This refund covers the whole product. Cancel/refund the order instead.');
          const commissionAt = (b: number) => calculateCommission(schedule, { quantity: e.quantity, customerSubtotalKobo: b }).commissionKobo;
          commissionDelta = commissionAt(base - before) - commissionAt(base - after);
          vendorDelta = amount - commissionDelta;
          lines.push({ account: paidOut ? 'vendor_recovery_receivable' : 'vendor_payable', amount: vendorDelta, vendorId: e.vendor_id }, { account: 'commission_revenue', amount: commissionDelta }, { account: 'refunds_paid', amount: -amount });
          await t.query('UPDATE vendor_earnings SET vendor_borne_refunds_kobo=$2,adjustments_kobo=adjustments_kobo-$3 WHERE id=$1', [e.id, after, paidOut ? 0 : vendorDelta]);
          if (paidOut) await t.query('INSERT INTO vendor_balance_adjustments(id,vendor_id,earning_id,amount_kobo,reason,created_by) VALUES($1,$2,$3,$4,$5,$6)', [randomUUID(), e.vendor_id, e.id, -vendorDelta, `Refund after payout on order ${e.order_id.slice(0, 8).toUpperCase()}: ${note}`, by]);
        }
        await t.query('UPDATE vendor_earnings SET refunds_allocated_kobo=refunds_allocated_kobo+$2 WHERE id=$1', [e.id, amount]);
        if (lines.length) await postJournal(t, { key: `refund:${requestKey}`, kind: `refund_${kind}`, earningId: e.id, orderId: e.order_id, vendorId: e.vendor_id, by, memo: `Refund allocated (${kind}, borne by ${bearer}): ${note}`, lines });
        else await postJournal(t, { key: `refund:${requestKey}`, kind: 'refund_excess', earningId: e.id, orderId: e.order_id, vendorId: e.vendor_id, by, memo: `Excess payment returned: ${note}`, lines: [] });
        await earningEvent(t, e, by, 'refund_allocated', note, { amountKobo: amount, kind, bearer, vendorDeltaKobo: -vendorDelta, commissionDeltaKobo: -commissionDelta, afterPayout: paidOut });
        const synced = await syncEarning(t, e.id, by, 'Refund allocated.');
        return { earningId: e.id, state: synced?.state, vendorReductionKobo: vendorDelta, commissionReductionKobo: commissionDelta, recoveryOpened: paidOut && vendorDelta > 0 };
      });
    },
    async waiveRecovery(secret: string | undefined, adjustmentId: string, input: Record<string, unknown>) {
      const note = text(input.note, 'waiver note', 10, 1000);
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const a = (await t.query<{ id: string; vendor_id: string; earning_id: string; amount_kobo: string; status: string }>('SELECT * FROM vendor_balance_adjustments WHERE id=$1 FOR UPDATE', [uuid(adjustmentId)])).rows[0];
        if (!a) fail(404, 'NOT_FOUND', 'Adjustment not found.');
        if (a.status !== 'open') fail(409, 'INVALID_STATE', 'Only an open recovery can be waived.');
        if ((await t.query("SELECT 1 FROM vendor_payout_items i JOIN vendor_payouts p ON p.id=i.payout_id WHERE i.adjustment_id=$1 AND NOT i.released AND p.state IN ('pending_approval','approved','processing')", [a.id])).rows.length) fail(409, 'PAYOUT_IN_PROGRESS', 'This recovery is part of a payout in progress.');
        await t.query("UPDATE vendor_balance_adjustments SET status='waived',closed_by=$2,closed_at=now() WHERE id=$1", [a.id, by]);
        await postJournal(t, { key: `waive:${a.id}`, kind: 'recovery_waived', earningId: a.earning_id, vendorId: a.vendor_id, by, memo: `Recovery waived: ${note}`, lines: [{ account: 'fendora_loss', amount: -Number(a.amount_kobo) }, { account: 'vendor_recovery_receivable', amount: Number(a.amount_kobo), vendorId: a.vendor_id }] });
        return { waived: true };
      });
    },
    async clearPayoutBlock(secret: string | undefined, earningId: string, input: Record<string, unknown>) {
      const note = text(input.note, 'note', 10, 1000);
      if (input.bankChecked !== true) fail(400, 'BANK_CHECK_REQUIRED', 'Confirm you checked why the transfer failed and that the bank details are right.');
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const e = (await t.query<EarningRow>('SELECT * FROM vendor_earnings WHERE id=$1 FOR UPDATE', [uuid(earningId)])).rows[0];
        if (!e) fail(404, 'NOT_FOUND', 'Earning not found.');
        if (!e.payout_block) return { state: e.state };
        await t.query('UPDATE vendor_earnings SET payout_block=NULL WHERE id=$1', [e.id]);
        await earningEvent(t, e, by, 'payout_block_cleared', note);
        return { state: (await syncEarning(t, e.id, by, 'Cleared for a new payout.'))?.state };
      });
    },
    async accounts(secret: string | undefined, status = 'pending_verification') {
      return tx(async t => {
        await actor(t, secret, 'admin');
        const rows = (await t.query<Account & { business_name: string | null; full_name: string; shared: boolean; identity_ok: boolean }>(`SELECT a.*,va.business_name,u.full_name,
          EXISTS(SELECT 1 FROM vendor_payout_accounts x WHERE x.account_fingerprint=a.account_fingerprint AND x.vendor_id<>a.vendor_id AND x.status IN ('pending_verification','verified')) AS shared,
          ${IDENTITY_APPROVED_SQL('a.vendor_id')} AS identity_ok
          FROM vendor_payout_accounts a JOIN users u ON u.id=a.vendor_id LEFT JOIN vendor_applications va ON va.user_id=a.vendor_id WHERE a.status=$1 ORDER BY a.created_at LIMIT 200`, [status])).rows;
        const ids = [...new Set(rows.map(a => a.vendor_id))];
        const docs = ids.length ? (await t.query<{ id: string; owner_id: string; status: string; created_at: Date }>(`SELECT id,owner_id,status,created_at FROM uploads WHERE owner_id=ANY($1::uuid[]) AND purpose='document' AND purged_at IS NULL ORDER BY created_at DESC`, [ids])).rows : [];
        return { accounts: rows.map(a => ({ id: a.id, vendorId: a.vendor_id, vendor: a.business_name, owner: a.full_name, bankName: a.bank_name, last4: a.account_last4, nameGiven: a.account_name_given, resolvedName: a.resolved_account_name,
          nameMatches: a.name_matches === true || ownerNamesMatch(a.resolved_account_name, a) === true ? true : a.name_matches, sharedWithAnotherVendor: a.shared, identityDocumentApproved: a.identity_ok,
          identityDocuments: docs.filter(d => d.owner_id === a.vendor_id).slice(0, 5).map(d => ({ id: d.id, status: d.status, uploadedAt: d.created_at })),
          status: a.status, version: a.version, submittedAt: a.created_at })) };
      });
    },
    /** Ask the vendor (in-app notification + email) to upload their ID so this bank account can be verified. Once a day per account. */
    async requestIdDocument(secret: string | undefined, accountId: string) {
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const a = (await t.query<Account>('SELECT * FROM vendor_payout_accounts WHERE id=$1', [uuid(accountId)])).rows[0];
        if (!a) fail(404, 'NOT_FOUND', 'Account not found.');
        if (a.status !== 'pending_verification') fail(409, 'INVALID_STATE', 'Only a pending account needs an ID.');
        const day = new Date().toISOString().slice(0, 10);
        const before = (await t.query('SELECT 1 FROM notifications WHERE user_id=$1 AND dedupe_key=$2', [a.vendor_id, `payout-id-request:${a.id}:${day}`])).rows.length;
        await notify(t, a.vendor_id, `payout-id-request:${a.id}:${day}`, 'Upload your ID so we can verify your bank account',
          `The name on your bank account (${a.bank_name} ••••${a.account_last4}) is not the same as the name on your Fendora account, so we need to see your ID before we can pay you there. Open Settings → Vendor readiness, upload a clear photo of your ID (national ID, driver’s licence, voter’s card or passport) and press Save. If the account is not yours, add one in your own or your business’s name in Settings → Getting paid.`,
          key, origin, true, '/vendor/settings');
        if (!before) await t.query('INSERT INTO operation_audit(id,actor_id,subject_id,action,note) VALUES($1,$2,$3,$4,$5)', [randomUUID(), by, a.id, 'payout_account_id_requested', 'Asked the vendor to upload their ID.']);
        return { sent: !before };
      });
    },
    async reviewAccount(secret: string | undefined, accountId: string, input: Record<string, unknown>) {
      const decision = text(input.decision, 'decision', 6, 8);
      let note = text(input.note, 'review note', 5, 1000);
      if (!['verified', 'rejected'].includes(decision)) fail(400, 'INVALID_INPUT', 'Verify or reject the account.');
      if (decision === 'verified') {
        // The bank name lookup can fail when the vendor submits (provider hiccup). Ask the bank again before
        // verifying, outside the review transaction, and store the result.
        const pending = await tx(async t => {
          await actor(t, secret, 'admin');
          return (await t.query<Account & { full_name: string; business_name: string | null }>(`SELECT a.*,u.full_name,va.business_name FROM vendor_payout_accounts a JOIN users u ON u.id=a.vendor_id
            LEFT JOIN vendor_applications va ON va.user_id=a.vendor_id WHERE a.id=$1 AND a.status='pending_verification' AND a.resolved_account_name IS NULL`, [uuid(accountId)])).rows[0];
        });
        if (pending) {
          const { accountNumber } = unseal(pending.account_number_sealed, key) as { accountNumber: string };
          const resolved = await resolveAccount(pending.bank_code, accountNumber);
          if (resolved) await tx(t => t.query('UPDATE vendor_payout_accounts SET resolved_account_name=$2,resolved_at=now(),name_matches=$3 WHERE id=$1 AND resolved_account_name IS NULL',
            [pending.id, resolved.accountName, ownerNamesMatch(resolved.accountName, pending)]));
        }
      }
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const a = (await t.query<Account>('SELECT * FROM vendor_payout_accounts WHERE id=$1 FOR UPDATE', [uuid(accountId)])).rows[0];
        if (!a) fail(404, 'NOT_FOUND', 'Account not found.');
        if (a.version !== version(input.version)) fail(409, 'STALE_VERSION', 'Reload the account.');
        if (a.status !== 'pending_verification') fail(409, 'INVALID_STATE', 'Only a pending account can be reviewed.');
        if (by === a.vendor_id) fail(403, 'SELF_REVIEW', 'You cannot verify your own payout account.');
        let ownership: string | null = null;
        if (decision === 'verified') {
          if (input.identityChecked !== true) fail(400, 'IDENTITY_CHECK_REQUIRED', 'Confirm you checked the account holder against the vendor.');
          const shared = (await t.query("SELECT 1 FROM vendor_payout_accounts WHERE account_fingerprint=$1 AND vendor_id<>$2 AND status IN ('pending_verification','verified')", [a.account_fingerprint, a.vendor_id])).rows.length;
          if (shared) fail(409, 'ACCOUNT_IN_USE', 'Another vendor uses this bank account. It cannot be verified.');
          if (!a.resolved_account_name) fail(409, 'NAME_NOT_RESOLVED', 'We asked the bank again and it still did not confirm the account holder’s name. Check the bank and account number with the vendor, or reject it so they can re-enter it.');
          // Re-check against the owner's own name and business name now, in case their profile name was corrected after submission.
          const owner = (await t.query<{ full_name: string; business_name: string | null }>('SELECT u.full_name,va.business_name FROM users u LEFT JOIN vendor_applications va ON va.user_id=u.id WHERE u.id=$1', [a.vendor_id])).rows[0];
          if (!a.name_matches && ownerNamesMatch(a.resolved_account_name, owner ?? {})) a.name_matches = true;
          // The reviewer has the approved ID document open and confirms the name on it is the bank's account holder.
          // Founder decision 2026-12-15: an approved ID is only required when the bank's name does not match.
          if (!a.name_matches) {
            const identity = (await t.query<{ ok: boolean }>(`SELECT ${IDENTITY_APPROVED_SQL('$1')} AS ok`, [a.vendor_id])).rows[0]?.ok;
            if (!identity) fail(409, 'IDENTITY_NOT_VERIFIED', 'The bank’s name does not match this vendor, so approve their ID document first (shown on this card). If they have not uploaded one, ask them to add it in Settings → Vendor readiness.');
          }
          if (!a.name_matches && input.idNameMatches === true) {
            if (note.trim().length < 5) fail(400, 'INVALID_INPUT', 'Add a review note.');
            input.documentedException = true;
            note = `Name on the vendor’s approved ID document matches the bank account holder (${a.resolved_account_name}). ${note}`.slice(0, 1000);
          }
          if (!a.name_matches && input.documentedException === true && note.trim().length < 40) fail(400, 'EXCEPTION_EVIDENCE_REQUIRED', 'The bank name does not match the vendor. Describe the evidence that this account belongs to the vendor (at least 40 characters), for example the CAC document or bank letter you checked.');
          ownership = a.name_matches ? 'name_match' : input.documentedException === true ? 'documented_exception' : fail(409, 'NAME_MISMATCH', 'The bank name does not match the vendor. Reject it, or record a documented exception with evidence.');
        }
        await t.query('UPDATE vendor_payout_accounts SET status=$2,ownership_check=$3,identity_checked=$4,reviewed_by=$5,reviewed_at=now(),review_note=$6,version=version+1 WHERE id=$1', [a.id, decision, ownership, decision === 'verified', by, note]);
        await t.query("INSERT INTO operation_audit(id,actor_id,subject_id,action,note) VALUES($1,$2,$3,$4,$5)", [randomUUID(), by, a.id, `payout_account_${decision}`, note]);
        await notify(t, a.vendor_id, `payout-account-review:${a.id}`, decision === 'verified' ? 'Your bank account is verified' : 'Your bank account could not be verified',
          decision === 'verified' ? `Fendora verified ${a.bank_name} ••••${a.account_last4} for your payouts.` : `Fendora could not verify ${a.bank_name} ••••${a.account_last4}: ${note} Please add another account in Settings → Getting paid.`,
          key, origin, true, '/vendor/settings#getting-paid');
        const earnings = (await t.query<{ id: string }>("SELECT id FROM vendor_earnings WHERE vendor_id=$1 AND state IN ('payout_on_hold','payout_eligible') ORDER BY id", [a.vendor_id])).rows;
        for (const e of earnings) await syncEarning(t, e.id, by, `Payout account ${decision}.`);
        return { id: a.id, status: decision };
      });
    },
    async createPayout(secret: string | undefined, input: Record<string, unknown>) {
      const vendorId = uuid(input.vendorId), requestKey = uuid(input.requestKey);
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const prior = (await t.query<Payout>('SELECT * FROM vendor_payouts WHERE request_key=$1', [requestKey])).rows[0];
        if (prior) { if (prior.vendor_id !== vendorId) fail(409, 'IDEMPOTENCY_CONFLICT', 'This request key was used for another payout.'); return { id: prior.id, reference: prior.reference, amountKobo: Number(prior.amount_kobo), state: prior.state, duplicate: true }; }
        requirePayoutsOn();
        if (by === vendorId) fail(403, 'SELF_REVIEW', 'You cannot pay yourself.');
        const account = await verifiedAccount(t, vendorId);
        if (!account) fail(409, 'BANK_ACCOUNT_NOT_VERIFIED', 'The vendor has no verified payout account.');
        const candidates = (await t.query<{ id: string }>("SELECT id FROM vendor_earnings WHERE vendor_id=$1 AND state IN ('payout_eligible','payout_on_hold') AND NOT is_test ORDER BY id FOR UPDATE", [vendorId])).rows;
        const items: { earningId?: string; adjustmentId?: string; amount: number }[] = [];
        for (const c of candidates) {
          const synced = await syncEarning(t, c.id, by, 'Checked for payout.');
          if (synced && synced.state === 'payout_eligible' && !eligibilityReasons(synced.facts).length && payableKobo(synced) > 0) items.push({ earningId: synced.id, amount: payableKobo(synced) });
        }
        if (!items.length) fail(409, 'NOTHING_ELIGIBLE', 'This vendor has no earnings ready for payout.');
        const recoveries = (await t.query<{ id: string; amount_kobo: string }>("SELECT id,amount_kobo FROM vendor_balance_adjustments WHERE vendor_id=$1 AND status='open' ORDER BY created_at FOR UPDATE", [vendorId])).rows;
        let total = items.reduce((s, i) => s + i.amount, 0);
        for (const r of recoveries) if (total + Number(r.amount_kobo) > 0) { items.push({ adjustmentId: r.id, amount: Number(r.amount_kobo) }); total += Number(r.amount_kobo); }
        if (total < 5_000) fail(409, 'BELOW_MINIMUM', 'Payouts must be at least ₦50 (the provider minimum).');
        const id = randomUUID(), method = payoutMethod(), reference = `FDP-${id.replaceAll('-', '').slice(0, 20).toUpperCase()}`;
        await t.query('INSERT INTO vendor_payouts(id,vendor_id,payout_account_id,amount_kobo,method,reference,request_key,requested_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [id, vendorId, account.id, total, method, reference, requestKey, by]);
        for (const i of items) await t.query('INSERT INTO vendor_payout_items(payout_id,earning_id,adjustment_id,amount_kobo) VALUES($1,$2,$3,$4)', [id, i.earningId ?? null, i.adjustmentId ?? null, i.amount]);
        for (const i of items) if (i.adjustmentId) await t.query('UPDATE vendor_balance_adjustments SET offset_payout_id=$2 WHERE id=$1', [i.adjustmentId, id]);
        await payoutEvent(t, { id, state: 'new' }, 'pending_approval', by, 'payout_requested', `${items.length} item(s), ${method}.`);
        for (const i of items) if (i.earningId) await syncEarning(t, i.earningId, by, `Added to payout ${reference}.`);
        return { id, reference, amountKobo: total, state: 'pending_approval', method };
      });
    },
    async approvePayout(secret: string | undefined, id: string, input: Record<string, unknown>) {
      const note = text(input.note ?? 'Approved.', 'note', 3, 1000);
      const approved = await tx(async t => {
        const by = await actor(t, secret, 'admin');
        const f = requireApprover(by);
        const p = await lockPayout(t, id, input.version);
        if (p.state !== 'pending_approval') fail(409, 'INVALID_STATE', 'Only a payout waiting for approval can be approved.');
        if (f.fourEyes && p.requested_by === by) fail(403, 'FOUR_EYES', 'Another person must approve a payout you created.');
        if (by === p.vendor_id) fail(403, 'SELF_REVIEW', 'You cannot approve your own payout.');
        await recheck(t, p, 'approval');
        if (p.method === 'manual_bank_transfer' && input.fundsConfirmed !== true) fail(400, 'FUNDS_CHECK_REQUIRED', 'Confirm Fendora’s settlement account holds the funds for this payout.');
        await t.query("UPDATE vendor_payouts SET state='approved',approved_by=$2,approved_at=now(),funds_confirmed_by=$3,version=version+1,updated_at=now() WHERE id=$1", [p.id, by, input.fundsConfirmed === true ? by : null]);
        if (p.method === 'manual_bank_transfer') await postTransit(t, p, by);
        await payoutEvent(t, p, 'approved', by, 'payout_approved', note, { fundsConfirmed: input.fundsConfirmed === true });
        return { p, by };
      });
      if (approved.p.method !== 'manual_bank_transfer') return execute(approved.p.id, approved.by);
      return { id: approved.p.id, state: 'approved', next: 'Send the bank transfer from Fendora’s account, then record it as paid with the bank reference.' };
    },
    async retryTransfer(secret: string | undefined, id: string) {
      const by = await tx(async t => { const by = await actor(t, secret, 'admin'); requireApprover(by); return by; });
      return execute(uuid(id), by);
    },
    async recordManualPaid(secret: string | undefined, id: string, input: Record<string, unknown>) {
      const bankReference = text(input.bankReference, 'bank transfer reference', 4, 80).toUpperCase(), note = text(input.note ?? 'Bank transfer confirmed.', 'note', 3, 1000);
      if (input.bankTransferChecked !== true) fail(400, 'BANK_CHECK_REQUIRED', 'Confirm the transfer left Fendora’s account to the verified vendor account.');
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        requireApprover(by);
        const p = await lockPayout(t, id, input.version);
        if (p.state === 'paid' && p.bank_reference === bankReference) return { id: p.id, state: 'paid', duplicate: true };
        if (p.method !== 'manual_bank_transfer' || p.state !== 'approved') fail(409, 'INVALID_STATE', 'Only an approved manual payout can be recorded as paid.');
        if ((await t.query('SELECT 1 FROM vendor_payouts WHERE bank_reference=$1 AND id<>$2', [bankReference, p.id])).rows.length) fail(409, 'REFERENCE_CONFLICT', 'This bank reference is already recorded on another payout.');
        await markPaid(t, p, by, note, bankReference);
        return { id: p.id, state: 'paid' };
      });
    },
    async markFailed(secret: string | undefined, id: string, input: Record<string, unknown>) {
      const reason = text(input.reason, 'failure reason', 5, 500);
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const p = await lockPayout(t, id, input.version);
        if (p.method !== 'manual_bank_transfer' || p.state !== 'approved') fail(409, 'INVALID_STATE', 'Provider transfers are failed by the provider; reconcile them instead.');
        await t.query("UPDATE vendor_payouts SET state='failed',failure_reason=$2,version=version+1,updated_at=now() WHERE id=$1", [p.id, reason]);
        await payoutEvent(t, p, 'failed', by, 'payout_failed', reason);
        await sharedRelease(t, p, 'failed', by, `Bank transfer failed: ${reason}`);
        return { id: p.id, state: 'failed' };
      });
    },
    async cancelPayout(secret: string | undefined, id: string, input: Record<string, unknown>) {
      const reason = text(input.reason, 'reason', 5, 500);
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const p = await lockPayout(t, id, input.version);
        // 'approved' is safe for provider transfers too: execute() only sends after claiming the payout under this same row lock.
        if (!(p.state === 'pending_approval' || p.state === 'approved')) fail(409, 'INVALID_STATE', 'This payout can no longer be cancelled.');
        await t.query("UPDATE vendor_payouts SET state='cancelled',failure_reason=$2,version=version+1,updated_at=now() WHERE id=$1", [p.id, reason]);
        await payoutEvent(t, p, 'cancelled', by, 'payout_cancelled', reason);
        await sharedRelease(t, p, 'cancelled', by, `Payout cancelled: ${reason}`);
        return { id: p.id, state: 'cancelled' };
      });
    },
    /** Ask the provider for the truth about a processing transfer (by our unique reference). */
    async reconcilePayout(secret: string | undefined, id: string) {
      const by = await tx(async t => actor(t, secret, 'admin'));
      return reconcileOne(uuid(id), by);
    },
    async adminPayouts(secret: string | undefined, query: URLSearchParams) {
      return tx(async t => {
        await actor(t, secret, 'admin');
        const state = query.get('state');
        const rows = (await t.query<Payout & { business_name: string | null; bank_name: string; account_last4: string }>(`SELECT p.*,va.business_name,a.bank_name,a.account_last4 FROM vendor_payouts p JOIN vendor_payout_accounts a ON a.id=p.payout_account_id
          LEFT JOIN vendor_applications va ON va.user_id=p.vendor_id ${state ? 'WHERE p.state=$1' : ''} ORDER BY p.requested_at DESC LIMIT 200`, state ? [state] : [])).rows;
        const ready = (await t.query<{ vendor_id: string; business_name: string | null; count: string; amount: string; bank_ok: boolean }>(`SELECT e.vendor_id,va.business_name,count(*)::text AS count,sum(greatest(e.vendor_earnings_kobo+e.adjustments_kobo,0))::text AS amount,
            EXISTS(SELECT 1 FROM vendor_payout_accounts a WHERE a.vendor_id=e.vendor_id AND a.status='verified') AS bank_ok
          FROM vendor_earnings e LEFT JOIN vendor_applications va ON va.user_id=e.vendor_id WHERE e.state='payout_eligible' GROUP BY e.vendor_id,va.business_name ORDER BY 4 DESC`)).rows;
        return {
          payouts: rows.map(p => ({ id: p.id, vendorId: p.vendor_id, vendor: p.business_name, amountKobo: Number(p.amount_kobo), method: p.method, state: p.state, reference: p.reference, bankName: p.bank_name, last4: p.account_last4, providerStatus: p.provider_status, bankReference: p.bank_reference, failureReason: p.failure_reason, requestedAt: p.requested_at, approvedAt: p.approved_at, completedAt: p.completed_at, version: p.version, requestedBy: p.requested_by, approvedBy: p.approved_by })),
          readyByVendor: ready.map(r => ({ vendorId: r.vendor_id, vendor: r.business_name, count: Number(r.count), amountKobo: Number(r.amount), bankVerified: r.bank_ok })),
        };
      });
    },
    async reconciliation(secret: string | undefined) {
      return tx(async t => {
        await actor(t, secret, 'admin');
        return reconciliationReport(t);
      });
    },
    async exportCsv(secret: string | undefined) {
      return tx(async t => {
        await actor(t, secret, 'admin');
        const rows = (await t.query<Record<string, unknown>>(`SELECT j.created_at,j.kind,j.idempotency_key,j.order_id,j.vendor_id,p.reference AS payout_reference,l.account,l.amount_kobo
          FROM ledger_journals j JOIN ledger_lines l ON l.journal_id=j.id LEFT JOIN vendor_payouts p ON p.id=j.payout_id ORDER BY j.created_at,j.id,l.account LIMIT 20000`)).rows;
        return csv(['created_at', 'kind', 'idempotency_key', 'order_id', 'vendor_id', 'payout_reference', 'account', 'amount_kobo'], rows.map(r => [r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at, r.kind, r.idempotency_key, r.order_id, r.vendor_id, r.payout_reference, r.account, r.amount_kobo]));
      });
    },
    async publishAgreement(secret: string | undefined, input: Record<string, unknown>) {
      const reference = text(input.legalReviewReference, 'legal review reference', 5, 300);
      if (input.confirm !== `PUBLISH VERSION ${AGREEMENT_DRAFT_VERSION}`) fail(400, 'CONFIRMATION_REQUIRED', `Type PUBLISH VERSION ${AGREEMENT_DRAFT_VERSION} to publish.`);
      const noticeDays = int(input.noticeDays ?? 0, 'notice days', 0, 90);
      if (openDecisions.length) fail(409, 'AGREEMENT_DECISIONS_OPEN', `The agreement draft still has open decisions: ${openDecisions.join(' ')}`);
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        requireApprover(by);
        const schedule = (await t.query<{ id: string }>("SELECT id FROM commission_schedules WHERE status='active' LIMIT 1")).rows[0];
        if (!schedule) fail(409, 'NO_ACTIVE_SCHEDULE', 'No active commission schedule.');
        const hash = createHash('sha256').update(AGREEMENT_DRAFT_BODY).digest('hex');
        const existing = (await t.query<{ id: string; body_sha256: string }>('SELECT id,body_sha256 FROM vendor_agreement_versions WHERE version=$1', [AGREEMENT_DRAFT_VERSION])).rows[0];
        if (existing) { if (existing.body_sha256 !== hash) fail(409, 'VERSION_EXISTS', 'This version number is already published with different text. Publish a new version.'); return { id: existing.id, version: AGREEMENT_DRAFT_VERSION, duplicate: true }; }
        const id = randomUUID();
        await t.query("UPDATE vendor_agreement_versions SET status='retired' WHERE status='published'");
        await t.query('INSERT INTO vendor_agreement_versions(id,version,title,body,body_sha256,commission_schedule_id,notice_days,legal_review_reference,published_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)', [id, AGREEMENT_DRAFT_VERSION, AGREEMENT_DRAFT_TITLE, AGREEMENT_DRAFT_BODY, hash, schedule.id, noticeDays, reference, by]);
        await t.query("INSERT INTO operation_audit(id,actor_id,subject_id,action,note) VALUES($1,$2,$3,'vendor_agreement_published',$4)", [randomUUID(), by, id, `Version ${AGREEMENT_DRAFT_VERSION} sha256 ${hash}; legal review: ${reference}`]);
        return { id, version: AGREEMENT_DRAFT_VERSION, bodySha256: hash };
      });
    },
    async draftAgreement(secret: string | undefined) {
      return tx(async t => {
        await actor(t, secret, 'admin');
        return { version: AGREEMENT_DRAFT_VERSION, title: AGREEMENT_DRAFT_TITLE, body: AGREEMENT_DRAFT_BODY, openDecisions, bodySha256: createHash('sha256').update(AGREEMENT_DRAFT_BODY).digest('hex'), published: !!(await t.query('SELECT 1 FROM vendor_agreement_versions WHERE version=$1', [AGREEMENT_DRAFT_VERSION])).rows.length };
      });
    },

    // ---------------- provider callbacks ----------------
    /** Paystack Transfer Approval URL: approve only a transfer we initiated, for the exact amount, still eligible. */
    async approveTransferRequest(payload: Record<string, unknown>) {
      const reference = String(payload.reference ?? '').toUpperCase(), amount = Number(payload.amount);
      if (!/^FDP-[A-Z0-9-]{8,60}$/.test(reference) || !Number.isSafeInteger(amount)) return false;
      return tx(async t => {
        const p = (await t.query<Payout>('SELECT * FROM vendor_payouts WHERE reference=$1 FOR UPDATE', [reference])).rows[0];
        if (!p || p.state !== 'processing' || p.method !== 'paystack_transfer' || Number(p.amount_kobo) !== amount) return false;
        const account = await verifiedAccount(t, p.vendor_id);
        if (!account || account.id !== p.payout_account_id || (payload.recipient_code && account.provider_recipient_code !== payload.recipient_code)) return false;
        await payoutEvent(t, p, 'processing', null, 'transfer_approval_answered', 'Approved by Fendora’s transfer approval check.');
        return true;
      });
    },
    async acceptWebhook(provider: string, event: PayoutWebhook) {
      const id = randomUUID();
      const inserted = (await db.query<{ id: string }>('INSERT INTO payout_webhook_events(id,provider,event_key,event_type,reference,payload) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(provider,event_key) DO NOTHING RETURNING id', [id, provider, event.key, event.eventType, event.reference, JSON.stringify(event.payload)])).rows[0];
      return inserted?.id ?? (await db.query<{ id: string }>('SELECT id FROM payout_webhook_events WHERE provider=$1 AND event_key=$2', [provider, event.key])).rows[0]?.id ?? null;
    },
    processWebhook: (id: string) => processWebhook(id),
    reconcilePayoutSystem: (id: string) => reconcileOne(id, null),
    execute,
  };

  async function reconcileOne(id: string, by: string | null) {
    const p = (await db.query<Payout>('SELECT * FROM vendor_payouts WHERE id=$1', [id])).rows[0];
    if (!p) fail(404, 'NOT_FOUND', 'Payout not found.');
    if (p.state !== 'processing' && p.state !== 'paid') return { id, state: p.state };
    const outcome = await verifyTransfer(p.reference);
    if (p.state === 'paid') {
      if (outcome?.providerStatus === 'reversed') return reverse(p, by, 'Reconciliation: provider reports the transfer reversed.');
      return { id, state: 'paid', providerStatus: outcome?.providerStatus ?? 'unknown' };
    }
    if (outcome === null && p.initiated_at && Date.now() - new Date(p.initiated_at).getTime() < 10 * 60_000) return { id, state: 'processing', providerStatus: 'not_found_yet' };
    return sharedApply(p, outcome, by, 'Reconciliation');
  }
  async function reverse(p: Payout, by: string | null, note: string) {
    return db.transaction(async t => {
      const current = (await t.query<Payout>('SELECT * FROM vendor_payouts WHERE id=$1 FOR UPDATE', [p.id])).rows[0];
      if (current.state !== 'paid' && current.state !== 'processing') return { id: p.id, state: current.state };
      if (current.state === 'processing') {
        await t.query("UPDATE vendor_payouts SET state='failed',failure_reason=$2,version=version+1,updated_at=now() WHERE id=$1", [p.id, note.slice(0, 300)]);
        await payoutEvent(t, current, 'failed', by, 'payout_failed', note);
        await sharedRelease(t, current, 'failed', by, note);
        return { id: p.id, state: 'failed' };
      }
      await t.query("UPDATE vendor_payouts SET state='reversed',failure_reason=$2,version=version+1,updated_at=now() WHERE id=$1", [p.id, note.slice(0, 300)]);
      await payoutEvent(t, current, 'reversed', by, 'payout_reversed', note);
      await sharedRelease(t, current, 'reversed', by, note);
      return { id: p.id, state: 'reversed' };
    });
  }
  async function processWebhook(id: string) {
    const claimed = (await db.query<{ id: string; event_type: string; reference: string; payload: Record<string, unknown> }>(`UPDATE payout_webhook_events SET status='processing',attempts=attempts+1,next_attempt_at=now()+interval '5 minutes',last_error=NULL
      WHERE id=$1 AND status IN ('pending','failed','processing') AND next_attempt_at<=now() RETURNING id,event_type,reference,payload`, [uuid(id)])).rows[0];
    if (!claimed) return { processed: false };
    try {
      let result = 'ignored';
      if (claimed.event_type.startsWith('transfer.')) {
        const p = (await db.query<Payout>('SELECT * FROM vendor_payouts WHERE reference=$1', [claimed.reference])).rows[0];
        if (p) {
          // Never trust the webhook body for the outcome: confirm with the provider by reference.
          const outcome = await verifyTransfer(p.reference);
          if (claimed.event_type === 'transfer.reversed' || outcome?.providerStatus === 'reversed') { await reverse(p, null, 'Provider reported the transfer reversed.'); result = 'reversed'; }
          else if (p.state === 'processing' && outcome && outcome.status !== 'pending' && outcome.status !== 'unknown' && outcome.status !== 'otp') { await sharedApply(p, outcome, null, `Webhook ${claimed.event_type}`); result = outcome.status; }
          else if (p.state === 'processing') throw Error('Provider has not confirmed the final transfer status yet.');
        }
      } else {
        result = await disputeEvent(claimed.event_type, claimed.reference, claimed.payload);
      }
      await db.query("UPDATE payout_webhook_events SET status=$2,processed_at=now(),next_attempt_at='infinity'::timestamptz WHERE id=$1", [claimed.id, result === 'ignored' ? 'ignored' : 'processed']);
      return { processed: true, result };
    } catch (error) {
      await db.query("UPDATE payout_webhook_events SET status='failed',last_error=$2,next_attempt_at=now()+(LEAST(attempts,12)*interval '5 minutes') WHERE id=$1", [claimed.id, error instanceof Error ? error.message.slice(0, 300) : 'failed']);
      throw error;
    }
  }
  async function disputeEvent(type: string, paymentReference: string, payload: Record<string, unknown>) {
    return db.transaction(async t => {
      const e = (await t.query<EarningRow>(`SELECT e.* FROM vendor_earnings e JOIN payment_attempts a ON a.order_id=e.order_id WHERE a.reference=$1 LIMIT 1`, [paymentReference])).rows[0];
      if (!e) return 'ignored';
      const providerRef = `paystack:${String(payload.disputeId ?? paymentReference)}`;
      if (type === 'charge.dispute.resolve') {
        const h = (await t.query<{ id: string }>("SELECT id FROM earning_holds WHERE kind='chargeback' AND provider_reference=$1 AND released_at IS NULL FOR UPDATE", [providerRef])).rows[0];
        // A resolved dispute is NOT released automatically: if the merchant lost, a refund allocation is needed. Flag it for review.
        if (h) await earningEvent(t, e, null, 'chargeback_resolved_at_provider', `Provider resolved the dispute (${String(payload.resolution ?? payload.status ?? 'unknown')}). Review and release or allocate the refund.`);
        return 'processed';
      }
      await t.query("INSERT INTO earning_holds(id,earning_id,kind,reason,provider_reference) VALUES($1,$2,'chargeback',$3,$4) ON CONFLICT(kind,provider_reference) WHERE provider_reference IS NOT NULL DO NOTHING",
        [randomUUID(), e.id, 'Customer’s bank opened a chargeback/dispute with the payment provider.', providerRef]);
      await syncEarning(t, e.id, null, 'Chargeback opened at the payment provider.');
      return 'processed';
    });
  }
  // Hoisted helpers shared by the service methods above.
  async function sharedRelease(t: Sql, p: Payout, to: 'failed' | 'cancelled' | 'reversed', by: string | null, note: string) {
    const items = (await t.query<{ earning_id: string | null; adjustment_id: string | null; amount_kobo: string }>('SELECT earning_id,adjustment_id,amount_kobo FROM vendor_payout_items WHERE payout_id=$1 AND NOT released', [p.id])).rows;
    const earnings = items.filter(i => i.earning_id).reduce((s, i) => s + Number(i.amount_kobo), 0);
    const offsets = items.filter(i => i.adjustment_id).reduce((s, i) => s + Number(i.amount_kobo), 0);
    if (to === 'reversed') {
      await postJournal(t, { key: `reversal:${p.id}`, kind: 'payout_reversed', payoutId: p.id, vendorId: p.vendor_id, by, memo: `Payout ${p.reference} reversed.`,
        lines: [{ account: 'payout_bank', amount: Number(p.amount_kobo) }, { account: 'vendor_payable', amount: -earnings, vendorId: p.vendor_id }, { account: 'vendor_recovery_receivable', amount: -offsets, vendorId: p.vendor_id }] });
    } else if ((await t.query('SELECT 1 FROM ledger_journals WHERE idempotency_key=$1', [`transit:${p.id}`])).rows.length) {
      await postJournal(t, { key: `transit-undo:${p.id}`, kind: 'payout_not_sent', payoutId: p.id, vendorId: p.vendor_id, by, memo: `Payout ${p.reference} ${to}; nothing was paid.`,
        lines: [{ account: 'payouts_in_transit', amount: Number(p.amount_kobo) }, { account: 'vendor_payable', amount: -earnings, vendorId: p.vendor_id }, { account: 'vendor_recovery_receivable', amount: -offsets, vendorId: p.vendor_id }] });
    }
    await t.query('UPDATE vendor_payout_items SET released=true WHERE payout_id=$1', [p.id]);
    await t.query("UPDATE vendor_balance_adjustments SET status='open',offset_payout_id=NULL,closed_at=NULL,closed_by=NULL WHERE offset_payout_id=$1", [p.id]);
    for (const item of items) if (item.earning_id) {
      if (to !== 'cancelled') await t.query('UPDATE vendor_earnings SET payout_block=$2 WHERE id=$1', [item.earning_id, to]);
      await syncEarning(t, item.earning_id, by, note);
    }
  }
  async function sharedApply(p: Payout, outcome: TransferOutcome | null, by: string | null, source: string) {
    return db.transaction(async t => {
      const current = (await t.query<Payout>('SELECT * FROM vendor_payouts WHERE id=$1 FOR UPDATE', [p.id])).rows[0];
      if (current.state !== 'processing') return { id: current.id, state: current.state };
      if (outcome === null || outcome.status === 'failed') {
        const reason = outcome === null ? 'The provider has no record of this transfer.' : (outcome.reason ?? 'Transfer failed at the provider.');
        await t.query("UPDATE vendor_payouts SET state='failed',failure_reason=$2,provider_status=$3,version=version+1,updated_at=now() WHERE id=$1", [p.id, reason.slice(0, 300), outcome?.providerStatus ?? 'not_found']);
        await payoutEvent(t, current, 'failed', by, 'payout_failed', `${source}: ${outcome?.providerStatus ?? 'not found'}`);
        await sharedRelease(t, current, 'failed', by, 'Bank transfer failed.');
        return { id: p.id, state: 'failed' };
      }
      if (outcome.status === 'success') {
        await t.query("UPDATE vendor_payouts SET state='paid',completed_at=now(),provider_status=$2,version=version+1,updated_at=now() WHERE id=$1", [p.id, outcome.providerStatus]);
        await postJournal(t, { key: `paid:${p.id}`, kind: 'payout_paid', payoutId: p.id, vendorId: p.vendor_id, by, memo: `Payout ${p.reference} confirmed paid by the provider.`,
          lines: [{ account: 'payouts_in_transit', amount: Number(p.amount_kobo) }, { account: 'payout_bank', amount: -Number(p.amount_kobo) }] });
        await t.query("UPDATE vendor_balance_adjustments SET status='offset',closed_at=now() WHERE offset_payout_id=$1 AND status='open'", [p.id]);
        await payoutEvent(t, current, 'paid', by, 'payout_paid', `${source}: provider confirmed success.`);
        const items = (await t.query<{ earning_id: string | null }>('SELECT earning_id FROM vendor_payout_items WHERE payout_id=$1 AND NOT released', [p.id])).rows;
        for (const i of items) if (i.earning_id) await syncEarning(t, i.earning_id, by, 'Payout paid.');
        return { id: p.id, state: 'paid' };
      }
      await t.query('UPDATE vendor_payouts SET provider_status=$2,provider_transfer_code=coalesce($3,provider_transfer_code),updated_at=now() WHERE id=$1', [p.id, outcome.providerStatus, outcome.transferCode ?? null]);
      return { id: p.id, state: 'processing', providerStatus: outcome.providerStatus };
    });
  }
}

export function csv(header: string[], rows: unknown[][]) {
  const cell = (v: unknown) => { const s = v === null || v === undefined ? '' : v instanceof Date ? v.toISOString() : String(v); const safe = /^[=+\-@]/.test(s) ? `'${s}` : s; return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe; };
  return [header, ...rows].map(r => r.map(cell).join(',')).join('\n') + '\n';
}

async function statementCsv(t: Sql, vendorId: string) {
  const rows = (await t.query<EarningRow & { title: string | null; payout_reference: string | null }>(`SELECT e.*,p.title,(SELECT vp.reference FROM vendor_payout_items i JOIN vendor_payouts vp ON vp.id=i.payout_id WHERE i.earning_id=e.id AND NOT i.released LIMIT 1) AS payout_reference
    FROM vendor_earnings e JOIN order_requests o ON o.id=e.order_id LEFT JOIN product_variants v ON v.id=o.product_variant_id LEFT JOIN products p ON p.id=v.product_id
    WHERE e.vendor_id=$1 AND NOT e.is_test ORDER BY e.created_at`, [vendorId])).rows;
  const adjustments = (await t.query<{ created_at: Date; amount_kobo: string; reason: string; status: string }>('SELECT created_at,amount_kobo,reason,status FROM vendor_balance_adjustments WHERE vendor_id=$1 ORDER BY created_at', [vendorId])).rows;
  const naira = (k: number) => (k / 100).toFixed(2);
  return csv(['date', 'type', 'order', 'product', 'quantity', 'sale_price_ngn', 'fendora_fee_ngn', 'adjustments_ngn', 'your_earnings_ngn', 'status', 'payout_reference'], [
    ...rows.map(r => [r.payment_verified_at, 'sale', r.order_id.slice(0, 8).toUpperCase(), r.title ?? 'Product', r.quantity, naira(Number(r.commission_base_kobo)), naira(Number(r.commission_kobo)), naira(Number(r.adjustments_kobo)), naira(payableKobo(r)), r.state, r.payout_reference ?? '']),
    ...adjustments.map(a => [a.created_at, 'adjustment', '', a.reason, '', '', '', naira(Number(a.amount_kobo)), naira(Number(a.amount_kobo)), a.status, '']),
  ]);
}

/** Checks that should all come back empty. Never prints bank or customer details. */
export async function reconciliationReport(t: Sql) {
  const started = (await t.query<{ value: string }>("SELECT value FROM payout_settings WHERE key='ledger_started_at'")).rows[0]?.value ?? null;
  const unbalanced = (await t.query<{ id: string }>('SELECT journal_id AS id FROM ledger_lines GROUP BY journal_id HAVING sum(amount_kobo)<>0 LIMIT 50')).rows;
  const missing = started ? (await t.query<{ id: string }>(`SELECT o.id FROM order_requests o WHERE o.payment_verified AND NOT EXISTS(SELECT 1 FROM vendor_earnings e WHERE e.order_id=o.id)
    AND EXISTS(SELECT 1 FROM order_events ev WHERE ev.order_id=o.id AND ev.event_type IN ('online_payment_verified','payment_verified','test_payment_simulated') AND ev.created_at>=$1) LIMIT 50`, [started])).rows : [];
  const payableDrift = (await t.query<{ id: string; ledger: string; expected: string }>(`SELECT * FROM (SELECT e.id,
      coalesce((SELECT -sum(l.amount_kobo) FROM ledger_lines l JOIN ledger_journals j ON j.id=l.journal_id WHERE l.account='vendor_payable' AND j.earning_id=e.id),0)::text AS ledger,
      (CASE WHEN e.state='order_cancelled' THEN 0 ELSE e.vendor_earnings_kobo+e.adjustments_kobo END)::text AS expected
    FROM vendor_earnings e WHERE NOT e.is_test) d WHERE d.ledger<>d.expected LIMIT 50`)).rows;
  const stuck = (await t.query<{ reference: string; initiated_at: Date | null }>("SELECT reference,initiated_at FROM vendor_payouts WHERE state='processing' AND initiated_at<now()-interval '1 day' LIMIT 50")).rows;
  const paidWithOpenRefunds = (await t.query<{ order_id: string }>("SELECT order_id FROM vendor_earnings WHERE state='refund_pending' AND paid_at IS NOT NULL LIMIT 50")).rows;
  const amountMismatch = (await t.query<{ order_id: string }>(`SELECT e.order_id FROM vendor_earnings e WHERE NOT e.is_test AND e.hold_reasons ? 'amount_mismatch' LIMIT 50`)).rows;
  const failedWebhooks = Number((await t.query<{ n: string }>("SELECT count(*)::text AS n FROM payout_webhook_events WHERE status='failed'")).rows[0].n);
  const totals = (await t.query<{ account: string; total: string }>('SELECT account,sum(amount_kobo)::text AS total FROM ledger_lines GROUP BY account ORDER BY account')).rows;
  const providerPaid = (await t.query<{ total: string }>("SELECT coalesce(sum(amount_kobo),0)::text AS total FROM vendor_payouts WHERE state='paid'")).rows[0];
  const bankLedger = Number(totals.find(r => r.account === 'payout_bank')?.total ?? 0);
  return {
    ledgerStartedAt: started,
    trialBalanceKobo: totals.reduce((s, r) => s + Number(r.total), 0),
    accounts: totals.map(r => ({ account: r.account, balanceKobo: Number(r.total) })),
    payoutsPaidKobo: Number(providerPaid.total), payoutBankLedgerKobo: -bankLedger, payoutsMatchLedger: Number(providerPaid.total) === -bankLedger,
    issues: {
      unbalancedJournals: unbalanced.map(r => r.id), paidOrdersWithoutEarnings: missing.map(r => r.id), vendorPayableDrift: payableDrift.map(r => ({ earningId: r.id, ledgerKobo: Number(r.ledger), expectedKobo: Number(r.expected) })),
      payoutsProcessingOverADay: stuck.map(r => r.reference), refundsAfterPayout: paidWithOpenRefunds.map(r => r.order_id), amountMismatches: amountMismatch.map(r => r.order_id), failedWebhooks,
    },
  };
}

export async function processPendingPayoutWork(db: Database, key: string, limit = 10) {
  if (!payoutFlags().ledger) return { webhooks: 0, reconciled: 0 };
  const service = payouts(db, key);
  const due = (await db.query<{ id: string }>("SELECT id FROM payout_webhook_events WHERE status IN ('pending','failed','processing') AND next_attempt_at<=now() ORDER BY received_at LIMIT $1", [limit])).rows;
  let webhooks = 0, reconciled = 0;
  for (const d of due) { try { if ((await service.processWebhook(d.id)).processed) webhooks++; } catch { /* retried later */ } }
  if (payoutFlags().payouts) {
    const stale = (await db.query<{ id: string }>("SELECT id FROM vendor_payouts WHERE state='processing' AND method<>'manual_bank_transfer' AND updated_at<now()-interval '15 minutes' ORDER BY updated_at LIMIT $1", [limit])).rows;
    for (const s of stale) { try { await db.query('UPDATE vendor_payouts SET updated_at=now() WHERE id=$1', [s.id]); await service.reconcilePayoutSystem(s.id); reconciled++; } catch { /* retried later */ } }
  }
  return { webhooks, reconciled };
}
