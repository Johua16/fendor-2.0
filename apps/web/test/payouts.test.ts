import { currentPolicies } from '../src/lib/legal/policy-versions.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fixture } from './order-fixture.ts';
import { checkout } from '../src/lib/server/checkout.ts';
import { fulfilment } from '../src/lib/server/fulfilment.ts';
import { refunds } from '../src/lib/server/refunds.ts';
import { remedies } from '../src/lib/server/remedies.ts';
import { payouts, namesMatch, reconciliationReport } from '../src/lib/server/payouts.ts';
import { payoutsResponse } from '../src/lib/server/http-payouts.ts';
import { deriveState, eligibilityReasons, earningFacts, sweepEarnings, type EarningFacts } from '../src/lib/server/payout-ledger.ts';
import { calculateCommission, validateTiers, FOUNDER_SCHEDULE_V1_TIERS, FOUNDER_SCHEDULE_V2_TIERS, CommissionError } from '../src/lib/server/commission.ts';
import { sandboxBank, parsePaystackPayoutEvent } from '../src/lib/server/payout-providers.ts';
import { digest, token } from '../src/lib/server/security.ts';
import { AGREEMENT_DRAFT_BODY } from '../src/lib/legal/vendor-agreement-draft.ts';
import { identity } from '../src/lib/server/identity.ts';

const KEY = 'ab'.repeat(32);
const schedule = { tiers: FOUNDER_SCHEDULE_V1_TIERS };
const naira = (n: number) => Math.round(n * 100);

// ---------------------------------------------------------------- commission (pure)
test('founder commission table: 10% up to ₦100,000 inclusive, 3% above', () => {
  for (const [price, fee, vendor] of [[10_000, 1_000, 9_000], [50_000, 5_000, 45_000], [100_000, 10_000, 90_000], [150_000, 4_500, 145_500], [250_000, 7_500, 242_500], [1_000, 100, 900]]) {
    const r = calculateCommission(schedule, { quantity: 1, customerSubtotalKobo: naira(price) });
    assert.equal(r.status, 'ok');
    assert.equal(r.commissionKobo, naira(fee), `fee for ₦${price}`);
    assert.equal(r.vendorEarningsKobo, naira(vendor), `vendor for ₦${price}`);
  }
});
test('the discontinuity just above ₦100,000 is preserved, not smoothed', () => {
  const at = calculateCommission(schedule, { quantity: 1, customerSubtotalKobo: 10_000_000 });
  const above = calculateCommission(schedule, { quantity: 1, customerSubtotalKobo: 10_000_001 });
  assert.equal(at.commissionKobo, 1_000_000);
  assert.equal(above.commissionKobo, 300_000); // 3% of ₦100,000.01 = ₦3,000.0003 → rounds to ₦3,000.00
  assert.ok(above.vendorEarningsKobo - at.vendorEarningsKobo === 700_001);
});
test('schedule version 1: below ₦1,000 has no rate: the sale is flagged for a founder decision, never guessed', () => {
  const r = calculateCommission(schedule, { quantity: 1, customerSubtotalKobo: 99_999 });
  assert.equal(r.status, 'rate_undecided');
  assert.equal(r.commissionKobo, 0);
  assert.match(r.undecidedReason ?? '', /founder/i);
});
test('half-up rounding per unit, in integer kobo', () => {
  // ₦1,234.55 at 10% = 12,345.5 kobo → 12,346
  assert.equal(calculateCommission(schedule, { quantity: 1, customerSubtotalKobo: 123_455 }).commissionKobo, 12_346);
  // ₦1,234.54 at 10% = 12,345.4 kobo → 12,345
  assert.equal(calculateCommission(schedule, { quantity: 1, customerSubtotalKobo: 123_454 }).commissionKobo, 12_345);
});
test('tier is chosen per unit, not by the order total', () => {
  const r = calculateCommission(schedule, { quantity: 2, customerSubtotalKobo: naira(120_000) });
  assert.equal(r.commissionKobo, naira(12_000));
  // uneven split: the remainder kobo are spread one per unit, deterministically
  const odd = calculateCommission(schedule, { quantity: 3, customerSubtotalKobo: 1_000_001 });
  assert.deepEqual(odd.lines.map(l => [l.units, l.unitKobo]), [[1, 333_333], [2, 333_334]]);
  assert.equal(odd.lines.reduce((s, l) => s + l.units * l.unitKobo, 0), 1_000_001);
});
test('vendor-funded discounts lower the commission base; Fendora-funded discounts do not touch the vendor', () => {
  const vendorPromo = calculateCommission(schedule, { quantity: 1, customerSubtotalKobo: naira(105_000), promoDiscountKobo: naira(10_500), promoFundedBy: 'vendor' });
  assert.equal(vendorPromo.commissionBaseKobo, naira(94_500));
  assert.equal(vendorPromo.commissionKobo, naira(9_450)); // moved into the 10% tier
  const fendoraPromo = calculateCommission(schedule, { quantity: 1, customerSubtotalKobo: naira(50_000), promoDiscountKobo: naira(5_000), promoFundedBy: 'fendora' });
  assert.equal(fendoraPromo.commissionBaseKobo, naira(50_000));
  assert.equal(fendoraPromo.vendorEarningsKobo, naira(45_000));
  assert.equal(fendoraPromo.fendoraFundedDiscountKobo, naira(5_000));
  assert.equal(fendoraPromo.customerProductPaidKobo, naira(45_000));
  const fendoraFlash = calculateCommission(schedule, { quantity: 2, customerSubtotalKobo: naira(80_000), listUnitPriceKobo: naira(50_000), flashSaleFundedBy: 'fendora' });
  assert.equal(fendoraFlash.commissionBaseKobo, naira(100_000));
  assert.equal(fendoraFlash.fendoraFundedDiscountKobo, naira(20_000));
  const vendorFlash = calculateCommission(schedule, { quantity: 1, customerSubtotalKobo: naira(40_000), listUnitPriceKobo: naira(50_000), flashSaleFundedBy: 'vendor' });
  assert.equal(vendorFlash.commissionKobo, naira(4_000));
  assert.throws(() => calculateCommission(schedule, { quantity: 1, customerSubtotalKobo: 100_000, promoDiscountKobo: 100, promoFundedBy: null }), CommissionError);
  assert.equal(calculateCommission(schedule, { quantity: 1, customerSubtotalKobo: naira(10_000), packagingKobo: naira(2_000), deliveryKobo: naira(5_000) }).commissionKobo, naira(1_000));
});
test('commission tiers must be contiguous with an open top tier', () => {
  assert.doesNotThrow(() => validateTiers(FOUNDER_SCHEDULE_V1_TIERS));
  assert.throws(() => validateTiers([{ minUnitKobo: 100_000, maxUnitKobo: 10_000_000, rateBps: 1000 }, { minUnitKobo: 10_000_002, maxUnitKobo: null, rateBps: 300 }]), CommissionError);
  assert.throws(() => validateTiers([{ minUnitKobo: 100_000, maxUnitKobo: 10_000_000, rateBps: 1000 }]), CommissionError);
});

