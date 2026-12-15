// Vendor earnings ledger: records commission and vendor earnings when a payment is verified, keeps
// each earning's financial state in step with the order, delivery, refunds and holds, and posts
// balanced, idempotent ledger journals. Nothing here moves money.
//
// Earning states (server-controlled; every change is an append-only vendor_earning_events row):
//   earnings_pending → delivery_verified → payout_eligible → payout_processing → payout_paid
//   side paths: payout_on_hold, payout_failed, payout_reversed, order_cancelled, refund_pending, disputed
import { randomUUID } from 'node:crypto';
import type { Sql } from './database.ts';
import { balances } from './refunds.ts';
import { calculateCommission, factsFromQuote, CommissionError, type CommissionTier } from './commission.ts';

export type EarningState = 'earnings_pending' | 'delivery_verified' | 'payout_eligible' | 'payout_processing' | 'payout_paid' | 'payout_on_hold' | 'payout_failed' | 'payout_reversed' | 'order_cancelled' | 'refund_pending' | 'disputed';
export type HoldReason =
  | 'test_payment' | 'payment_not_verified' | 'amount_mismatch' | 'financial_hold' | 'commission_rate_undecided' | 'agreement_not_accepted'
  | 'bank_account_not_verified' | 'vendor_not_approved' | 'identity_not_verified' | 'fraud_review' | 'manual_hold' | 'release_window'
  | 'delivery_unverified' | 'refund_open' | 'dispute_open' | 'order_not_active';

export function payoutFlags() {
  const hours = Number(process.env.PAYOUT_RELEASE_HOURS ?? '48');
  return {
    ledger: process.env.PAYOUT_LEDGER_ENABLED === 'true',
    payouts: process.env.PAYOUTS_ENABLED === 'true',
    arrangementApproved: process.env.PAYOUT_PROVIDER_ARRANGEMENT_APPROVED === 'true',
    automated: process.env.PAYOUT_AUTOMATED_TRANSFERS === 'true',
    fourEyes: process.env.PAYOUT_FOUR_EYES !== 'false',
    approvers: new Set((process.env.PAYOUT_APPROVER_IDS ?? '').split(',').map(v => v.trim().toLowerCase()).filter(v => /^[0-9a-f-]{36}$/.test(v))),
    releaseHours: Number.isFinite(hours) && hours >= 0 && hours <= 24 * 60 ? hours : 48,
  };
}

// ---------- ledger -------------------------------------------------------------------------------
export type LedgerAccount = 'customer_receipts' | 'vendor_payable' | 'commission_revenue' | 'promo_subsidy_expense' | 'fulfilment_revenue' | 'payouts_in_transit' | 'payout_bank' | 'refunds_paid' | 'fendora_loss' | 'vendor_recovery_receivable';
export type LedgerLine = { account: LedgerAccount; amount: number; vendorId?: string | null };
/** Debits are positive, credits negative. Returns false if this idempotency key was already posted. */
export async function postJournal(tx: Sql, j: { key: string; kind: string; memo: string; earningId?: string | null; payoutId?: string | null; orderId?: string | null; vendorId?: string | null; by?: string | null; lines: LedgerLine[] }) {
  const lines = j.lines.filter(l => l.amount !== 0);
  if (lines.some(l => !Number.isSafeInteger(l.amount))) throw Error('Ledger amounts must be whole kobo.');
  if (lines.reduce((s, l) => s + l.amount, 0) !== 0) throw Error(`Ledger journal ${j.key} does not balance.`);
  const id = randomUUID();
  const inserted = (await tx.query('INSERT INTO ledger_journals(id,idempotency_key,kind,earning_id,payout_id,order_id,vendor_id,memo,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(idempotency_key) DO NOTHING RETURNING id',
    [id, j.key, j.kind, j.earningId ?? null, j.payoutId ?? null, j.orderId ?? null, j.vendorId ?? null, j.memo.slice(0, 500), j.by ?? null])).rows.length > 0;
  if (!inserted) return false;
  for (const l of lines) await tx.query('INSERT INTO ledger_lines(id,journal_id,account,vendor_id,amount_kobo) VALUES($1,$2,$3,$4,$5)', [randomUUID(), id, l.account, l.vendorId ?? null, l.amount]);
  return true;
}