// ---------------------------------------------------------------- state rules (pure)
const baseFacts: EarningFacts = {
  isTest: false, orderState: 'delivered', paymentVerified: true, financialHold: false, acceptedTotalKobo: 100, receivedKobo: 100, refundedKobo: 0, refundsAllocatedKobo: 0, excessRefundsKobo: 0,
  remedyOpen: false, disputeOpen: false, fraudOrManualHold: null, hasShipment: true, shipmentVerified: true, manualVerification: false, deliveryVerifiedAt: new Date(0), deliveryEvidence: 'x',
  vendorApproved: true, identityVerified: true, agreementAccepted: true, bankVerified: true, calculationOk: true, livePayoutState: null, paidOut: false, payoutBlock: null, now: Date.now(), releaseHours: 0,
};
test('a courier saying "delivered" is never enough: only verified delivery makes earnings eligible', () => {
  assert.equal(deriveState(baseFacts).state, 'payout_eligible');
  assert.equal(deriveState({ ...baseFacts, shipmentVerified: false, deliveryVerifiedAt: null }).state, 'earnings_pending');
  // A shipment exists but only the manual path was used while logistics is on: still pending.
  const before = process.env.LOGISTICS_ENABLED;
  process.env.LOGISTICS_ENABLED = 'true';
  try { assert.equal(deriveState({ ...baseFacts, shipmentVerified: false, manualVerification: true, deliveryVerifiedAt: new Date(0) }).state, 'earnings_pending'); }
  finally { if (before === undefined) delete process.env.LOGISTICS_ENABLED; else process.env.LOGISTICS_ENABLED = before; }
  // With logistics switched off, the controlled manual verification applies.
  assert.equal(deriveState({ ...baseFacts, shipmentVerified: false, manualVerification: true, deliveryVerifiedAt: new Date(0) }).state, 'payout_eligible');
  assert.equal(deriveState({ ...baseFacts, hasShipment: false, shipmentVerified: false, manualVerification: true, orderState: 'delivered' }).state, 'payout_eligible');
});
test('every payout requirement blocks eligibility on its own', () => {
  const cases: [Partial<EarningFacts>, string][] = [
    [{ agreementAccepted: false }, 'agreement_not_accepted'], [{ bankVerified: false }, 'bank_account_not_verified'], [{ identityVerified: false }, 'identity_not_verified'],
    [{ vendorApproved: false }, 'vendor_not_approved'], [{ calculationOk: false }, 'commission_rate_undecided'], [{ financialHold: true }, 'financial_hold'],
    [{ receivedKobo: 90 }, 'amount_mismatch'], [{ fraudOrManualHold: 'fraud_review' }, 'fraud_review'], [{ releaseHours: 48, deliveryVerifiedAt: new Date() }, 'release_window'],
  ];
  for (const [change, reason] of cases) {
    const d = deriveState({ ...baseFacts, ...change });
    assert.equal(d.state, 'payout_on_hold', reason);
    assert.ok(d.holds.includes(reason as never), reason);
  }
  assert.equal(deriveState({ ...baseFacts, disputeOpen: true }).state, 'disputed');
  assert.equal(deriveState({ ...baseFacts, remedyOpen: true }).state, 'refund_pending');
  assert.equal(deriveState({ ...baseFacts, refundedKobo: 10 }).state, 'refund_pending');
  assert.equal(deriveState({ ...baseFacts, orderState: 'refunded', refundedKobo: 100, refundsAllocatedKobo: 100 }).state, 'order_cancelled');
  assert.equal(deriveState({ ...baseFacts, isTest: true }).state, 'payout_on_hold');
  assert.equal(deriveState({ ...baseFacts, paidOut: true, refundedKobo: 50 }).state, 'refund_pending');
  assert.deepEqual(eligibilityReasons(baseFacts), []);
});
test('bank name matching and Paystack event parsing drop bank details', () => {
  assert.ok(namesMatch('ADA GIFTS LIMITED', ['Ada Gifts']));
  assert.ok(namesMatch('OKAFOR CHIOMA BLESSING', ['Chioma Okafor']));
  assert.ok(!namesMatch('JOHN DOE', ['Chioma Okafor', 'Ada Gifts']));
  const parsed = parsePaystackPayoutEvent(JSON.stringify({ event: 'transfer.success', data: { reference: 'fdp-abcdef1234567890abcd', status: 'success', amount: 100, transfer_code: 'TRF_1', recipient: { details: { account_number: '0123456789' } } } }));
  assert.equal(parsed?.reference, 'FDP-ABCDEF1234567890ABCD');
  assert.ok(!JSON.stringify(parsed).includes('0123456789'));
});
test('the bundled agreement draft matches the legal review document', async () => {
  const doc = await readFile(new URL('../../../docs/legal/vendor-marketplace-agreement-v1-DRAFT.md', import.meta.url), 'utf8');
  assert.ok(doc.includes(AGREEMENT_DRAFT_BODY), 'docs/legal draft must contain the exact body vendors would accept');
});

// ---------------------------------------------------------------- integration
const ENV = ['PAYOUT_LEDGER_ENABLED', 'PAYOUTS_ENABLED', 'PAYOUT_PROVIDER_ARRANGEMENT_APPROVED', 'PAYOUT_SANDBOX', 'PAYOUT_APPROVER_IDS', 'PAYOUT_RELEASE_HOURS', 'PAYOUT_FOUR_EYES', 'PAYOUT_AUTOMATED_TRANSFERS', 'LOGISTICS_ENABLED'];
const saved = Object.fromEntries(ENV.map(k => [k, process.env[k]]));
function restoreEnv() { for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } }

async function world(opts: { priceKobo?: number; flags?: boolean } = {}) {
  const f = await fixture();
  const finance = { id: randomUUID(), secret: token() };
  await f.db.query("INSERT INTO users(id,email,password_hash,email_verified_at,full_name) VALUES($1,$2,'fixture',now(),'Finance Officer')", [finance.id, `${finance.id}@example.com`]);
  await f.db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')", [finance.id]);
  await f.db.query("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')", [digest(finance.secret), finance.id]);
  await f.db.query("UPDATE users SET full_name='Ada Okafor' WHERE id=$1", [f.vendor.id]);
  await f.db.query("UPDATE vendor_applications SET business_name='Ada Gifts' WHERE user_id=$1", [f.vendor.id]);
  await f.db.query('UPDATE product_variants SET price_kobo=$1,stock_quantity=10', [opts.priceKobo ?? 5_000_000]);
  if (opts.flags !== false) {
    Object.assign(process.env, { PAYOUT_LEDGER_ENABLED: 'true', PAYOUTS_ENABLED: 'true', PAYOUT_PROVIDER_ARRANGEMENT_APPROVED: 'true', PAYOUT_SANDBOX: 'true', PAYOUT_APPROVER_IDS: finance.id, PAYOUT_RELEASE_HOURS: '0' });
  }
  delete process.env.PAYOUT_FOUR_EYES; delete process.env.LOGISTICS_ENABLED;
  sandboxBank.reset();
  const pay = checkout(f.db), ship = fulfilment(f.db, KEY), svc = payouts(f.db, KEY, '', { openDecisions: [] }), refund = refunds(f.db), remedy = remedies(f.db);
  const v = async (id: string) => (await f.db.query<{ version: number }>('SELECT version FROM order_requests WHERE id=$1', [id])).rows[0].version;
  async function paidOrder() {
    const order = await f.api.create(f.customer.secret, f.input()); const id = order.id; await f.seedDelivery(id);
    await f.api.change(f.vendor.secret, id, { version: 0 }, 'reserve');
    const price = opts.priceKobo ?? 5_000_000;
    const q = await pay.change(f.admin.secret, id, { version: 1, packagingKobo: 200_000, deliveryKobo: 500_000, fulfilmentChecked: true, fulfilmentPlan: 'Abuja route, gift wrap and preparation checked.' }, 'quote');
    await pay.change(f.customer.secret, id, { version: 2, quoteId: q.quoteId, totalKobo: price + 700_000 }, 'accept-quote');
    const r = await pay.change(f.admin.secret, id, { version: 3, bankReference: `IN-${id.slice(0, 8)}`, receivedKobo: price + 700_000, receiptNote: 'Actual transfer received' }, 'record-payment');
    await pay.change(f.admin.secret, id, { version: 4, paymentId: r.paymentId, bankReceiptChecked: true }, 'verify-payment');
    return { id, paymentId: r.paymentId, total: price + 700_000 };
  }
  async function deliver(id: string) {
    const note = 'Operational step checked.';
    await ship.advance(f.vendor.secret, id, { version: await v(id), note }, 'prepare', 'vendor');
    await ship.advance(f.vendor.secret, id, { version: await v(id), note }, 'ready', 'vendor');
    await ship.advance(f.admin.secret, id, { version: await v(id), note, assignedTo: f.admin.id, trackingReference: `RIDE-${id.slice(0, 6)}` }, 'dispatch', 'admin');
    const proof = randomUUID();
    await f.db.query("INSERT INTO uploads(id,owner_id,purpose,payload,bytes,status) VALUES($1,$2,'proof','x',1,'approved')", [proof, f.admin.id]);
    await ship.advance(f.admin.secret, id, { version: await v(id), note: 'Rider reported delivery with photo.', proofId: proof, proofChecked: true }, 'delivered', 'admin');
    return proof;
  }
  async function readyVendor() {
    await svc.publishAgreement(finance.secret, { confirm: 'PUBLISH VERSION 1', legalReviewReference: 'TEST counsel memo 1' }).catch(() => null);
    const a = await svc.vendorAgreement(f.vendor.secret);
    await svc.acceptAgreement(f.vendor.secret, { agreementId: a.agreement!.id, bodySha256: a.agreement!.bodySha256, accepted: true }, { ip: '203.0.113.9', userAgent: 'test' });
    await svc.submitPayoutAccount(f.vendor.secret, { bankCode: '058', accountNumber: '0123456789', accountName: 'Ada Gifts' });
    const acct = (await svc.accounts(f.admin.secret)).accounts[0];
    await svc.reviewAccount(f.admin.secret, acct.id, { version: acct.version, decision: 'verified', note: 'Name and CAC document checked.', identityChecked: true });
  }
  const earning = async (orderId: string) => (await f.db.query<{ id: string; state: string; hold_reasons: string[]; commission_kobo: string; vendor_earnings_kobo: string; adjustments_kobo: string }>('SELECT * FROM vendor_earnings WHERE order_id=$1', [orderId])).rows[0];
  return { ...f, finance, pay, ship, svc, refund, remedy, paidOrder, deliver, readyVendor, earning, v };
}

test('sandbox end to end: payment → earnings recorded → courier report → verified delivery → approval → transfer → webhook → paid', async () => {
  const w = await world();
  try {
    const { id } = await w.paidOrder();
    let e = await w.earning(id);
    assert.equal(e.state, 'earnings_pending');
    assert.equal(Number(e.commission_kobo), 500_000);
    assert.equal(Number(e.vendor_earnings_kobo), 4_500_000);
    // nothing moved at payment time
    assert.equal(sandboxBank.transfers.size, 0);
    const proof = await w.deliver(id);
    e = await w.earning(id);
    assert.equal(e.state, 'earnings_pending', 'a delivery report alone is not verification');
    const verify = { method: 'recipient_confirmed_by_call', evidenceUploadIds: [proof], evidenceChecked: true, note: 'Called the recipient; confirmed gift received intact.' };
    await assert.rejects(w.svc.verifyDelivery(w.admin.secret, id, verify), { code: 'FOUR_EYES' });
    await w.svc.verifyDelivery(w.finance.secret, id, verify);
    e = await w.earning(id);
    assert.equal(e.state, 'payout_on_hold');
    assert.ok(e.hold_reasons.includes('agreement_not_accepted') && e.hold_reasons.includes('bank_account_not_verified'));
    // agreement: unchecked box and stale hash are refused
    await assert.rejects(w.svc.acceptAgreement(w.vendor.secret, { agreementId: randomUUID(), bodySha256: 'a'.repeat(64), accepted: true }, { ip: null, userAgent: null }), { code: 'AGREEMENT_CHANGED' });
    await assert.rejects(w.svc.publishAgreement(w.admin.secret, { confirm: 'PUBLISH VERSION 1', legalReviewReference: 'TEST memo' }), { code: 'NOT_PAYOUT_APPROVER' });
    await w.readyVendor();
    const accepted = (await w.db.query('SELECT agreement_version,body_sha256,ip_address FROM vendor_agreement_acceptances')).rows[0];
    assert.equal(accepted.body_sha256, createHash('sha256').update(AGREEMENT_DRAFT_BODY).digest('hex'));
    await assert.rejects(w.db.query('UPDATE vendor_agreement_acceptances SET ip_address=NULL'), /append-only/);
    e = await w.earning(id);
    assert.equal(e.state, 'payout_eligible');
    // vendor API never exposes the account number
    assert.ok(!JSON.stringify(await w.svc.payoutAccount(w.vendor.secret)).includes('0123456789'));
    assert.ok(!JSON.stringify(await w.svc.accounts(w.admin.secret, 'verified')).includes('0123456789'));
    const key = randomUUID();
    const created = await w.svc.createPayout(w.admin.secret, { vendorId: w.vendor.id, requestKey: key });
    assert.equal(created.amountKobo, 4_500_000);
    assert.equal((await w.svc.createPayout(w.admin.secret, { vendorId: w.vendor.id, requestKey: key })).id, created.id, 'retrying the create returns the same payout');
    await assert.rejects(w.svc.createPayout(w.admin.secret, { vendorId: w.vendor.id, requestKey: randomUUID() }), { code: 'NOTHING_ELIGIBLE' });
    await assert.rejects(w.svc.approvePayout(w.admin.secret, created.id, { version: 0 }), { code: 'NOT_PAYOUT_APPROVER' });
    const approved = await w.svc.approvePayout(w.finance.secret, created.id, { version: 0 });
    assert.equal(approved.state, 'processing');
    assert.equal(sandboxBank.transfers.size, 1);
    assert.equal((await w.earning(id)).state, 'payout_processing');
    // provider confirms; the webhook arrives twice
    const ref = created.reference;
    sandboxBank.transfers.get(ref)!.status = 'success';
    const event = parsePaystackPayoutEvent(JSON.stringify({ event: 'transfer.success', data: { reference: ref.toLowerCase(), status: 'success', amount: 4_500_000, transfer_code: 'TRF_x' } }))!;
    const first = await w.svc.acceptWebhook('paystack', event), second = await w.svc.acceptWebhook('paystack', event);
    assert.equal(first, second);
    assert.equal((await w.svc.processWebhook(first!)).processed, true);
    assert.equal((await w.svc.processWebhook(first!)).processed, false, 'a replay does nothing');
    assert.equal((await w.earning(id)).state, 'payout_paid');
    const summary = await w.svc.vendorSummary(w.vendor.secret);
    assert.equal(summary.totals.paidKobo, 4_500_000);
    assert.equal(summary.totals.feesKobo, 500_000);
    const report = await reconciliationReport(w.db);
    assert.equal(report.trialBalanceKobo, 0);
    assert.equal(report.payoutsMatchLedger, true);
    assert.deepEqual(report.issues.vendorPayableDrift, []);
    assert.deepEqual(report.issues.paidOrdersWithoutEarnings, []);
    const statement = await w.svc.vendorStatementCsv(w.vendor.secret);
    assert.match(statement, /45000\.00/);
    assert.ok(!statement.includes('0123456789'));
    await assert.rejects(w.db.query('DELETE FROM ledger_lines'), /append-only/);
  } finally { restoreEnv(); await w.db.close(); }
});