// ---------- earnings -----------------------------------------------------------------------------
export type EarningRow = {
  id: string; order_id: string; vendor_id: string; commission_schedule_id: string; commission_schedule_version: number; quantity: number;
  customer_paid_kobo: string; customer_product_paid_kobo: string; vendor_funded_discount_kobo: string; fendora_funded_discount_kobo: string;
  commission_base_kobo: string; commission_kobo: string; vendor_earnings_kobo: string; packaging_kobo: string; delivery_kobo: string;
  breakdown: Record<string, unknown>; calculation_status: 'ok' | 'rate_undecided'; is_test: boolean; payment_verified_at: Date; state: EarningState; hold_reasons: HoldReason[];
  adjustments_kobo: string; refunds_allocated_kobo: string; excess_refunds_kobo: string; vendor_borne_refunds_kobo: string; payout_block: 'failed' | 'reversed' | null;
  delivery_verified_at: Date | null; delivery_evidence: string | null; eligible_at: Date | null; paid_at: Date | null; version: number; created_at: Date; updated_at: Date;
};
const PAID_EVENTS = ['online_payment_verified', 'payment_verified', 'test_payment_simulated'];

/** What the vendor is owed for this earning now: earnings plus adjustments (never below zero here). */
export function payableKobo(e: Pick<EarningRow, 'vendor_earnings_kobo' | 'adjustments_kobo'>) {
  return Math.max(0, Number(e.vendor_earnings_kobo) + Number(e.adjustments_kobo));
}

/** Record when the ledger was first switched on (once). Orders paid earlier stay outside it. */
export async function ensureLedgerStarted(tx: Pick<Sql, 'query'>) {
  await tx.query(`INSERT INTO payout_settings(key,value) VALUES('ledger_started_at',to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) ON CONFLICT(key) DO NOTHING`);
}

export async function ledgerStartedAt(tx: Pick<Sql, 'query'>) {
  const row = (await tx.query<{ value: string }>("SELECT value FROM payout_settings WHERE key='ledger_started_at'")).rows[0];
  return row ? new Date(row.value) : null;
}