test('crash/timeout after the transfer is sent never produces a second transfer; reconciliation finishes it', async () => {
  const w = await world();
  try {
    const { id } = await w.paidOrder(); const proof = await w.deliver(id);
    await w.svc.verifyDelivery(w.finance.secret, id, { method: 'recipient_signature', evidenceUploadIds: [proof], evidenceChecked: true, note: 'Signed delivery slip checked.' });
    await w.readyVendor();
    const created = await w.svc.createPayout(w.admin.secret, { vendorId: w.vendor.id, requestKey: randomUUID() });
    sandboxBank.failNext = 'timeout';
    const r = await w.svc.approvePayout(w.finance.secret, created.id, { version: 0 });
    assert.equal(r.state, 'processing');
    assert.equal((r as { unconfirmed?: boolean }).unconfirmed, true);
    assert.equal((await w.svc.retryTransfer(w.finance.secret, created.id)).state, 'unchanged', 'a processing payout is never re-sent');
    assert.equal(sandboxBank.transfers.size, 1);
    // refunds are refused while money may be in flight
    const extra = await w.pay.change(w.admin.secret, id, { version: await w.v(id), bankReference: 'IN-DUP', receivedKobo: 1000, receiptNote: 'Duplicate small transfer' }, 'record-payment');
    await assert.rejects(w.refund.change(w.admin.secret, id, { version: await w.v(id), paymentId: extra.paymentId, bankReference: 'OUT-DUP', amountKobo: 1000, bankRefundChecked: true, note: 'Return duplicate transfer to customer' }, 'record-refund'), { code: 'PAYOUT_IN_PROGRESS' });
    sandboxBank.transfers.get(created.reference)!.status = 'success';
    assert.equal((await w.svc.reconcilePayout(w.admin.secret, created.id)).state, 'paid');
    assert.equal((await w.svc.reconcilePayout(w.admin.secret, created.id)).state, 'paid');
    assert.equal((await w.db.query("SELECT count(*)::int AS n FROM ledger_journals WHERE kind='payout_paid'")).rows[0].n, 1);
    // after payout, a refund needs an explicit acknowledgement
    await assert.rejects(w.refund.change(w.admin.secret, id, { version: await w.v(id), paymentId: extra.paymentId, bankReference: 'OUT-DUP', amountKobo: 1000, bankRefundChecked: true, note: 'Return duplicate transfer to customer' }, 'record-refund'), { code: 'VENDOR_ALREADY_PAID' });
    await w.refund.change(w.admin.secret, id, { version: await w.v(id), paymentId: extra.paymentId, bankReference: 'OUT-DUP', amountKobo: 1000, bankRefundChecked: true, note: 'Return duplicate transfer to customer', payoutAcknowledged: true }, 'record-refund');
    const e = await w.earning(id);
    assert.equal(e.state, 'refund_pending', 'the refund shows as exposure until allocated');
    await w.svc.allocateRefund(w.admin.secret, e.id, { amountKobo: 1000, kind: 'excess', note: 'Duplicate customer transfer returned.', requestKey: randomUUID() });
    assert.equal((await w.earning(id)).state, 'payout_paid');
    assert.equal((await reconciliationReport(w.db)).trialBalanceKobo, 0);
  } finally { restoreEnv(); await w.db.close(); }
});

test('definite transfer failure releases earnings for a reviewed retry; reversal after payment restores the balance', async () => {
  const w = await world();
  try {
    const { id } = await w.paidOrder(); const proof = await w.deliver(id);
    await w.svc.verifyDelivery(w.finance.secret, id, { method: 'customer_confirmed', evidenceUploadIds: [proof], evidenceChecked: true, note: 'Sender confirmed receipt in chat.' });
    await w.readyVendor();
    const first = await w.svc.createPayout(w.admin.secret, { vendorId: w.vendor.id, requestKey: randomUUID() });
    sandboxBank.failNext = 'definite';
    assert.equal((await w.svc.approvePayout(w.finance.secret, first.id, { version: 0 })).state, 'failed');
    let e = await w.earning(id);
    assert.equal(e.state, 'payout_failed');
    await assert.rejects(w.svc.createPayout(w.admin.secret, { vendorId: w.vendor.id, requestKey: randomUUID() }), { code: 'NOTHING_ELIGIBLE' });
    await w.svc.clearPayoutBlock(w.admin.secret, e.id, { note: 'Provider outage; account details re-checked.', bankChecked: true });
    const second = await w.svc.createPayout(w.admin.secret, { vendorId: w.vendor.id, requestKey: randomUUID() });
    assert.notEqual(second.reference, first.reference);
    await w.svc.approvePayout(w.finance.secret, second.id, { version: 0 });
    sandboxBank.transfers.get(second.reference)!.status = 'success';
    await w.svc.reconcilePayout(w.admin.secret, second.id);
    assert.equal((await w.earning(id)).state, 'payout_paid');
    // the bank sends the money back
    sandboxBank.transfers.get(second.reference)!.status = 'reversed';
    const ev = parsePaystackPayoutEvent(JSON.stringify({ event: 'transfer.reversed', data: { reference: second.reference.toLowerCase(), status: 'reversed', amount: 4_500_000, transfer_code: 'TRF_r' } }))!;
    await w.svc.processWebhook((await w.svc.acceptWebhook('paystack', ev))!);
    e = await w.earning(id);
    assert.equal(e.state, 'payout_reversed');
    const payable = (await w.db.query<{ total: string }>("SELECT sum(amount_kobo)::text AS total FROM ledger_lines WHERE account='vendor_payable'")).rows[0];
    assert.equal(Number(payable.total), -4_500_000, 'the vendor is owed the money again');
    assert.equal((await reconciliationReport(w.db)).trialBalanceKobo, 0);
  } finally { restoreEnv(); await w.db.close(); }
});