/** Create the earnings record for a paid order, once. Returns null for unpaid, pre-ledger or already-recorded orders. */
export async function recordEarning(tx: Sql, orderId: string, by: string | null = null): Promise<EarningRow | null> {
  const existing = (await tx.query<EarningRow>('SELECT * FROM vendor_earnings WHERE order_id=$1', [orderId])).rows[0];
  if (existing) return existing;
  const o = (await tx.query<{ id: string; vendor_id: string; quantity: number; payment_verified: boolean; accepted_quote_id: string | null; accepted_total_kobo: string | null; product_snapshot: Record<string, unknown> }>(
    'SELECT id,vendor_id,quantity,payment_verified,accepted_quote_id,accepted_total_kobo,product_snapshot FROM order_requests WHERE id=$1', [orderId])).rows[0];
  if (!o?.payment_verified || !o.accepted_quote_id || !o.accepted_total_kobo) return null;
  const paid = (await tx.query<{ created_at: Date; event_type: string }>(`SELECT created_at,event_type FROM order_events WHERE order_id=$1 AND event_type = ANY($2) ORDER BY created_at LIMIT 1`, [orderId, PAID_EVENTS])).rows[0];
  const started = await ledgerStartedAt(tx);
  if (!paid || !started || new Date(paid.created_at).getTime() < started.getTime()) return null;
  const quote = (await tx.query<{ details: Record<string, unknown> }>('SELECT details FROM order_quotes WHERE id=$1', [o.accepted_quote_id])).rows[0];
  const schedule = (await tx.query<{ id: string; version: number; tiers: CommissionTier[] }>("SELECT id,version,tiers FROM commission_schedules WHERE status='active' AND effective_from<=$1 ORDER BY version DESC LIMIT 1", [paid.created_at])).rows[0]
    ?? (await tx.query<{ id: string; version: number; tiers: CommissionTier[] }>("SELECT id,version,tiers FROM commission_schedules WHERE status='active' ORDER BY version DESC LIMIT 1")).rows[0];
  if (!quote || !schedule) return null;
  const facts = factsFromQuote(quote.details, o.product_snapshot ?? {}, o.quantity);
  let result;
  try { result = calculateCommission(schedule, facts); }
  catch (error) { if (error instanceof CommissionError) { console.error(JSON.stringify({ event: 'commission_calculation_failed', orderId })); return null; } throw error; }
  const isTest = paid.event_type === 'test_payment_simulated';
  const id = randomUUID();
  await tx.query(`INSERT INTO vendor_earnings(id,order_id,vendor_id,commission_schedule_id,commission_schedule_version,quote_id,quantity,customer_paid_kobo,customer_product_paid_kobo,
    vendor_funded_discount_kobo,fendora_funded_discount_kobo,commission_base_kobo,commission_kobo,vendor_earnings_kobo,packaging_kobo,delivery_kobo,breakdown,calculation_status,is_test,payment_verified_at,state)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,'earnings_pending') ON CONFLICT(order_id) DO NOTHING`,
  [id, orderId, o.vendor_id, schedule.id, schedule.version, o.accepted_quote_id, o.quantity, Number(o.accepted_total_kobo), result.customerProductPaidKobo,
    result.vendorFundedDiscountKobo, result.fendoraFundedDiscountKobo, result.commissionBaseKobo, result.commissionKobo, result.vendorEarningsKobo, result.packagingKobo, result.deliveryKobo,
    JSON.stringify({ lines: result.lines, facts, undecidedReason: result.undecidedReason ?? null }), result.status, isTest, paid.created_at]);
  const row = (await tx.query<EarningRow>('SELECT * FROM vendor_earnings WHERE order_id=$1', [orderId])).rows[0];
  if (row.id !== id) return row; // a concurrent writer won; its journal is the one that counts
  await tx.query("INSERT INTO vendor_earning_events(id,earning_id,from_state,to_state,actor_id,event_type,reason,details) VALUES($1,$2,'payment_verified','earnings_pending',$3,'earnings_recorded',$4,$5)",
    [randomUUID(), id, by, 'Payment verified. Commission and vendor earnings recorded; nothing is paid to the vendor until delivery is verified.', JSON.stringify({ commissionKobo: result.commissionKobo, vendorEarningsKobo: result.vendorEarningsKobo, scheduleVersion: schedule.version })]);
  if (!isTest) {
    const fulfilment = result.packagingKobo + result.deliveryKobo, accepted = Number(o.accepted_total_kobo);
    await postJournal(tx, { key: `accrual:${orderId}`, kind: 'earnings_accrual', earningId: id, orderId, vendorId: o.vendor_id, by,
      memo: `Payment verified for order ${orderId.slice(0, 8).toUpperCase()}: vendor earnings and commission recorded (not paid).`,
      lines: [
        { account: 'customer_receipts', amount: accepted },
        { account: 'promo_subsidy_expense', amount: result.fendoraFundedDiscountKobo },
        { account: 'vendor_payable', amount: -result.vendorEarningsKobo, vendorId: o.vendor_id },
        { account: 'commission_revenue', amount: -result.commissionKobo },
        { account: 'fulfilment_revenue', amount: -(accepted - result.customerProductPaidKobo) },
      ] });
    // Packaging + delivery in the accepted total should equal the quote; any difference sits in fulfilment revenue and is flagged by reconciliation.
    if (accepted - result.customerProductPaidKobo !== fulfilment) console.error(JSON.stringify({ event: 'earning_fulfilment_mismatch', orderId }));
  }
  return row;
}

// ---------- facts and state ----------------------------------------------------------------------
export type EarningFacts = {
  isTest: boolean; orderState: string; paymentVerified: boolean; financialHold: boolean; acceptedTotalKobo: number;
  receivedKobo: number; refundedKobo: number; refundsAllocatedKobo: number; excessRefundsKobo: number;
  remedyOpen: boolean; disputeOpen: boolean; fraudOrManualHold: 'fraud_review' | 'manual_hold' | null;
  hasShipment: boolean; shipmentVerified: boolean; manualVerification: boolean; deliveryVerifiedAt: Date | null; deliveryEvidence: string | null;
  vendorApproved: boolean; identityVerified: boolean; agreementAccepted: boolean; bankVerified: boolean; calculationOk: boolean;
  livePayoutState: string | null; paidOut: boolean; payoutBlock: 'failed' | 'reversed' | null; now: number; releaseHours: number;
};

/** Every reason this earning cannot be paid right now, ignoring any payout it is already in. */
export function eligibilityReasons(f: EarningFacts): HoldReason[] {
  const r: HoldReason[] = [];
  if (f.isTest) r.push('test_payment');
  if (!f.paymentVerified) r.push('payment_not_verified');
  if (f.receivedKobo - f.excessRefundsKobo !== f.acceptedTotalKobo) r.push('amount_mismatch');
  if (f.financialHold) r.push('financial_hold');
  if (['cancelled', 'refunded', 'returned', 'unavailable'].includes(f.orderState)) r.push('order_not_active');
  if (f.disputeOpen) r.push('dispute_open');
  if (f.remedyOpen || f.refundedKobo > f.refundsAllocatedKobo) r.push('refund_open');
  if (f.fraudOrManualHold) r.push(f.fraudOrManualHold);
  if (!f.calculationOk) r.push('commission_rate_undecided');
  if (!(f.shipmentVerified || (!f.hasShipment && f.manualVerification && f.orderState === 'delivered') || (f.hasShipment && f.manualVerification && process.env.LOGISTICS_ENABLED !== 'true' && f.orderState === 'delivered'))) r.push('delivery_unverified');
  else if (f.deliveryVerifiedAt && f.deliveryVerifiedAt.getTime() + f.releaseHours * 3_600_000 > f.now) r.push('release_window');
  if (!f.vendorApproved) r.push('vendor_not_approved');
  if (!f.identityVerified) r.push('identity_not_verified');
  if (!f.agreementAccepted) r.push('agreement_not_accepted');
  if (!f.bankVerified) r.push('bank_account_not_verified');
  return r;
}

export function deriveState(f: EarningFacts): { state: EarningState; holds: HoldReason[] } {
  const reasons = eligibilityReasons(f);
  if (f.isTest) return { state: 'payout_on_hold', holds: ['test_payment'] };
  if (f.livePayoutState && f.livePayoutState !== 'paid') return { state: 'payout_processing', holds: [] };
  if (f.disputeOpen) return { state: 'disputed', holds: ['dispute_open'] };
  if (f.remedyOpen || f.refundedKobo > f.refundsAllocatedKobo) return { state: 'refund_pending', holds: ['refund_open'] };
  if (f.paidOut) return { state: 'payout_paid', holds: [] };
  if (f.payoutBlock === 'reversed') return { state: 'payout_reversed', holds: reasons };
  if (f.payoutBlock === 'failed') return { state: 'payout_failed', holds: reasons };
  if (reasons.includes('order_not_active') || !f.paymentVerified) return { state: 'order_cancelled', holds: [] };
  if (reasons.includes('delivery_unverified')) return { state: 'earnings_pending', holds: reasons.filter(x => x !== 'delivery_unverified') };
  return reasons.length ? { state: 'payout_on_hold', holds: reasons } : { state: 'payout_eligible', holds: [] };
}

/**
 * A vendor's identity counts as checked once Fendora has approved any verification document they
 * uploaded (Settings → Vendor readiness). It used to require the vendor to press Save again after
 * approval (vendor_profiles.document_id), so approved vendors stayed "not approved" here forever.
 * Founder decision 2026-12-15: an ID is only required when the bank's account name does not match the
 * owner's or business name. Later the same day: the name match itself became a warning only, so any bank
 * account an admin verified also satisfies identity for payouts.
 */