test('refunds, cancellations and disputes: holds, commission recalculation and full reversal', async () => {
  const w = await world();
  try {
    await w.readyVendor();
    // 1. vendor-fault partial refund before payout recalculates commission on the reduced price
    const a = await w.paidOrder();
    await w.remedy.change(w.customer.secret, a.id, { version: await w.v(a.id), note: 'One item in the hamper arrived damaged.', kind: 'cancellation' }, 'request-remedy');
    assert.equal((await w.earning(a.id)).state, 'refund_pending');
    await w.remedy.change(w.admin.secret, a.id, { version: await w.v(a.id), note: 'Approved partial refund for damage.', decision: 'approved' }, 'review-remedy');
    await w.refund.change(w.admin.secret, a.id, { version: await w.v(a.id), paymentId: a.paymentId, bankReference: 'OUT-PART', amountKobo: 1_000_000, bankRefundChecked: true, note: 'Partial refund sent to customer bank' }, 'record-refund');
    const ea = await w.earning(a.id);
    await assert.rejects(w.svc.allocateRefund(w.admin.secret, ea.id, { amountKobo: 2_000_000, kind: 'product', bearer: 'vendor', note: 'More than was actually refunded.', requestKey: randomUUID() }), { code: 'REFUND_NOT_RECORDED' });
    const alloc = await w.svc.allocateRefund(w.admin.secret, ea.id, { amountKobo: 1_000_000, kind: 'product', bearer: 'vendor', note: 'Vendor packed a damaged item.', requestKey: randomUUID() });
    assert.equal(alloc.commissionReductionKobo, 100_000); // 10% of ₦50,000 → 10% of ₦40,000
    assert.equal(alloc.vendorReductionKobo, 900_000);
    assert.equal(Number((await w.earning(a.id)).adjustments_kobo), -900_000);

    // 2. full cancellation before delivery reverses earnings and commission automatically
    const b = await w.paidOrder();
    await w.remedy.change(w.customer.secret, b.id, { version: await w.v(b.id), note: 'Vendor could not supply the item in time.', kind: 'cancellation' }, 'request-remedy');
    await w.remedy.change(w.admin.secret, b.id, { version: await w.v(b.id), note: 'Vendor cancellation approved, full refund.', decision: 'approved' }, 'review-remedy');
    await w.refund.change(w.admin.secret, b.id, { version: await w.v(b.id), paymentId: b.paymentId, bankReference: 'OUT-FULL', amountKobo: b.total, bankRefundChecked: true, note: 'Full refund sent to customer bank' }, 'record-refund');
    await w.remedy.change(w.admin.secret, b.id, { version: await w.v(b.id), note: 'Refund complete, stock checked.', restockQuantity: 1, stockChecked: true }, 'close-remedy');
    assert.equal((await w.earning(b.id)).state, 'order_cancelled');
    const reversed = (await w.db.query<{ account: string; total: string }>(`SELECT l.account,sum(l.amount_kobo)::text AS total FROM ledger_lines l JOIN ledger_journals j ON j.id=l.journal_id
      JOIN vendor_earnings e ON e.id=j.earning_id WHERE e.order_id=$1 GROUP BY l.account`, [b.id])).rows;
    assert.equal(Number(reversed.find(r => r.account === 'vendor_payable')?.total ?? 0), 0);
    assert.equal(Number(reversed.find(r => r.account === 'commission_revenue')?.total ?? 0), 0);

    // 3. a dispute opened while a payout waits for approval stops the transfer at the recheck
    const c = await w.paidOrder(); const proof = await w.deliver(c.id);
    await w.svc.verifyDelivery(w.finance.secret, c.id, { method: 'recipient_signature', evidenceUploadIds: [proof], evidenceChecked: true, note: 'Signed delivery slip checked.' });
    assert.equal((await w.earning(c.id)).state, 'payout_eligible');
    const payout = await w.svc.createPayout(w.admin.secret, { vendorId: w.vendor.id, requestKey: randomUUID() });
    const ec = await w.earning(c.id);
    await w.svc.placeHold(w.admin.secret, ec.id, { kind: 'chargeback', reason: 'Card issuer opened a chargeback.' });
    await assert.rejects(w.svc.approvePayout(w.finance.secret, payout.id, { version: 0 }), { code: 'PAYOUT_NOT_ELIGIBLE' });
    assert.equal(sandboxBank.transfers.size, 0);
    await w.svc.cancelPayout(w.admin.secret, payout.id, { version: 0, reason: 'Chargeback under review.' });
    assert.equal((await w.earning(c.id)).state, 'disputed');
    const hold = (await w.db.query<{ id: string }>('SELECT id FROM earning_holds WHERE earning_id=$1', [ec.id])).rows[0];
    await assert.rejects(w.svc.releaseHold(w.admin.secret, hold.id, { note: 'Issuer found in our favour.' }), { code: 'FOUR_EYES' });
    await w.svc.releaseHold(w.finance.secret, hold.id, { note: 'Issuer found in our favour.' });
    assert.equal((await w.earning(c.id)).state, 'payout_eligible');
    const report = await reconciliationReport(w.db);
    assert.equal(report.trialBalanceKobo, 0);
    assert.deepEqual(report.issues.vendorPayableDrift, []);
  } finally { restoreEnv(); await w.db.close(); }
});

test('fail closed: no earnings without the ledger flag, no payouts without the payout flags, test payments never pay', async () => {
  const w = await world({ flags: false });
  try {
    const { id } = await w.paidOrder();
    assert.equal(await w.earning(id), undefined, 'ledger off: nothing recorded, payment still confirmed');
    assert.equal((await w.db.query('SELECT payment_verified FROM order_requests WHERE id=$1', [id])).rows[0].payment_verified, true);
    // ledger off: the HTTP layer answers "not switched on" without touching the payout tables
    assert.deepEqual(await (await payoutsResponse(new Request('http://x/api/vendor/payouts/summary'), ['vendor', 'payouts', 'summary'], w.db, w.vendor.secret, new Headers(), { outboxKey: KEY }))!.json(), { enabled: false });
    await assert.rejects(w.svc.verifyDelivery(w.finance.secret, id, { method: 'customer_confirmed', evidenceUploadIds: [randomUUID()], evidenceChecked: true, note: 'Customer confirmed by phone.' }), { code: 'PAYOUT_LEDGER_OFF' });
    process.env.PAYOUT_LEDGER_ENABLED = 'true';
    await sweepEarnings(w.db);
    assert.equal(await w.earning(id), undefined, 'an order paid while the ledger was off stays outside it (it may already have been settled by hand)');
    assert.ok((await w.db.query("SELECT 1 FROM payout_settings WHERE key='ledger_started_at'")).rows.length, 'the ledger start is set the first time the switch is on');
    const later = await w.paidOrder();
    assert.equal((await w.earning(later.id)).state, 'earnings_pending', 'orders paid after the switch is on are recorded');
    await assert.rejects(w.svc.createPayout(w.admin.secret, { vendorId: w.vendor.id, requestKey: randomUUID() }), { code: 'PAYOUTS_DISABLED' });
    process.env.PAYOUTS_ENABLED = 'true';
    await assert.rejects(w.svc.createPayout(w.admin.secret, { vendorId: w.vendor.id, requestKey: randomUUID() }), { code: 'PROVIDER_ARRANGEMENT_UNCONFIRMED' });
    // a schedule with no rate for the price (version 1 below ₦1,000) holds the sale rather than guessing
    const small = await world({ priceKobo: 50_000 });
    try {
      await small.db.query("UPDATE commission_schedules SET status='retired' WHERE version=2");
      await small.db.query("UPDATE commission_schedules SET status='active' WHERE version=1");
      const o = await small.paidOrder();
      const e = await small.earning(o.id);
      assert.equal((await small.db.query('SELECT calculation_status FROM vendor_earnings WHERE id=$1', [e.id])).rows[0].calculation_status, 'rate_undecided');
    } finally { await small.db.close(); }
  } finally { restoreEnv(); await w.db.close(); }
});

test('concurrent payout requests for the same earnings create exactly one payout', async () => {
  const w = await world();
  try {
    const { id } = await w.paidOrder(); const proof = await w.deliver(id);
    await w.svc.verifyDelivery(w.finance.secret, id, { method: 'recipient_signature', evidenceUploadIds: [proof], evidenceChecked: true, note: 'Signed delivery slip checked.' });
    await w.readyVendor();
    const results = await Promise.allSettled([1, 2, 3].map(() => w.svc.createPayout(w.admin.secret, { vendorId: w.vendor.id, requestKey: randomUUID() })));
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
    assert.equal((await w.db.query("SELECT count(*)::int AS n FROM vendor_payout_items WHERE NOT released")).rows[0].n, 1);
    // changing the bank account after approval request blocks the transfer
    const payout = (results.find(r => r.status === 'fulfilled') as PromiseFulfilledResult<{ id: string }>).value;
    sandboxBank.accounts.set('044:0000000001', 'ADA OKAFOR');
    await w.svc.submitPayoutAccount(w.vendor.secret, { bankCode: '044', accountNumber: '0000000001', accountName: 'Ada Okafor' });
    await assert.rejects(w.svc.approvePayout(w.finance.secret, payout.id, { version: 0 }), { code: 'BANK_ACCOUNT_CHANGED' });
    assert.equal(sandboxBank.transfers.size, 0);
  } finally { restoreEnv(); await w.db.close(); }
});

test('bank account changes are limited to 5 a day, and an approved transfer that was not sent can be cancelled', async () => {
  const w = await world();
  try {
    for (let i = 0; i < 5; i++) await w.svc.submitPayoutAccount(w.vendor.secret, { bankCode: '058', accountNumber: `012345678${i}`, accountName: 'Ada Gifts' });
    await assert.rejects(w.svc.submitPayoutAccount(w.vendor.secret, { bankCode: '058', accountNumber: '0123456789', accountName: 'Ada Gifts' }), { code: 'TOO_MANY_ACCOUNTS' });
    await assert.rejects(w.svc.submitPayoutAccount(undefined, { bankCode: '058', accountNumber: '0123456789', accountName: 'Ada Gifts' }), { status: 401 });
  } finally { restoreEnv(); await w.db.close(); }
  const v = await world();
  try {
    process.env.PAYOUT_SANDBOX = 'true';
    const { id } = await v.paidOrder(); const proof = await v.deliver(id); await v.readyVendor();
    await v.svc.verifyDelivery(v.finance.secret, id, { method: 'recipient_signature', evidenceUploadIds: [proof], evidenceChecked: true, note: 'Signature checked against the order.' });
    const payout = await v.svc.createPayout(v.admin.secret, { vendorId: v.vendor.id, requestKey: randomUUID() });
    sandboxBank.balanceKobo = 0; // approval succeeds, the balance check stops the send: payout stays approved, nothing sent
    await assert.rejects(v.svc.approvePayout(v.finance.secret, payout.id, { version: 0 }), { code: 'INSUFFICIENT_SETTLEMENT_FUNDS' });
    assert.equal(sandboxBank.transfers.size, 0);
    const p = (await v.db.query<{ state: string; version: number }>('SELECT state,version FROM vendor_payouts WHERE id=$1', [payout.id])).rows[0];
    assert.equal(p.state, 'approved');
    await v.svc.cancelPayout(v.admin.secret, payout.id, { version: p.version, reason: 'Balance too low; will recreate.' });
    assert.equal((await v.earning(id)).state, 'payout_eligible');
    assert.equal((await reconciliationReport(v.db)).trialBalanceKobo, 0);
  } finally { restoreEnv(); await v.db.close(); }
});

test('a new or changed payout bank account alerts every admin, applicants can add one while registering, and the vendor hears the review result', async () => {
  const w = await world();
  try {
    const svc = payouts(w.db, KEY, 'https://fendora.test', { openDecisions: [] });
    const adminNotes = async () => (await w.db.query<{ title: string; message: string }>("SELECT n.title,n.message FROM notifications n JOIN user_roles r ON r.user_id=n.user_id AND r.role='admin' WHERE n.dedupe_key LIKE 'payout-account:%' ORDER BY n.created_at")).rows;
    await svc.submitPayoutAccount(w.vendor.secret, { bankCode: '058', accountNumber: '0123456789', accountName: 'Ada Gifts' });
    let notes = await adminNotes();
    assert.equal(notes.length, 2, 'both admins are told'); // fixture admin + finance officer
    assert.equal(notes[0].title, 'Vendor added a payout bank account');
    assert.match(notes[0].message, /Ada Gifts added .*••••6789/);
    assert.doesNotMatch(notes[0].message, /0123456789/, 'the full account number never goes into a notification');
    const outbox = (await w.db.query<{ n: string }>("SELECT count(*)::text AS n FROM email_outbox")).rows[0].n;
    assert.ok(Number(outbox) >= 2, 'admins are emailed too');
    await svc.submitPayoutAccount(w.vendor.secret, { bankCode: '058', accountNumber: '0123456780', accountName: 'Ada Gifts' });
    notes = await adminNotes();
    assert.equal(notes.at(-1)!.title, 'Vendor changed their payout bank account');

    const acct = (await svc.accounts(w.admin.secret)).accounts[0];
    await svc.reviewAccount(w.admin.secret, acct.id, { version: acct.version, decision: 'rejected', note: 'Name does not match the CAC document.' });
    const vendorNote = (await w.db.query<{ title: string; message: string }>("SELECT title,message FROM notifications WHERE user_id=$1 AND dedupe_key LIKE 'payout-account-review:%'", [w.vendor.id])).rows[0];
    assert.equal(vendorNote.title, 'Your bank account could not be verified');
    assert.match(vendorNote.message, /Name does not match/);

    // An applicant whose application is still under review can add an account; a rejected one cannot.
    await w.db.query("UPDATE vendor_applications SET status='submitted' WHERE user_id=$1", [w.vendor.id]);
    await w.db.query("DELETE FROM user_roles WHERE user_id=$1 AND role='vendor'", [w.vendor.id]);
    const saved = await svc.submitPayoutAccount(w.vendor.secret, { bankCode: '058', accountNumber: '0123456781', accountName: 'Ada Gifts' });
    assert.equal(saved.status, 'pending_verification');
    assert.equal((await svc.payoutAccount(w.vendor.secret)).account?.last4, '6781');
    await assert.rejects(svc.vendorSummary(w.vendor.secret), { status: 403 }, 'earnings stay approved-vendor only');
    await w.db.query("UPDATE vendor_applications SET status='rejected' WHERE user_id=$1", [w.vendor.id]);
    await assert.rejects(svc.submitPayoutAccount(w.vendor.secret, { bankCode: '058', accountNumber: '0123456782', accountName: 'Ada Gifts' }), { code: 'VENDOR_NOT_APPROVED' });
    await assert.rejects(svc.submitPayoutAccount(w.customer.secret, { bankCode: '058', accountNumber: '0123456783', accountName: 'Ada Gifts' }), { code: 'VENDOR_NOT_APPROVED' });
  } finally { restoreEnv(); await w.db.close(); }
});