export const IDENTITY_APPROVED_SQL = (vendorParam: string) => `EXISTS(SELECT 1 FROM uploads idu WHERE idu.owner_id=${vendorParam} AND idu.purpose='document' AND idu.status='approved' AND idu.purged_at IS NULL)`;
export async function earningFacts(tx: Sql, e: EarningRow, now = Date.now()): Promise<EarningFacts> {
  const row = (await tx.query<{
    state: string; payment_verified: boolean; financial_hold: boolean; accepted_total_kobo: string | null; remedy_open: boolean;
    shipment_state: string | null; shipment_verified_at: Date | null; shipment_how: string | null; manual_at: Date | null; manual_method: string | null;
    vendor_status: string | null; identity_ok: boolean; agreement_ok: boolean; bank_ok: boolean; dispute_open: boolean; other_hold: string | null;
    live_state: string | null; paid_out: boolean;
  }>(`SELECT o.state,o.payment_verified,o.financial_hold,o.accepted_total_kobo::text,
      EXISTS(SELECT 1 FROM order_remedies r WHERE r.order_id=o.id AND r.status IN ('requested','approved')) AS remedy_open,
      s.state AS shipment_state,s.verified_at AS shipment_verified_at,
      (SELECT se.event_type FROM shipment_events se WHERE se.shipment_id=s.id AND se.event_type IN ('delivery_verified','delivery_exception_approved') ORDER BY se.created_at DESC LIMIT 1) AS shipment_how,
      dv.created_at AS manual_at,dv.method AS manual_method,
      va.status AS vendor_status,
      (${IDENTITY_APPROVED_SQL('$2')} OR EXISTS(SELECT 1 FROM vendor_payout_accounts npa WHERE npa.vendor_id=$2 AND npa.status='verified' )) AS identity_ok,
      EXISTS(SELECT 1 FROM vendor_agreement_acceptances a JOIN vendor_agreement_versions v ON v.id=a.agreement_id WHERE a.vendor_id=$2 AND v.commission_schedule_id=$3) AS agreement_ok,
      EXISTS(SELECT 1 FROM vendor_payout_accounts pa WHERE pa.vendor_id=$2 AND pa.status='verified') AS bank_ok,
      EXISTS(SELECT 1 FROM earning_holds h WHERE h.earning_id=$4 AND h.released_at IS NULL AND h.kind IN ('dispute','chargeback')) AS dispute_open,
      (SELECT h.kind FROM earning_holds h WHERE h.earning_id=$4 AND h.released_at IS NULL AND h.kind IN ('fraud','manual') ORDER BY h.kind LIMIT 1) AS other_hold,
      (SELECT p.state FROM vendor_payout_items i JOIN vendor_payouts p ON p.id=i.payout_id WHERE i.earning_id=$4 AND NOT i.released AND p.state<>'paid' LIMIT 1) AS live_state,
      EXISTS(SELECT 1 FROM vendor_payout_items i JOIN vendor_payouts p ON p.id=i.payout_id WHERE i.earning_id=$4 AND NOT i.released AND p.state='paid') AS paid_out
    FROM order_requests o
    LEFT JOIN shipments s ON s.order_id=o.id
    LEFT JOIN delivery_verifications dv ON dv.order_id=o.id
    LEFT JOIN vendor_applications va ON va.user_id=$2
    WHERE o.id=$1`, [e.order_id, e.vendor_id, e.commission_schedule_id, e.id])).rows[0];
  const ledger = await balances(tx, e.order_id);
  const received = ledger.rows.filter(p => p.status === 'verified').reduce((s, p) => s + Number(p.received_kobo), 0);
  const refunded = ledger.rows.reduce((s, p) => s + Number(p.refunded_kobo), 0);
  const shipmentVerified = row.shipment_state === 'delivery_verified' && !!row.shipment_verified_at;
  const verifiedAt = shipmentVerified ? row.shipment_verified_at : row.manual_at;
  return {
    isTest: e.is_test, orderState: row.state, paymentVerified: row.payment_verified, financialHold: row.financial_hold, acceptedTotalKobo: Number(row.accepted_total_kobo ?? 0),
    receivedKobo: received, refundedKobo: refunded, refundsAllocatedKobo: Number(e.refunds_allocated_kobo), excessRefundsKobo: Number(e.excess_refunds_kobo),
    remedyOpen: row.remedy_open, disputeOpen: row.dispute_open, fraudOrManualHold: row.other_hold === 'fraud' ? 'fraud_review' : row.other_hold === 'manual' ? 'manual_hold' : null,
    hasShipment: row.shipment_state !== null, shipmentVerified, manualVerification: !!row.manual_at,
    deliveryVerifiedAt: verifiedAt ? new Date(verifiedAt) : null,
    deliveryEvidence: shipmentVerified ? (row.shipment_how === 'delivery_exception_approved' ? 'logistics_documented_exception' : 'logistics_recipient_confirmation') : row.manual_method,
    vendorApproved: row.vendor_status === 'approved', identityVerified: row.identity_ok, agreementAccepted: row.agreement_ok, bankVerified: row.bank_ok,
    calculationOk: e.calculation_status === 'ok', livePayoutState: row.live_state, paidOut: row.paid_out, payoutBlock: e.payout_block, now, releaseHours: payoutFlags().releaseHours,
  };
}