test('approving a vendor with no bank account reminds them to add one', async () => {
  const w = await world();
  try {
    const appId = (await w.db.query<{ id: string }>("UPDATE vendor_applications SET status='submitted' WHERE user_id=$1 RETURNING id", [w.vendor.id])).rows[0].id;
    await identity(w.db, { origin: 'https://fendora.test', outboxKey: KEY } as Parameters<typeof identity>[1]).review(w.admin.secret, appId, { decision: 'approved', note: 'Documents checked.' });
    const reminder = (await w.db.query<{ title: string }>("SELECT title FROM notifications WHERE user_id=$1 AND dedupe_key LIKE 'payout-bank-reminder:%'", [w.vendor.id])).rows;
    assert.equal(reminder.length, 1);
    assert.equal(reminder[0].title, 'Add your bank account to get paid');
  } finally { restoreEnv(); await w.db.close(); }
});

test('a bank account whose name does not match is a warning: the reviewer can verify it, recorded as an exception (founder 2026-12-15)', async () => {
  const w = await world();
  try {
    await w.svc.submitPayoutAccount(w.vendor.secret, { bankCode: '999992', accountNumber: '0123456789', accountName: 'Ada Gifts' });
    await w.db.query("UPDATE vendor_payout_accounts SET resolved_account_name='JOHN DOE',resolved_at=now(),name_matches=false WHERE vendor_id=$1", [w.vendor.id]);
    const acct = (await w.svc.accounts(w.admin.secret)).accounts[0];
    await assert.rejects(w.svc.reviewAccount(w.admin.secret, acct.id, { version: acct.version, decision: 'verified', note: 'Looks fine.' }), { code: 'IDENTITY_CHECK_REQUIRED' });
    const ok = await w.svc.reviewAccount(w.admin.secret, acct.id, { version: acct.version, decision: 'verified', note: 'Looks fine.', identityChecked: true });
    assert.equal(ok.status, 'verified');
    const row = (await w.db.query<{ ownership_check: string; review_note: string }>('SELECT ownership_check,review_note FROM vendor_payout_accounts WHERE id=$1', [acct.id])).rows[0];
    assert.equal(row.ownership_check, 'documented_exception');
    assert.match(row.review_note, /Bank account name \(JOHN DOE\) differs from the vendor’s name; accepted by the reviewer\. Looks fine\./);
  } finally { restoreEnv(); await w.db.close(); }
});

test('the agreement cannot be published while the review pack leaves decisions open', async () => {
  const w = await world();
  try {
    const strict = payouts(w.db, KEY, '', { openDecisions: ['Founder: example decision still open.'] });
    await assert.rejects(strict.publishAgreement(w.finance.secret, { confirm: 'PUBLISH VERSION 1', legalReviewReference: 'TEST counsel memo 1' }), { code: 'AGREEMENT_DECISIONS_OPEN' });
    assert.equal((await w.db.query('SELECT 1 FROM vendor_agreement_versions')).rows.length, 0);
    assert.ok((await strict.draftAgreement(w.admin.secret)).openDecisions.length > 0);
    assert.deepEqual((await payouts(w.db, KEY).draftAgreement(w.admin.secret)).openDecisions, [], 'founder settled every decision on 16 Dec 2026');
  } finally { restoreEnv(); await w.db.close(); }
});

test('vendor agreement acceptance keeps the exact checkbox wording and gives the vendor a downloadable copy with a receipt', async () => {
  const w = await world();
  try {
    await assert.rejects(w.svc.agreementCopy(w.vendor.secret), { status: 404 });
    await w.readyVendor();
    const row = (await w.db.query<{ acceptance_text: string; privacy_notice_version: string; action_type: string; body_sha256: string }>('SELECT acceptance_text,privacy_notice_version,action_type,body_sha256 FROM vendor_agreement_acceptances WHERE vendor_id=$1', [w.vendor.id])).rows[0];
    assert.match(row.acceptance_text, /^I confirm I am authorised to act for this vendor .*\(version 1\)\. I understand the 10% \/ 3% commission rates on completed sales\.$/);
    assert.equal(row.action_type, 'explicit_checkbox_submit');
    assert.equal(row.privacy_notice_version, currentPolicies().privacy);
    const copy = await w.svc.agreementCopy(w.vendor.secret);
    assert.match(copy.text, /^ACCEPTANCE RECEIPT\nYou accepted Vendor Marketplace Agreement and Commission Schedule version 1 on \d{4}-/);
    assert.ok(copy.text.includes(row.body_sha256));
    assert.ok(copy.text.includes(AGREEMENT_DRAFT_BODY));
  } finally { restoreEnv(); await w.db.close(); }
});

test('an approved ID upload counts even if the vendor never re-saved their profile, and the reviewer can approve it from the bank card', async () => {
  const w = await world();
  try {
    // A vendor approved through the application flow, who uploaded an ID but never pressed Save afterwards.
    await w.db.query('DELETE FROM vendor_profiles WHERE user_id=$1', [w.vendor.id]);
    await w.db.query("UPDATE uploads SET status='pending' WHERE owner_id=$1 AND purpose='document'", [w.vendor.id]);
    await w.svc.submitPayoutAccount(w.vendor.secret, { bankCode: '999992', accountNumber: '0123456789', accountName: 'Bukola Ayeni' });
    await w.db.query("UPDATE vendor_payout_accounts SET resolved_account_name='BUKOLA AYENI',resolved_at=now(),name_matches=false WHERE vendor_id=$1", [w.vendor.id]);
    let acct = (await w.svc.accounts(w.admin.secret)).accounts[0];
    assert.equal(acct.identityDocumentApproved, false);
    assert.equal(acct.identityDocuments.length, 1);
    assert.equal(acct.identityDocuments[0].status, 'pending');
    await w.db.query("UPDATE uploads SET status='approved' WHERE id=$1", [acct.identityDocuments[0].id]);
    acct = (await w.svc.accounts(w.admin.secret)).accounts[0];
    assert.equal(acct.identityDocumentApproved, true);
    assert.equal(acct.nameMatches, false, 'store name and owner name do not match the bank name');
    const ok = await w.svc.reviewAccount(w.admin.secret, acct.id, { version: acct.version, decision: 'verified', note: 'ID checked.', identityChecked: true, idNameMatches: true });
    assert.equal(ok.status, 'verified');
    const row = (await w.db.query<{ ownership_check: string; review_note: string }>('SELECT ownership_check,review_note FROM vendor_payout_accounts WHERE id=$1', [acct.id])).rows[0];
    assert.equal(row.ownership_check, 'documented_exception');
    assert.match(row.review_note, /approved ID document matches the bank account holder \(BUKOLA AYENI\)/);
  } finally { restoreEnv(); await w.db.close(); }
});

test('the bank name is compared with the owner’s own name, not only the store name', async () => {
  const w = await world();
  try {
    await w.svc.submitPayoutAccount(w.vendor.secret, { bankCode: '999992', accountNumber: '0123456789', accountName: 'Ada Okafor' });
    // Stored as a mismatch (e.g. submitted before the owner corrected their name): the review re-checks it.
    await w.db.query("UPDATE vendor_payout_accounts SET resolved_account_name='OKAFOR ADA',resolved_at=now(),name_matches=false WHERE vendor_id=$1", [w.vendor.id]);
    const acct = (await w.svc.accounts(w.admin.secret)).accounts[0];
    assert.equal(acct.nameMatches, true);
    const ok = await w.svc.reviewAccount(w.admin.secret, acct.id, { version: acct.version, decision: 'verified', note: 'ID checked.', identityChecked: true });
    assert.equal(ok.status, 'verified');
    assert.equal((await w.db.query<{ ownership_check: string }>('SELECT ownership_check FROM vendor_payout_accounts WHERE id=$1', [acct.id])).rows[0].ownership_check, 'name_match');
  } finally { restoreEnv(); await w.db.close(); }
});