/** Reverse whatever is left of an earning's accrual when the whole order is cancelled/refunded before payout. */
async function reverseRemaining(tx: Sql, e: EarningRow, by: string | null) {
  const sums = (await tx.query<{ account: LedgerAccount; total: string }>(`SELECT l.account,sum(l.amount_kobo)::text AS total FROM ledger_lines l JOIN ledger_journals j ON j.id=l.journal_id
    WHERE j.earning_id=$1 AND l.account IN ('customer_receipts','vendor_payable','commission_revenue','promo_subsidy_expense','fulfilment_revenue') GROUP BY l.account`, [e.id])).rows;
  const lines: LedgerLine[] = sums.map(s => ({ account: s.account, amount: -Number(s.total), vendorId: s.account === 'vendor_payable' ? e.vendor_id : null })).filter(l => l.amount !== 0);
  if (!lines.length) return;
  // The money itself went back through the recorded payment refunds; this journal moves it out of receipts into refunds paid.
  const receipts = lines.find(l => l.account === 'customer_receipts');
  if (receipts) { lines.splice(lines.indexOf(receipts), 1, { account: 'refunds_paid', amount: receipts.amount }); }
  await postJournal(tx, { key: `cancellation:${e.id}`, kind: 'earnings_reversal', earningId: e.id, orderId: e.order_id, vendorId: e.vendor_id, by,
    memo: 'Order cancelled or fully refunded before payout: vendor earnings and commission reversed.', lines });
}

/**
 * Bring one earning's state in line with the facts. Safe to call any number of times (from request
 * hooks, the worker sweep, and immediately before every payout step).
 */
export async function syncEarning(tx: Sql, earningId: string, by: string | null = null, why = '', touch = false): Promise<(EarningRow & { facts: EarningFacts }) | null> {
  const e = (await tx.query<EarningRow>('SELECT * FROM vendor_earnings WHERE id=$1 FOR UPDATE', [earningId])).rows[0];
  if (!e) return null;
  const f = await earningFacts(tx, e);
  const next = deriveState(f);
  // A whole-order refund with nothing left received is allocated automatically and reverses the accrual.
  if (next.state === 'refund_pending' && !f.remedyOpen && !f.disputeOpen && !f.livePayoutState && !f.paidOut && ['cancelled', 'refunded'].includes(f.orderState) && f.receivedKobo - f.refundedKobo === 0 && f.refundedKobo > 0) {
    await tx.query('UPDATE vendor_earnings SET refunds_allocated_kobo=$2 WHERE id=$1', [e.id, f.refundedKobo]);
    return syncEarning(tx, earningId, by, why || 'Whole order refunded.', touch);
  }
  if (next.state === 'order_cancelled' && !e.is_test) await reverseRemaining(tx, e, by);
  const holds = JSON.stringify(next.holds), deliveryAt = f.deliveryVerifiedAt;
  const changed = next.state !== e.state || holds !== JSON.stringify(e.hold_reasons) || (deliveryAt?.getTime() ?? null) !== (e.delivery_verified_at ? new Date(e.delivery_verified_at).getTime() : null);
  if (!changed) { if (touch) await tx.query('UPDATE vendor_earnings SET updated_at=now() WHERE id=$1', [e.id]); return { ...e, facts: f }; }
  // Delivery verification is recorded as its own event so the audit trail shows the step even when eligibility follows at once.
  if (deliveryAt && !e.delivery_verified_at) {
    await tx.query("INSERT INTO vendor_earning_events(id,earning_id,from_state,to_state,actor_id,event_type,reason,details) VALUES($1,$2,$3,'delivery_verified',$4,'delivery_verified',$5,$6)",
      [randomUUID(), e.id, e.state, by, 'Delivery independently verified.', JSON.stringify({ evidence: f.deliveryEvidence })]);
  }
  await tx.query(`UPDATE vendor_earnings SET state=$2,hold_reasons=$3,delivery_verified_at=$4,delivery_evidence=$5,
    eligible_at=CASE WHEN $2='payout_eligible' AND eligible_at IS NULL THEN now() WHEN $2<>'payout_eligible' AND $2<>'payout_processing' AND $2<>'payout_paid' THEN NULL ELSE eligible_at END,
    paid_at=CASE WHEN $2='payout_paid' AND paid_at IS NULL THEN now() ELSE paid_at END,version=version+1,updated_at=now() WHERE id=$1`,
  [e.id, next.state, holds, deliveryAt, f.deliveryEvidence]);
  if (next.state !== e.state) {
    await tx.query('INSERT INTO vendor_earning_events(id,earning_id,from_state,to_state,actor_id,event_type,reason,details) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
      [randomUUID(), e.id, deliveryAt && !e.delivery_verified_at ? 'delivery_verified' : e.state, next.state, by, 'state_changed', why.slice(0, 1000), JSON.stringify({ holds: next.holds })]);
  }
  return { ...(await tx.query<EarningRow>('SELECT * FROM vendor_earnings WHERE id=$1', [e.id])).rows[0], facts: f };
}