test('a bank name that matches the owner needs no ID document, and counts as identity for payouts (founder decision 2026-12-15)', async () => {
  const w = await world();
  try {
    await w.db.query("UPDATE uploads SET status='rejected' WHERE owner_id=$1 AND purpose='document'", [w.vendor.id]);
    await w.svc.submitPayoutAccount(w.vendor.secret, { bankCode: '999992', accountNumber: '0123456789', accountName: 'Ada Okafor' });
    await w.db.query("UPDATE vendor_payout_accounts SET resolved_account_name='ADA OKAFOR',resolved_at=now(),name_matches=true WHERE vendor_id=$1", [w.vendor.id]);
    const acct = (await w.svc.accounts(w.admin.secret)).accounts[0];
    assert.equal(acct.identityDocumentApproved, false);
    const ok = await w.svc.reviewAccount(w.admin.secret, acct.id, { version: acct.version, decision: 'verified', note: 'Bank name matches owner.', identityChecked: true });
    assert.equal(ok.status, 'verified');
    const order = await w.paidOrder();
    const e = (await w.db.query('SELECT * FROM vendor_earnings WHERE order_id=$1', [order.id])).rows[0];
    assert.ok(e, 'earning recorded on payment');
    assert.equal((await earningFacts(w.db, e as never)).identityVerified, true);
  } finally { restoreEnv(); await w.db.close(); }
});

test('a mismatched bank name needs no ID: once verified it satisfies the identity hold (founder 2026-12-15)', async () => {
  const w = await world();
  try {
    await w.db.query("UPDATE uploads SET status='rejected' WHERE owner_id=$1 AND purpose='document'", [w.vendor.id]);
    await w.svc.submitPayoutAccount(w.vendor.secret, { bankCode: '999992', accountNumber: '0123456789', accountName: 'Bukola Ayeni' });
    await w.db.query("UPDATE vendor_payout_accounts SET resolved_account_name='BUKOLA AYENI',resolved_at=now(),name_matches=false WHERE vendor_id=$1", [w.vendor.id]);
    const acct = (await w.svc.accounts(w.admin.secret)).accounts[0];
    assert.equal(acct.nameMatches, false);
    assert.equal((await w.svc.reviewAccount(w.admin.secret, acct.id, { version: acct.version, decision: 'verified', note: 'Vendor confirmed by phone.', identityChecked: true })).status, 'verified');
    const order = await w.paidOrder();
    const e = (await w.db.query('SELECT * FROM vendor_earnings WHERE order_id=$1', [order.id])).rows[0];
    assert.equal((await earningFacts(w.db, e as never)).identityVerified, true);
  } finally { restoreEnv(); await w.db.close(); }
});

test('the review endpoint accepts the "ID shows this name" tick, and asks the bank again when the name was never confirmed', async () => {
  const w = await world();
  try {
    await w.svc.submitPayoutAccount(w.vendor.secret, { bankCode: '058', accountNumber: '0123456789', accountName: 'Ada Gifts' });
    // The bank lookup failed at submission time.
    await w.db.query('UPDATE vendor_payout_accounts SET resolved_account_name=NULL,resolved_at=NULL,name_matches=NULL WHERE vendor_id=$1', [w.vendor.id]);
    let acct = (await w.svc.accounts(w.admin.secret)).accounts[0];
    assert.equal(acct.resolvedName, null);
    const post = (id: string, payload: Record<string, unknown>) => payoutsResponse(new Request(`http://x/api/admin/payouts/accounts/${id}/review`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
      ['admin', 'payouts', 'accounts', id, 'review'], w.db, w.admin.secret, new Headers(), { outboxKey: KEY });
    const res = await post(acct.id, { version: acct.version, decision: 'verified', note: 'Bank name checked.', identityChecked: true, documentedException: false, idNameMatches: false });
    assert.equal((await res!.json()).status, 'verified');
    const row = (await w.db.query<{ resolved_account_name: string; ownership_check: string }>('SELECT resolved_account_name,ownership_check FROM vendor_payout_accounts WHERE id=$1', [acct.id])).rows[0];
    assert.equal(row.resolved_account_name, 'ADA GIFTS LIMITED');
    assert.equal(row.ownership_check, 'name_match');
    acct = (await w.svc.accounts(w.admin.secret, 'verified')).accounts[0];
    assert.equal(acct.status, 'verified');
  } finally { restoreEnv(); await w.db.close(); }
});

test('an admin can ask a vendor for their ID from the bank account card (once a day)', async () => {
  const w = await world();
  try {
    await w.svc.submitPayoutAccount(w.vendor.secret, { bankCode: '999992', accountNumber: '0123456789', accountName: 'John Doe' });
    const acct = (await w.svc.accounts(w.admin.secret)).accounts[0];
    const post = () => payoutsResponse(new Request(`http://x/api/admin/payouts/accounts/${acct.id}/request-id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
      ['admin', 'payouts', 'accounts', acct.id, 'request-id'], w.db, w.admin.secret, new Headers(), { outboxKey: KEY });
    assert.deepEqual(await (await post())!.json(), { sent: true });
    assert.deepEqual(await (await post())!.json(), { sent: false });
    const n = (await w.db.query<{ title: string }>("SELECT title FROM notifications WHERE user_id=$1 AND dedupe_key LIKE 'payout-id-request:%'", [w.vendor.id])).rows;
    assert.equal(n.length, 1);
    assert.match(n[0].title, /Upload your ID/);
    await assert.rejects(w.svc.requestIdDocument(w.vendor.secret, acct.id), { status: 403 });
  } finally { restoreEnv(); await w.db.close(); }
});

test('schedule version 2 (migration 030): 10% below ₦1,000, the ₦100,000 jump kept, and it is the active schedule', async () => {
  const v2 = { tiers: FOUNDER_SCHEDULE_V2_TIERS };
  validateTiers(FOUNDER_SCHEDULE_V2_TIERS);
  for (const [price, fee] of [[500, 50], [999, 99.9], [1_000, 100], [100_000, 10_000], [100_001, 3_000.03], [250_000, 7_500]]) {
    const r = calculateCommission(v2, { quantity: 1, customerSubtotalKobo: naira(price) });
    assert.equal(r.status, 'ok'); assert.equal(r.commissionKobo, naira(fee), `fee for ₦${price}`);
  }
  const w = await world({ priceKobo: 50_000 });
  try {
    const active = (await w.db.query<{ version: number; tiers: unknown }>("SELECT version,tiers FROM commission_schedules WHERE status='active'")).rows;
    assert.equal(active.length, 1); assert.equal(active[0].version, 2); assert.deepEqual(active[0].tiers, FOUNDER_SCHEDULE_V2_TIERS);
    const { id } = await w.paidOrder();
    const e = await w.earning(id);
    assert.equal(Number(e.commission_kobo), 5_000); // 10% of ₦500
    assert.ok(!e.hold_reasons.includes('commission_rate_undecided'));
  } finally { restoreEnv(); await w.db.close(); }
});