/**
 * Called inside existing order transactions (payment verified, delivery, remedies, refunds). It
 * never breaks the caller: any failure rolls back to a savepoint and the worker sweep retries.
 * Off unless PAYOUT_LEDGER_ENABLED=true.
 */
export async function payoutHook(tx: Sql, orderId: string, by: string | null = null, why = '') {
  if (!payoutFlags().ledger) return;
  await tx.query('SAVEPOINT payout_hook');
  try {
    await ensureLedgerStarted(tx);
    const e = await recordEarning(tx, orderId, by);
    if (e) await syncEarning(tx, e.id, by, why);
    await tx.query('RELEASE SAVEPOINT payout_hook');
  } catch (error) {
    await tx.query('ROLLBACK TO SAVEPOINT payout_hook');
    console.error(JSON.stringify({ event: 'payout_hook_failed', orderId, message: error instanceof Error ? error.message.slice(0, 200) : 'unknown' }));
  }
}

/** Worker sweep: record missing earnings and refresh time-dependent or stale states. Small batches (Workers CPU). */
export async function sweepEarnings(db: { transaction<T>(fn: (tx: Sql) => Promise<T>): Promise<T>; query: Sql['query'] }, limit = 20) {
  if (!payoutFlags().ledger) return { recorded: 0, synced: 0 };
  await ensureLedgerStarted(db);
  const started = await ledgerStartedAt(db);
  if (!started) return { recorded: 0, synced: 0 };
  // Random order so an order that can never be recorded (logged) cannot starve the rest of the batch.
  const missing = (await db.query<{ id: string }>(`SELECT o.id FROM order_requests o WHERE o.payment_verified AND NOT EXISTS(SELECT 1 FROM vendor_earnings e WHERE e.order_id=o.id)
    AND EXISTS(SELECT 1 FROM order_events ev WHERE ev.order_id=o.id AND ev.event_type = ANY($1) AND ev.created_at>=$2) ORDER BY random() LIMIT $3`, [PAID_EVENTS, started, Math.min(limit, 5)])).rows;
  let recorded = 0, synced = 0;
  for (const m of missing) if (await db.transaction(tx => recordEarning(tx, m.id))) recorded++;
  // Request hooks keep earnings current; the sweep only re-checks time-dependent ones (release window)
  // every 15 minutes and everything else every 6 hours, a few at a time (Hyperdrive free-plan query budget).
  const stale = (await db.query<{ id: string }>(`SELECT id FROM vendor_earnings WHERE state IN ('earnings_pending','payout_on_hold','refund_pending','disputed','payout_eligible','delivery_verified','payout_failed','payout_reversed')
    AND (updated_at < now()-interval '6 hours' OR (hold_reasons ? 'release_window' AND updated_at < now()-interval '15 minutes'))
    ORDER BY updated_at LIMIT $1`, [Math.min(limit, 5)])).rows;
  for (const s of stale) { await db.transaction(tx => syncEarning(tx, s.id, null, 'Scheduled check.', true)); synced++; }
  return { recorded, synced };
}
