import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture } from './order-fixture.ts';
import { seal } from '../src/lib/server/security.ts';
import { logistics } from '../src/lib/server/logistics.ts';
import { logisticsResponse } from '../src/lib/server/http-logistics.ts';
import { checkout } from '../src/lib/server/checkout.ts';
import { fulfilment } from '../src/lib/server/fulfilment.ts';
import { assertPaymentGate, shipmentPaymentVerified } from '../src/lib/server/logistics-checkout.ts';
import { logisticsFinance } from '../src/lib/server/logistics-finance.ts';
import { logisticsRetention } from '../src/lib/server/logistics-retention.ts';
import { SHIPMENT_STATES, assertTransition, allowedNext } from '../src/lib/logistics/states.ts';
import { computeQuote, JAM_FORTE_PROPOSED_ZONES, splitShipmentTotal, zoneForArea } from '../src/lib/logistics/pricing.ts';
import { classifyParcel } from '../src/lib/logistics/risk.ts';
import { waitingCharge, cancellationCharge } from '../src/lib/logistics/charges.ts';
import { JAM_FORTE_PROPOSED_TERMS as T, parseTerms, termValue, unconfirmedTerms, type ProviderTerms } from '../src/lib/logistics/terms.ts';

const KEY = 'ab'.repeat(32);
const withTerms = (patch: Partial<Record<keyof ProviderTerms, unknown>>): ProviderTerms => ({ ...T, ...Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, { ...T[k as keyof ProviderTerms], value: v }])) });
const inMm = (i: number) => Math.round(i * 25.4);

// ---------- pure rules ----------
test('state machine covers the 17 directive states and enforces roles and guards', () => {
  assert.equal(SHIPMENT_STATES.length, 17);
  assert.throws(() => assertTransition('paid', 'delivered_pending_verification', 'admin'), { code: 'INVALID_TRANSITION' });
  assert.throws(() => assertTransition('ready_for_pickup', 'rider_assigned', 'vendor', {}), { code: 'FORBIDDEN' });
  assert.throws(() => assertTransition('ready_for_pickup', 'rider_assigned', 'admin', { quoteIssued: true, paymentVerified: true, preparationComplete: true, declaredValueConfirmed: true, riskCleared: true }), { code: 'BOOKING_REQUIRED' });
  assert.throws(() => assertTransition('ready_for_pickup', 'rider_assigned', 'admin', { quoteIssued: true, paymentVerified: true, preparationComplete: false, declaredValueConfirmed: true, riskCleared: true, bookingRecorded: true }), { code: 'PREPARATION_INCOMPLETE' });
  assert.throws(() => assertTransition('ready_for_pickup', 'rider_assigned', 'admin', { quoteIssued: true, paymentVerified: true, preparationComplete: true, declaredValueConfirmed: false, riskCleared: true, bookingRecorded: true }), { code: 'DECLARED_VALUE_UNCONFIRMED' });
  // A rider's report alone never verifies a delivery.
  assert.throws(() => assertTransition('delivered_pending_verification', 'delivery_verified', 'admin', { deliveryEvidence: true }), { code: 'VERIFICATION_REQUIRED' });
  assert.throws(() => assertTransition('delivered_pending_verification', 'delivery_verified', 'system', { recipientConfirmation: true }), { code: 'FORBIDDEN' });
  assertTransition('delivered_pending_verification', 'delivery_verified', 'admin', { exceptionApproved: true });
  assert.throws(() => assertTransition('ready_for_payment', 'paid', 'system', { quoteIssued: true }), { code: 'PAYMENT_REQUIRED' });
  assert.deepEqual(allowedNext('paid', 'vendor'), ['preparing_parcel']);
  assert.deepEqual(allowedNext('cancelled', 'admin'), []);
});

test('pricing uses the versioned zone rate, route overrides, margin, tax and reasoned adjustments', () => {
  assert.deepEqual(JAM_FORTE_PROPOSED_ZONES.map(z => z.feeKobo / 100), [1700, 3000, 4000, 6000, 7000]);
  const base = computeQuote({ zones: JAM_FORTE_PROPOSED_ZONES, zoneCode: '2', terms: T });
  assert.equal(base.totalKobo, 400000); assert.equal(base.taxKobo, Math.round(400000 * 750 / 10750)); assert.equal(base.providerCostKobo, 400000);
  const override = computeQuote({ zones: JAM_FORTE_PROPOSED_ZONES, zoneCode: '2', overrideFeeKobo: 550000, terms: T });
  assert.equal(override.source, 'route_override'); assert.equal(override.totalKobo, 550000);
  const margin = computeQuote({ zones: JAM_FORTE_PROPOSED_ZONES, zoneCode: '1a', terms: withTerms({ marginTiers: [{ upToGiftKobo: null, bps: 1000 }], taxMode: 'exclusive' }) });
  assert.equal(margin.marginKobo, 17000); assert.equal(margin.taxKobo, Math.round(187000 * 0.075)); assert.equal(margin.totalKobo, 187000 + margin.taxKobo); assert.equal(margin.providerCostKobo, 170000);
  assert.throws(() => computeQuote({ zones: JAM_FORTE_PROPOSED_ZONES, zoneCode: '2', terms: T, adjustmentKobo: 50000 }), { code: 'REASON_REQUIRED' });
  assert.equal(computeQuote({ zones: JAM_FORTE_PROPOSED_ZONES, zoneCode: '2', terms: T, adjustmentKobo: 50000, adjustmentReason: 'Gated estate access' }).totalKobo, 450000);
  assert.throws(() => computeQuote({ zones: JAM_FORTE_PROPOSED_ZONES, zoneCode: '2', terms: T, adjustmentKobo: -500000, adjustmentReason: 'Too much off' }), { code: 'INVALID_AMOUNT' });
  assert.throws(() => computeQuote({ zones: JAM_FORTE_PROPOSED_ZONES, zoneCode: '9', terms: T }), { code: 'ZONE_UNKNOWN' });
  // Margin percentage depends on the gift price (bands), applied to the delivery fee or the gift value.
  const tiers = withTerms({ marginTiers: [{ upToGiftKobo: 50_000_00, bps: 1000 }, { upToGiftKobo: 200_000_00, bps: 500 }, { upToGiftKobo: null, bps: 200 }] });
  assert.equal(computeQuote({ zones: JAM_FORTE_PROPOSED_ZONES, zoneCode: '2', terms: tiers, giftValueKobo: 30_000_00 }).marginKobo, 40000);
  assert.equal(computeQuote({ zones: JAM_FORTE_PROPOSED_ZONES, zoneCode: '2', terms: tiers, giftValueKobo: 150_000_00 }).marginKobo, 20000);
  assert.equal(computeQuote({ zones: JAM_FORTE_PROPOSED_ZONES, zoneCode: '2', terms: tiers, giftValueKobo: 500_000_00 }).marginKobo, 8000);
  assert.throws(() => computeQuote({ zones: JAM_FORTE_PROPOSED_ZONES, zoneCode: '2', terms: tiers }), { code: 'GIFT_VALUE_REQUIRED' });
  const giftBasis = computeQuote({ zones: JAM_FORTE_PROPOSED_ZONES, zoneCode: '2', terms: { ...tiers, marginBasis: { value: 'gift_value', status: 'fendora_policy' } }, giftValueKobo: 30_000_00 });
  assert.equal(giftBasis.marginKobo, 300000); assert.equal(giftBasis.totalKobo, 700000);
  // Founder's area lists (10 Dec) suggest the zone; matching is case-insensitive and unknown areas get none.
  assert.equal(zoneForArea(JAM_FORTE_PROPOSED_ZONES, 'kubwa'), '1A');
  assert.equal(zoneForArea(JAM_FORTE_PROPOSED_ZONES, 'Gwarinpa'), '1B');
  assert.equal(zoneForArea(JAM_FORTE_PROPOSED_ZONES, 'Wuse 2'), '2');
  assert.equal(zoneForArea(JAM_FORTE_PROPOSED_ZONES, 'Asokoro'), '3');
  assert.equal(zoneForArea(JAM_FORTE_PROPOSED_ZONES, 'Suleja'), '4');
  assert.equal(zoneForArea(JAM_FORTE_PROPOSED_ZONES, 'Lekki'), null);
  assert.equal(splitShipmentTotal([{ shipmentId: 'a', totalKobo: 170000 }, { shipmentId: 'b', totalKobo: 400000 }]), 570000);
  assert.throws(() => splitShipmentTotal([{ shipmentId: 'a', totalKobo: 1 }, { shipmentId: 'a', totalKobo: 1 }]), { code: 'DUPLICATE_SHIPMENT' });
});

test('risk classification flags value, weight, size and category limits', () => {
  const ok = { declaredValueKobo: 50_000_00, weightGrams: 2000, dimensionsMm: [inMm(23), inMm(20), inMm(18)] as [number, number, number] };
  assert.equal(classifyParcel(ok, T).riskClass, 'standard');
  const high = classifyParcel({ ...ok, declaredValueKobo: 100_000_01 }, T);
  assert.equal(high.riskClass, 'review'); assert.equal(high.highValue, true); assert.equal(high.providerApprovalRequired, true);
  assert.equal(classifyParcel({ ...ok, weightGrams: 25_001 }, T).riskClass, 'review');
  assert.equal(classifyParcel({ ...ok, dimensionsMm: [inMm(24), 100, 100] }, T).riskClass, 'review');
  assert.equal(classifyParcel({ ...ok, categories: ['fragile'] }, T).riskClass, 'review');
  assert.equal(classifyParcel({ ...ok, categories: ['hazardous'] }, T).riskClass, 'blocked');
  assert.equal(classifyParcel({ ...ok, declaredValueKobo: 300_000_01 }, T).riskClass, 'blocked');
  assert.equal(classifyParcel({ ...ok, declaredValueKobo: 300_000_00 }, T).riskClass, 'review');
  assert.match(classifyParcel({ declaredValueKobo: null }, T).reasons.join(), /Declared value missing/);
});

test('waiting and cancellation charges follow configurable provider terms', () => {
  assert.equal(waitingCharge(15, T).amountKobo, 0);
  assert.equal(waitingCharge(16, T).amountKobo, 50000);
  assert.equal(waitingCharge(35, T).amountKobo, 100000);
  assert.equal(waitingCharge(35, withTerms({ waitingRounding: 'down' })).amountKobo, 100000);
  assert.equal(waitingCharge(34, withTerms({ waitingRounding: 'down' })).amountKobo, 50000);
  assert.equal(cancellationCharge(400000, false, T).amountKobo, 0);
  assert.equal(cancellationCharge(400000, true, T).amountKobo, 200000);
});

test('unconfirmed contract terms are flagged and need an override to be relied on', () => {
  assert.ok(unconfirmedTerms(T).includes('declaredValueLimitKobo'));
  assert.ok(!unconfirmedTerms(T).includes('marginTiers'));
  assert.throws(() => parseTerms({ ...T, marginTiers: { value: [{ upToGiftKobo: 5000000, bps: 500 }], status: 'fendora_policy' } }), { code: 'INVALID_TERMS' });
  assert.throws(() => termValue(T, 'declaredValueLimitKobo', { requireSettled: true }), { code: 'TERM_UNCONFIRMED' });
  assert.equal(termValue(T, 'declaredValueLimitKobo', { requireSettled: true, overrideReason: 'Pilot: founder approved by phone' }), 100_000_00);
  assert.throws(() => parseTerms({ ...T, surprise: { value: 1, status: 'proposed' } }), { code: 'INVALID_TERMS' });
  assert.throws(() => parseTerms({ ...T, taxMode: { value: 'sometimes', status: 'confirmed' } }), { code: 'INVALID_TERMS' });
});

// ---------- database workflow ----------
async function setup() {
  const f = await fixture();
  let clock = Date.now();
  const L = logistics(f.db, KEY, () => clock);
  await f.db.query('UPDATE product_variants SET stock_quantity=5');
  const terms = (await f.db.query<{ terms: unknown }>("SELECT terms FROM logistics_provider_terms WHERE provider_id='jam-forte'")).rows[0].terms;
  const card = (await f.db.query<{ id: string }>("SELECT id FROM logistics_rate_cards WHERE provider_id='jam-forte'")).rows[0].id;
  await L.activateRateCard(f.admin.secret, card);
  await L.setProviderActive(f.admin.secret, 'jam-forte', { active: true, version: 0, reason: 'Pilot start' });
  async function reservedOrder() {
    let order = await f.api.create(f.customer.secret, f.input());
    order = await f.api.change(f.vendor.secret, order.id, { version: order.version }, 'reserve');
    await f.seedDelivery(order.id);
    return order;
  }
  async function proof() {
    const id = randomUUID();
    await f.db.query("INSERT INTO uploads(id,owner_id,purpose,payload,bytes,status) VALUES($1,$2,'proof',$3,1,'approved')", [id, f.admin.id, seal('photo', KEY)]);
    return id;
  }
  async function parcelPhoto(owner = f.vendor.id) {
    const id = randomUUID();
    await f.db.query("INSERT INTO uploads(id,owner_id,purpose,payload,bytes,status) VALUES($1,$2,'parcel',$3,1,'approved')", [id, owner, seal('photo', KEY)]);
    return id;
  }
  /** Completes the vendor checklist for a shipment in preparing_parcel. */
  async function prepare(id: string, weightGrams = 2000, dimensionsMm = [300, 300, 200]) {
    const reference = (await L.detail(f.admin.secret, id)).shipment.reference;
    const steps: Record<string, unknown>[] = [
      { task: 'product_inspection', note: 'Checked colour, size and seal' },
      { task: 'product_photos', uploadIds: [await parcelPhoto()] },
      { task: 'serial_numbers', notApplicable: true, reason: 'Not a serialised item' },
      { task: 'packaging_condition', note: 'New box, no dents', uploadIds: [await parcelPhoto()] },
      { task: 'sealed_parcel_photo', uploadIds: [await parcelPhoto()] },
      { task: 'weight_dimensions', weightGrams, dimensionsMm },
      { task: 'shipment_reference', reference },
      { task: 'readiness_confirmation', confirmed: true },
    ];
    let last;
    for (const step of steps) last = await L.recordPreparation(f.vendor.secret, id, { version: await v(L, f.admin.secret, id), ...step }, 'vendor');
    return last!;
  }
  async function markPaid(orderId: string) {
    await f.db.query("UPDATE order_requests SET total_kobo=10000,accepted_total_kobo=10000,payment_verified=true,state='confirmed',stock_held=false,reservation_expires_at=NULL WHERE id=$1", [orderId]);
  }
  return { f, L, terms, card, reservedOrder, proof, markPaid, prepare, parcelPhoto, advance: (ms: number) => { clock += ms; }, now: () => clock };
}
const v = async (L: ReturnType<typeof logistics>, secret: string, id: string) => (await L.detail(secret, id)).shipment.version;

test('seeded JAM-Forte terms match the directive and are all proposed', async () => {
  const s = await setup();
  try {
    assert.deepEqual(parseTerms(s.terms), T);
    const [p] = (await s.L.providers(s.f.admin.secret)).filter(x => x.id === 'jam-forte');
    assert.equal(p.active, true); assert.equal(p.activeRateCard?.contractStatus, 'proposed');
    assert.ok(p.unconfirmedTerms.includes('paymentTermDays'));
    assert.throws(() => assertTransition('ready_for_pickup', 'rider_assigned', 'admin', { paymentVerified: true, preparationComplete: true, declaredValueConfirmed: true, riskCleared: true, bookingRecorded: true }), { code: 'QUOTE_REQUIRED' });
  } finally { await s.f.db.close(); }
});

test('logistics routes are hidden unless the feature flag is on', async () => {
  const s = await setup();
  const previous = process.env.LOGISTICS_ENABLED;
  try {
    delete process.env.LOGISTICS_ENABLED;
    const req = new Request('https://fendora.test/api/admin/logistics/providers');
    await assert.rejects(logisticsResponse(req, ['admin', 'logistics', 'providers'], s.f.db, s.f.admin.secret, new Headers(), { outboxKey: KEY }), { status: 404 });
    assert.equal(await logisticsResponse(req, ['admin', 'orders'], s.f.db, s.f.admin.secret, new Headers(), { outboxKey: KEY }), null);
    const status = new Request('https://fendora.test/api/logistics/status');
    assert.deepEqual(await (await logisticsResponse(status, ['logistics', 'status'], s.f.db, undefined, new Headers(), { outboxKey: KEY }))!.json(), { enabled: false });
    process.env.LOGISTICS_ENABLED = 'true';
    assert.deepEqual(await (await logisticsResponse(status, ['logistics', 'status'], s.f.db, undefined, new Headers(), { outboxKey: KEY }))!.json(), { enabled: true });
    const res = await logisticsResponse(req, ['admin', 'logistics', 'providers'], s.f.db, s.f.admin.secret, new Headers(), { outboxKey: KEY });
    assert.equal(res?.status, 200);
    await assert.rejects(logisticsResponse(req, ['admin', 'logistics', 'providers'], s.f.db, s.f.customer.secret, new Headers(), { outboxKey: KEY }), { status: 403 });
  } finally { if (previous === undefined) delete process.env.LOGISTICS_ENABLED; else process.env.LOGISTICS_ENABLED = previous; await s.f.db.close(); }
});

test('verify-before-payment: route checks, immutable quotes, expiry and declared-value acceptance', async () => {
  const { f, L, reservedOrder, advance } = await setup();
  try {
    const order = await reservedOrder();
    const opened = await L.openShipment(f.admin.secret, order.id, { providerId: 'jam-forte' });
    assert.equal(opened.state, 'awaiting_logistics_quotation');
    // Duplicate open returns the same shipment rather than creating a second booking.
    assert.equal((await L.openShipment(f.admin.secret, order.id, { providerId: 'jam-forte' })).id, opened.id);
    const id = opened.id;
    await assert.rejects(L.issueQuote(f.admin.secret, id, { version: opened.version }), { code: 'ORIGIN_UNVERIFIED' });
    await L.updateParcel(f.admin.secret, id, { version: await v(L, f.admin.secret, id), originArea: 'Wuse 2', declaredValueKobo: 45_000_00, weightGrams: 1500, dimensionsMm: [300, 200, 150] });
    await L.verifyRoute(f.admin.secret, id, { version: await v(L, f.admin.secret, id), originChecked: true, destinationChecked: true });
    // Area 'Central' is in no zone list and not mapped: the admin must pick the zone (zone price is not assumed).
    await assert.rejects(L.issueQuote(f.admin.secret, id, { version: await v(L, f.admin.secret, id) }), { code: 'ZONE_REQUIRED' });
    const zone = (await f.db.query<{ zone_id: string }>('SELECT zone_id FROM order_deliveries WHERE order_id=$1', [order.id])).rows[0].zone_id;
    await L.mapZoneArea(f.admin.secret, 'jam-forte', { deliveryZoneId: zone, zoneCode: '2' });
    const q1 = await L.issueQuote(f.admin.secret, id, { version: await v(L, f.admin.secret, id) });
    assert.equal(q1.quote.totalKobo, 400000); assert.equal(q1.state, 'awaiting_logistics_acceptance');
    assert.equal(q1.quote.breakdown.zoneSource, 'zone_map'); assert.equal(q1.quote.breakdown.giftValueKobo, 10000);
    assert.ok((q1.quote.breakdown.unconfirmedTerms as string[]).includes('rateCard'));
    await assert.rejects(f.db.query('UPDATE shipment_quotes SET total_kobo=1 WHERE id=$1', [q1.quote.id]), /insert-only/);
    await assert.rejects(f.db.query('DELETE FROM shipment_quotes WHERE id=$1', [q1.quote.id]), /insert-only/);
    const accept = { providerReference: 'JAM-WA-001', declaredValueAccepted: true, windowStart: new Date(Date.now() + 86400000).toISOString(), windowEnd: new Date(Date.now() + 90000000).toISOString() };
    // Declared value must be explicitly accepted by the provider.
    await assert.rejects(L.recordProviderAcceptance(f.admin.secret, id, { ...accept, declaredValueAccepted: false, version: await v(L, f.admin.secret, id), quoteId: q1.quote.id }), { code: 'DECLARED_VALUE_UNCONFIRMED' });
    // Liability terms are only proposed: an explicit override reason is required.
    await assert.rejects(L.recordProviderAcceptance(f.admin.secret, id, { ...accept, version: await v(L, f.admin.secret, id), quoteId: q1.quote.id }), { code: 'TERM_UNCONFIRMED' });
    // Expired quotes cannot be accepted.
    advance(121 * 60000);
    await assert.rejects(L.recordProviderAcceptance(f.admin.secret, id, { ...accept, version: await v(L, f.admin.secret, id), quoteId: q1.quote.id, termsOverrideReason: 'Pilot override approved' }), { code: 'QUOTE_EXPIRED' });
    const q2 = await L.issueQuote(f.admin.secret, id, { version: await v(L, f.admin.secret, id), adjustmentKobo: 50000, adjustmentReason: 'Estate gate fee' });
    await assert.rejects(L.recordProviderAcceptance(f.admin.secret, id, { ...accept, version: await v(L, f.admin.secret, id), quoteId: q1.quote.id, termsOverrideReason: 'Pilot override approved' }), { code: 'QUOTE_CHANGED' });
    const ready = await L.recordProviderAcceptance(f.admin.secret, id, { ...accept, version: await v(L, f.admin.secret, id), quoteId: q2.quote.id, termsOverrideReason: 'Pilot override approved' });
    assert.equal(ready.state, 'ready_for_payment');
    // Payment failure: shipment cannot be marked paid while the order is unpaid.
    await assert.rejects(L.transition(f.admin.secret, id, { version: ready.version, to: 'paid' }), { code: 'PAYMENT_REQUIRED' });
    // Pre-payment amendment needs a reason and sends the shipment back for provider acceptance.
    const amended = await L.amendQuote(f.admin.secret, id, { version: ready.version, reason: 'Provider revised the route price', totalKobo: 480000 });
    assert.equal(amended.state, 'awaiting_logistics_acceptance');
    const quotes = (await L.detail(f.admin.secret, id)).quotes;
    assert.equal(quotes[0].amendsQuoteId, q2.quote.id); assert.equal(quotes[0].totalKobo, 480000); assert.equal(quotes.length, 3);
  } finally { await f.db.close(); }
});

test('high-value and blocked parcels need risk handling before payment', async () => {
  const { f, L, reservedOrder } = await setup();
  try {
    const order = await reservedOrder();
    const { id } = await L.openShipment(f.admin.secret, order.id, { providerId: 'jam-forte' });
    await L.updateParcel(f.admin.secret, id, { version: await v(L, f.admin.secret, id), originArea: 'Maitama', declaredValueKobo: 250_000_00 });
    assert.equal((await L.detail(f.admin.secret, id)).shipment.highValue, true);
    await L.verifyRoute(f.admin.secret, id, { version: await v(L, f.admin.secret, id), originChecked: true, destinationChecked: true });
    await f.db.query("UPDATE delivery_zones SET name='Asokoro'");
    const q = await L.issueQuote(f.admin.secret, id, { version: await v(L, f.admin.secret, id) });
    assert.equal(q.quote.breakdown.zoneCode, '3'); assert.equal(q.quote.breakdown.zoneSource, 'area_name'); assert.equal(q.quote.totalKobo, 600000);
    const accept = { providerReference: 'JAM-WA-002', declaredValueAccepted: true, windowStart: new Date(Date.now() + 3600000).toISOString(), windowEnd: new Date(Date.now() + 7200000).toISOString(), termsOverrideReason: 'Pilot override approved', quoteId: q.quote.id };
    await assert.rejects(L.recordProviderAcceptance(f.admin.secret, id, { ...accept, version: await v(L, f.admin.secret, id) }), { code: 'RISK_REVIEW_REQUIRED' });
    await assert.rejects(L.approveRisk(f.admin.secret, id, { version: await v(L, f.admin.secret, id), note: 'Checked the hamper contents' }), { code: 'PROVIDER_APPROVAL_REQUIRED' });
    await L.approveRisk(f.admin.secret, id, { version: await v(L, f.admin.secret, id), note: 'Checked the hamper contents', providerApprovalReference: 'JAM email 10 Dec', insuranceNote: 'Fendora self-insures the excess above the limit.' });
    assert.equal((await L.recordProviderAcceptance(f.admin.secret, id, { ...accept, version: await v(L, f.admin.secret, id) })).state, 'ready_for_payment');
    await L.updateParcel(f.admin.secret, id, { version: await v(L, f.admin.secret, id), categories: ['hazardous'] });
    await assert.rejects(L.approveRisk(f.admin.secret, id, { version: await v(L, f.admin.secret, id), note: 'Trying to approve anyway' }), { code: 'PARCEL_BLOCKED' });
  } finally { await f.db.close(); }
});

test('chain of custody after payment: preparation, booking, evidence and verified delivery', async () => {
  const { f, L, reservedOrder, proof, markPaid, prepare } = await setup();
  try {
    const a = await reservedOrder(), b = await reservedOrder();
    await markPaid(a.id); await markPaid(b.id);
    const s = await L.openShipment(f.admin.secret, a.id, { providerId: 'jam-forte' });
    const other = await L.openShipment(f.admin.secret, b.id, { providerId: 'jam-forte' });
    assert.equal(s.state, 'paid');
    const id = s.id;
    // Vendors can only touch their own shipments and only vendor transitions.
    await assert.rejects(L.transition(f.outsider.secret, id, { version: s.version, to: 'preparing_parcel' }, 'vendor'), { code: 'NOT_FOUND' });
    await L.transition(f.vendor.secret, id, { version: s.version, to: 'preparing_parcel' }, 'vendor');
    await assert.rejects(L.transition(f.vendor.secret, id, { version: await v(L, f.admin.secret, id), to: 'ready_for_pickup' }, 'vendor'), { code: 'PREPARATION_INCOMPLETE' });
    await L.updateParcel(f.admin.secret, id, { version: await v(L, f.admin.secret, id), declaredValueKobo: 30_000_00 });
    assert.equal((await prepare(id)).complete, true);
    await L.transition(f.vendor.secret, id, { version: await v(L, f.admin.secret, id), to: 'ready_for_pickup' }, 'vendor');
    const booking = { bookingReference: 'JAM-BK-77', riderName: 'Rider One', riderPhone: '+2348000000001', riderIdReference: 'JAM-R-12' };
    // Opened after payment: no accepted quote yet, so dispatch is refused.
    await assert.rejects(L.transition(f.admin.secret, id, { version: await v(L, f.admin.secret, id), to: 'rider_assigned', ...booking }), { code: 'QUOTE_REQUIRED' });
    // Late quote for a shipment opened after payment: priced and provider-accepted without changing state.
    await L.updateParcel(f.admin.secret, id, { version: await v(L, f.admin.secret, id), originArea: 'Garki' });
    await L.verifyRoute(f.admin.secret, id, { version: await v(L, f.admin.secret, id), originChecked: true, destinationChecked: true });
    const late = await L.issueQuote(f.admin.secret, id, { version: await v(L, f.admin.secret, id), zoneCode: '1B' });
    assert.equal(late.state, 'ready_for_pickup');
    await assert.rejects(L.transition(f.admin.secret, id, { version: late.version, to: 'rider_assigned', ...booking }), { code: 'QUOTE_REQUIRED' }); // issued but not yet provider-accepted
    const lateAccept = await L.recordProviderAcceptance(f.admin.secret, id, { version: late.version, quoteId: late.quote.id, providerReference: 'JAM-WA-9', declaredValueAccepted: true, windowStart: new Date().toISOString(), windowEnd: new Date(Date.now() + 3600000).toISOString(), termsOverrideReason: 'Pilot override approved' });
    assert.equal(lateAccept.state, 'ready_for_pickup');
    const assigned = await L.transition(f.admin.secret, id, { version: await v(L, f.admin.secret, id), to: 'rider_assigned', ...booking });
    assert.equal(assigned.state, 'rider_assigned');
    // Duplicate provider booking reference is rejected for another shipment.
    await f.db.query("UPDATE shipments SET state='ready_for_pickup',declared_value_kobo=1000,weight_grams=1,length_mm=1,width_mm=1,height_mm=1,declared_value_confirmed_at=now(),risk_class='standard',accepted_quote_id=$2 WHERE id=$1", [other.id, late.quote.id]);
    await assert.rejects(L.transition(f.admin.secret, other.id, { version: await v(L, f.admin.secret, other.id), to: 'rider_assigned', ...booking }), { code: 'DUPLICATE_BOOKING' });
    await assert.rejects(L.transition(f.admin.secret, id, { version: assigned.version, to: 'collected' }), { code: 'PICKUP_EVIDENCE_REQUIRED' });
    await L.transition(f.admin.secret, id, { version: assigned.version, to: 'collected', evidenceUploadIds: [await proof()] });
    await L.transition(f.admin.secret, id, { version: await v(L, f.admin.secret, id), to: 'in_transit' });
    await assert.rejects(L.transition(f.admin.secret, id, { version: await v(L, f.admin.secret, id), to: 'delivered_pending_verification' }), { code: 'DELIVERY_EVIDENCE_REQUIRED' });
    await L.transition(f.admin.secret, id, { version: await v(L, f.admin.secret, id), to: 'delivered_pending_verification', evidenceUploadIds: [await proof()] });
    await assert.rejects(L.transition(f.admin.secret, id, { version: await v(L, f.admin.secret, id), to: 'delivery_verified' }), { code: 'VERIFICATION_REQUIRED' });
    // Delivery code: only the customer sees it; admins type what the rider reports, and wrong tries are kept.
    const mine = (await L.customerView(f.customer.secret, a.id)).shipment!;
    assert.match(mine.deliveryCode!, /^\d{6}$/);
    assert.deepEqual((await L.customerView(f.other.secret, a.id)).shipment, null);
    assert.equal(JSON.stringify(await L.detail(f.admin.secret, id)).includes(mine.deliveryCode!), false);
    const wrong = mine.deliveryCode === '000000' ? '111111' : '000000';
    const miss = await L.checkDeliveryCode(f.admin.secret, id, { version: await v(L, f.admin.secret, id), code: wrong });
    assert.equal(miss.matched, false); assert.equal(miss.attemptsLeft, 4);
    await assert.rejects(L.transition(f.admin.secret, id, { version: await v(L, f.admin.secret, id), to: 'delivery_verified', recipientConfirmation: 'code' }), { code: 'VERIFICATION_REQUIRED' });
    assert.equal((await L.checkDeliveryCode(f.admin.secret, id, { version: await v(L, f.admin.secret, id), code: mine.deliveryCode })).matched, true);
    assert.deepEqual((await L.detail(f.admin.secret, id)).deliveryCode, { issued: true, verified: true, attemptsLeft: 3 });
    // No recipient photo without the sender's consent.
    await assert.rejects(L.transition(f.admin.secret, id, { version: await v(L, f.admin.secret, id), to: 'delivery_verified', recipientConfirmation: 'code', includesRecipientPhoto: true, evidenceUploadIds: [await proof()] }), { code: 'PHOTO_CONSENT_REQUIRED' });
    assert.equal((await L.customerView(f.customer.secret, a.id)).shipment!.deliveryCode, null);
    await assert.rejects(L.transition(f.admin.secret, id, { version: await v(L, f.admin.secret, id), to: 'delivery_verified', exceptionApproved: true, reason: 'Gateman received it' }), { code: 'VERIFICATION_REQUIRED' });
    const done = await L.transition(f.admin.secret, id, { version: await v(L, f.admin.secret, id), to: 'delivery_verified', exceptionApproved: true, reason: 'Recipient travelling; gateman signed', evidenceUploadIds: [await proof()] });
    assert.equal(done.state, 'delivery_verified');
    const detail = await L.detail(f.admin.secret, id);
    assert.equal(detail.events.at(-1)?.type, 'delivery_exception_approved');
    assert.deepEqual(detail.shipment.rider, { name: 'Rider One', phone: '+2348000000001', idReference: 'JAM-R-12' });
    const stored = (await f.db.query<{ private_rider: string }>('SELECT private_rider FROM shipments WHERE id=$1', [id])).rows[0].private_rider;
    assert.ok(!stored.includes('2348000000001'));
    // Vendor view: no recipient, price or rider phone.
    const vendorView = await L.vendorView(f.vendor.secret, a.id);
    assert.deepEqual(vendorView.rider, { name: 'Rider One', idReference: 'JAM-R-12' });
    assert.equal(JSON.stringify(vendorView).includes('2348000000001'), false);
    await assert.rejects(f.db.query('UPDATE shipment_events SET note=$1', ['tamper']), /insert-only/);
    const list = await L.list(f.admin.secret, new URLSearchParams('bucket=verified'));
    assert.equal(list.shipments.length, 1); assert.equal(list.counts.verified, 1);
  } finally { await f.db.close(); }
});

test('provider reassignment, deactivation and post-payment cost amendments', async () => {
  const { f, L, reservedOrder, markPaid } = await setup();
  try {
    await L.createProvider(f.admin.secret, { id: 'fendora-bikes', name: 'Fendora bikes', kind: 'internal' });
    await assert.rejects(L.setProviderActive(f.admin.secret, 'fendora-bikes', { active: true, version: 0, reason: 'Go live' }), { code: 'TERMS_REQUIRED' });
    const published = await L.publishTerms(f.admin.secret, 'fendora-bikes', { terms: Object.fromEntries(Object.entries(T).map(([k, t]) => [k, { value: t.value, status: 'fendora_policy' }])), note: 'Own riders', baseVersion: 0 });
    assert.deepEqual(published.unconfirmedTerms, []);
    await assert.rejects(L.publishTerms(f.admin.secret, 'fendora-bikes', { terms: T, note: 'Stale edit', baseVersion: 0 }), { code: 'STALE_VERSION' });
    const card = await L.createRateCard(f.admin.secret, 'fendora-bikes', { zones: [{ code: 'A', name: 'Central', feeKobo: 250000 }], contractStatus: 'fendora_policy', note: 'Own delivery prices' });
    await L.activateRateCard(f.admin.secret, card.id);
    await L.setProviderActive(f.admin.secret, 'fendora-bikes', { active: true, version: 0, reason: 'Go live' });

    const order = await reservedOrder();
    const s = await L.openShipment(f.admin.secret, order.id, { providerId: 'jam-forte' });
    const moved = await L.reassignProvider(f.admin.secret, s.id, { version: s.version, providerId: 'fendora-bikes', reason: 'JAM-Forte has no riders today' });
    assert.equal(moved.state, 'awaiting_logistics_quotation');
    assert.equal((await L.detail(f.admin.secret, s.id)).shipment.providerId, 'fendora-bikes');

    await L.setProviderActive(f.admin.secret, 'jam-forte', { active: false, version: 1, reason: 'Contract paused' });
    const order2 = await reservedOrder();
    await assert.rejects(L.openShipment(f.admin.secret, order2.id, { providerId: 'jam-forte' }), { code: 'PROVIDER_INACTIVE' });

    // Post-payment amendment: customer price fixed, provider cost recorded with a reason.
    await f.db.query("UPDATE shipments SET origin_area='Wuse',origin_verified_at=now(),destination_verified_at=now() WHERE id=$1", [s.id]);
    const q = await L.issueQuote(f.admin.secret, s.id, { version: await v(L, f.admin.secret, s.id), zoneCode: 'A' });
    await f.db.query("UPDATE shipments SET accepted_quote_id=$2,state='paid',declared_value_kobo=100000,declared_value_confirmed_at=now() WHERE id=$1", [s.id, q.quote.id]);
    await markPaid(order.id);
    const amended = await L.amendQuote(f.admin.secret, s.id, { version: await v(L, f.admin.secret, s.id), reason: 'Rider fuel surcharge agreed', providerCostKobo: 300000, totalKobo: 1 });
    const latest = (await L.detail(f.admin.secret, s.id)).quotes[0];
    assert.equal(latest.id, amended.quoteId); assert.equal(latest.totalKobo, 250000); assert.equal(latest.providerCostKobo, 300000); assert.equal(latest.amendsQuoteId, q.quote.id);
  } finally { await f.db.close(); }
});

test('vendor preparation checklist: evidence, ordering, reference check and risk recalculation', async () => {
  const { f, L, reservedOrder, markPaid, parcelPhoto, prepare } = await setup();
  try {
    await L.savePickupArea(f.vendor.secret, { area: 'Kubwa' });
    const order = await reservedOrder();
    await markPaid(order.id);
    const s = await L.openShipment(f.admin.secret, order.id, { providerId: 'jam-forte' });
    assert.equal(s.originArea, 'Kubwa'); assert.equal(s.declaredValueKobo, 10000);
    const id = s.id;
    await assert.rejects(L.recordPreparation(f.vendor.secret, id, { version: s.version, task: 'product_inspection', note: 'Looks fine to me' }, 'vendor'), { code: 'INVALID_STATE' });
    await L.transition(f.vendor.secret, id, { version: s.version, to: 'preparing_parcel' }, 'vendor');
    const ver = () => v(L, f.admin.secret, id);
    await assert.rejects(L.recordPreparation(f.outsider.secret, id, { version: await ver(), task: 'product_inspection', note: 'Not my order at all' }, 'vendor'), { code: 'NOT_FOUND' });
    await assert.rejects(L.recordPreparation(f.vendor.secret, id, { version: await ver(), task: 'product_photos' }, 'vendor'), { code: 'EVIDENCE_REQUIRED' });
    await assert.rejects(L.recordPreparation(f.vendor.secret, id, { version: await ver(), task: 'product_photos', uploadIds: [await parcelPhoto(f.outsider.id)] }, 'vendor'), { code: 'EVIDENCE_NOT_FOUND' });
    await assert.rejects(L.recordPreparation(f.vendor.secret, id, { version: await ver(), task: 'shipment_reference', reference: 'FSH-WRONG' }, 'vendor'), { code: 'REFERENCE_MISMATCH' });
    await assert.rejects(L.recordPreparation(f.vendor.secret, id, { version: await ver(), task: 'readiness_confirmation', confirmed: true }, 'vendor'), { code: 'PREPARATION_INCOMPLETE' });
    await assert.rejects(L.recordPreparation(f.vendor.secret, id, { version: await ver(), task: 'serial_numbers', serials: [] }, 'vendor'), { code: 'INVALID_INPUT' });
    // Overweight parcel: risk moves to review; readiness then needs a risk approval before dispatch.
    const done = await prepare(id, 26_000, [400, 300, 300]);
    assert.equal(done.complete, true);
    const detail = await L.detail(f.admin.secret, id);
    assert.equal(detail.shipment.weightGrams, 26000); assert.equal(detail.shipment.riskClass, 'review');
    assert.ok(detail.preparation.every(t => t.done));
    // A change after readiness makes readiness stale until reconfirmed.
    const again = await L.recordPreparation(f.vendor.secret, id, { version: await ver(), task: 'sealed_parcel_photo', uploadIds: [await parcelPhoto()] }, 'vendor');
    assert.equal(again.complete, false);
    await assert.rejects(L.transition(f.vendor.secret, id, { version: await ver(), to: 'ready_for_pickup' }, 'vendor'), { code: 'PREPARATION_INCOMPLETE' });
    const ready = await L.recordPreparation(f.vendor.secret, id, { version: await ver(), task: 'readiness_confirmation', confirmed: true }, 'vendor');
    assert.equal(ready.complete, true);
    await L.transition(f.vendor.secret, id, { version: await ver(), to: 'ready_for_pickup' }, 'vendor');
    const view = await L.vendorView(f.vendor.secret, order.id);
    assert.equal(view.preparationComplete, true); assert.equal(view.preparation.length, 8);
    await assert.rejects(f.db.query('DELETE FROM shipment_preparation_entries'), /insert-only/);
    // Evidence history keeps both sealed-parcel photos.
    assert.equal((await f.db.query("SELECT count(*)::int AS n FROM shipment_preparation_entries WHERE shipment_id=$1 AND task='sealed_parcel_photo'", [id])).rows[0].n, 2);
  } finally { await f.db.close(); }
});

test('an unmeasured parcel can be accepted before payment but not dispatched; declared value defaults to the gift price', async () => {
  const { f, L, reservedOrder } = await setup();
  try {
    await f.db.query('UPDATE product_variants SET price_kobo=4500000');
    const order = await reservedOrder();
    const s = await L.openShipment(f.admin.secret, order.id, { providerId: 'jam-forte' });
    assert.equal(s.declaredValueKobo, 4500000); assert.equal(s.riskClass, 'review');
    await L.updateParcel(f.admin.secret, s.id, { version: s.version, originArea: 'Kubwa' });
    await L.verifyRoute(f.admin.secret, s.id, { version: await v(L, f.admin.secret, s.id), originChecked: true, destinationChecked: true });
    const q = await L.issueQuote(f.admin.secret, s.id, { version: await v(L, f.admin.secret, s.id), zoneCode: '1A' });
    const r = await L.recordProviderAcceptance(f.admin.secret, s.id, { version: q.version, quoteId: q.quote.id, providerReference: 'JAM-1', declaredValueAccepted: true, windowStart: new Date().toISOString(), windowEnd: new Date(Date.now() + 3600000).toISOString(), termsOverrideReason: 'Pilot override approved' });
    assert.equal(r.state, 'ready_for_payment');
    // A category risk still blocks acceptance-stage clearance.
    assert.equal((await L.detail(f.admin.secret, s.id)).riskCleared, false);
  } finally { await f.db.close(); }
});

async function withFlags<T>(flags: Record<string, string | undefined>, fn: () => Promise<T>) {
  const previous = Object.fromEntries(Object.keys(flags).map(k => [k, process.env[k]]));
  for (const [k, v] of Object.entries(flags)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  try { return await fn(); } finally { for (const [k, v] of Object.entries(previous)) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
}

test('checkout gate: payment waits for a provider-confirmed delivery price', () => withFlags({ LOGISTICS_ENABLED: 'true', LOGISTICS_CHECKOUT_GATE: 'true', APP_ORIGIN: 'http://localhost:3000' }, async () => {
  const { f, L, reservedOrder, advance, now } = await setup();
  try {
    const p = checkout(f.db, now), ship = fulfilment(f.db, KEY);
    await f.db.query("INSERT INTO packaging_options(id,name,price_kobo) VALUES('wrap','Gift wrap',50000)");
    const order = await reservedOrder();
    const quote = async () => p.change(f.customer.secret, order.id, { version: (await p.summary(f.customer.secret, order.id)).version, packagingId: 'wrap' }, 'auto-quote');
    await assert.rejects(L.ensureCheckoutShipment(f.other.secret, order.id), { code: 'NOT_FOUND' });
    assert.deepEqual(await L.ensureCheckoutShipment(f.customer.secret, order.id), { opened: true });
    assert.deepEqual(await L.ensureCheckoutShipment(f.customer.secret, order.id), { opened: false });
    // Fendora's admins are told once that a delivery price is waiting.
    assert.equal((await f.db.query("SELECT id FROM notifications WHERE title='Delivery price needed'")).rows.length, (await f.db.query("SELECT user_id FROM user_roles WHERE role='admin'")).rows.length);
    assert.ok((await f.db.query("SELECT id FROM notifications WHERE title='Delivery price needed'")).rows.length > 0);
    // No flat zone fee is used: the customer cannot get a total until the courier price is confirmed.
    await assert.rejects(quote(), { code: 'LOGISTICS_QUOTE_PENDING' });
    const id = (await f.db.query<{ id: string }>('SELECT id FROM shipments WHERE order_id=$1', [order.id])).rows[0].id;
    const zone = (await f.db.query<{ zone_id: string }>('SELECT zone_id FROM order_deliveries WHERE order_id=$1', [order.id])).rows[0].zone_id;
    await L.mapZoneArea(f.admin.secret, 'jam-forte', { deliveryZoneId: zone, zoneCode: '2' });
    const confirm = async () => {
      if ((await L.detail(f.admin.secret, id)).shipment.originArea !== 'Kubwa') await L.updateParcel(f.admin.secret, id, { version: await v(L, f.admin.secret, id), originArea: 'Kubwa' });
      await L.verifyRoute(f.admin.secret, id, { version: await v(L, f.admin.secret, id), originChecked: true, destinationChecked: true });
      const q = await L.issueQuote(f.admin.secret, id, { version: await v(L, f.admin.secret, id) });
      await L.recordProviderAcceptance(f.admin.secret, id, { version: await v(L, f.admin.secret, id), quoteId: q.quote.id, providerReference: 'JAM-WA-77', declaredValueAccepted: true, windowStart: new Date(now() + 3600000).toISOString(), windowEnd: new Date(now() + 7200000).toISOString(), termsOverrideReason: 'Pilot override approved' });
      return q.quote.id;
    };
    await confirm();
    // The customer switches to a surprise delivery: the confirmed price no longer applies.
    const plan = { zoneId: zone, recipientName: 'Ada', phone: '+2348011111111', address: '12 Example Close, Wuse 2', landmark: 'Opposite the pharmacy', deliveryMode: 'surprise', senderPhone: '+447700900000', photoConsent: false };
    await assert.rejects(ship.delivery(f.customer.secret, order.id, { ...plan, senderPhone: '', version: (await p.summary(f.customer.secret, order.id)).version }), { code: 'INVALID_INPUT' });
    await ship.delivery(f.customer.secret, order.id, { ...plan, version: (await p.summary(f.customer.secret, order.id)).version });
    let detail = await L.detail(f.admin.secret, id);
    assert.equal(detail.shipment.state, 'awaiting_logistics_quotation'); assert.equal(detail.shipment.deliveryMode, 'surprise');
    assert.equal(detail.recipient.contactBeforeArrival, 'sender'); assert.equal(detail.recipient.landmark, 'Opposite the pharmacy');
    await assert.rejects(quote(), { code: 'LOGISTICS_QUOTE_PENDING' });
    const quoteId = await confirm();
    await quote();
    const summary = await p.summary(f.customer.secret, order.id);
    const details = summary.quote!.details as { deliveryKobo: number; totalKobo: number; pricingSource: string; logisticsQuoteId: string };
    assert.equal(details.deliveryKobo, 400000); assert.equal(details.pricingSource, 'logistics_quote'); assert.equal(details.logisticsQuoteId, quoteId);
    await p.change(f.customer.secret, order.id, { version: summary.version, quoteId: summary.quote!.id, totalKobo: details.totalKobo }, 'accept-quote');
    // Payment start re-checks the confirmed price and its expiry.
    await f.db.transaction(t => assertPaymentGate(t, order.id, summary.quote!.id as string, now()));
    advance(121 * 60000);
    await assert.rejects(f.db.transaction(t => assertPaymentGate(t, order.id, summary.quote!.id as string, now())), { code: 'LOGISTICS_QUOTE_EXPIRED' });
    advance(-121 * 60000);
    // Verified payment moves the shipment to paid with the confirmed price kept.
    let version = (await p.summary(f.admin.secret, order.id, true)).version;
    const receipt = await p.change(f.admin.secret, order.id, { version, bankReference: 'BANK-GATE-1', receivedKobo: details.totalKobo, receiptNote: 'Transfer seen in bank' }, 'record-payment') as { paymentId: string; version: number };
    await p.change(f.admin.secret, order.id, { version: receipt.version, paymentId: receipt.paymentId, bankReceiptChecked: true }, 'verify-payment');
    detail = await L.detail(f.admin.secret, id);
    assert.equal(detail.shipment.state, 'paid'); assert.equal(detail.shipment.acceptedQuoteId, quoteId);
    assert.equal(detail.events.at(-1)?.type, 'payment_verified');
    // Vendors are told to keep a surprise discreet.
    assert.equal((await L.vendorView(f.vendor.secret, order.id)).discreet, true);
  } finally { await f.db.close(); }
}));

test('payment verified on a shipment that was not ready: paid, acceptance cleared, needs a post-payment quote', () => withFlags({ LOGISTICS_ENABLED: 'true', LOGISTICS_CHECKOUT_GATE: undefined }, async () => {
  const { f, L, reservedOrder, markPaid, now } = await setup();
  try {
    const order = await reservedOrder();
    const s = await L.openShipment(f.admin.secret, order.id, { providerId: 'jam-forte' });
    await f.db.transaction(t => assertPaymentGate(t, order.id, null, now())); // gate off: no check
    await markPaid(order.id);
    await f.db.transaction(t => shipmentPaymentVerified(t, order.id, now()));
    const d = await L.detail(f.admin.secret, s.id);
    assert.equal(d.shipment.state, 'paid'); assert.equal(d.shipment.acceptedQuoteId, null);
    assert.match(d.events.at(-1)!.note as string, /Record a provider quote/);
    // Flag off: nothing happens.
    await withFlags({ LOGISTICS_ENABLED: undefined }, () => f.db.transaction(t => shipmentPaymentVerified(t, order.id, now())));
    assert.equal((await L.detail(f.admin.secret, s.id)).shipment.version, d.shipment.version);
  } finally { await f.db.close(); }
}));

test('extra charges, incidents with separate ledgers, invoice reconciliation and margin', async () => {
  const { f, L, reservedOrder, markPaid, proof, now } = await setup();
  try {
    const F = logisticsFinance(f.db, now), A = f.admin.secret;
    const order = await reservedOrder(); await markPaid(order.id);
    const { id } = await L.openShipment(A, order.id, { providerId: 'jam-forte' });
    await L.updateParcel(A, id, { version: await v(L, A, id), originArea: 'Kubwa' });
    await L.verifyRoute(A, id, { version: await v(L, A, id), originChecked: true, destinationChecked: true });
    const q = await L.issueQuote(A, id, { version: await v(L, A, id), zoneCode: '2' });
    await L.recordProviderAcceptance(A, id, { version: await v(L, A, id), quoteId: q.quote.id, providerReference: 'JAM-WA-5', declaredValueAccepted: true, windowStart: new Date(now()).toISOString(), windowEnd: new Date(now() + 3600000).toISOString(), termsOverrideReason: 'Pilot override approved' });
    await f.db.query("UPDATE shipments SET state='delivery_verified',booking_reference='JAM-BK-1',verified_at=now() WHERE id=$1", [id]);

    // Waiting: 37 minutes, 15 free, ₦500 per started 10 minutes = 3 blocks.
    const w1 = await F.proposeCharge(A, id, { kind: 'waiting', minutesWaited: 37, arrivedAt: '2026-12-10T10:00:00Z', reason: 'Recipient not at the gate' });
    assert.equal(w1.amountKobo, 150000);
    await assert.rejects(F.proposeCharge(A, id, { kind: 'waiting', minutesWaited: 37, arrivedAt: '2026-12-10T10:00:00Z', reason: 'Same wait again' }), { code: 'DUPLICATE_CHARGE' });
    await assert.rejects(F.decideCharge(A, w1.id, { decision: 'approve', payer: 'customer', note: 'Looks fine' }), { code: 'EVIDENCE_REQUIRED' });
    await F.decideCharge(A, w1.id, { decision: 'reject', note: 'No timestamped evidence' });
    await assert.rejects(F.decideCharge(A, w1.id, { decision: 'approve', payer: 'customer', note: 'Changed my mind' }), { code: 'ALREADY_DECIDED' });
    const w2 = await F.proposeCharge(A, id, { kind: 'waiting', minutesWaited: 20, providerReference: 'JAM-W-1', reason: 'Second visit wait', evidenceUploadIds: [await proof()] });
    assert.equal(w2.amountKobo, 50000);
    await assert.rejects(F.decideCharge(A, w2.id, { decision: 'approve', note: 'Evidence checked' }), { code: 'INVALID_INPUT' }); // payer must be chosen
    await F.decideCharge(A, w2.id, { decision: 'approve', payer: 'customer', note: 'Evidence checked' });
    await assert.rejects(F.proposeCharge(A, id, { kind: 'cancellation', reason: 'Customer cancelled' }), { code: 'NOT_DISPATCHED' });

    // Incident: provider liability ceiling is the accepted declared value (the gift price here).
    const inc = await F.openIncident(A, id, { kind: 'damage', description: 'Box crushed on arrival', evidenceUploadIds: [await proof()] });
    assert.equal(inc.claimCeilingKobo, 10000);
    await assert.rejects(F.addIncidentEntry(A, inc.id, { ledger: 'provider_claim', entry: 'expected', amountKobo: 20000, note: 'Full replacement' }), { code: 'CLAIM_ABOVE_CEILING' });
    await F.addIncidentEntry(A, inc.id, { ledger: 'provider_claim', entry: 'expected', amountKobo: 10000, note: 'Declared value' });
    await assert.rejects(F.addIncidentEntry(A, inc.id, { ledger: 'customer_refund', entry: 'received', amountKobo: 10000, note: 'Wrong way round', reference: 'X-1' }), { code: 'INVALID_INPUT' });
    await assert.rejects(F.addIncidentEntry(A, inc.id, { ledger: 'provider_claim', entry: 'received', amountKobo: 10000, note: 'Paid by JAM' }), { code: 'INVALID_INPUT' }); // reference needed
    let fin = await F.shipmentFinance(A, id);
    await assert.rejects(F.resolveIncident(A, inc.id, { version: fin.incidents[0].version, status: 'closed', resolution: 'Provider paid the claim' }), { code: 'INCIDENT_UNSETTLED' });
    await F.addIncidentEntry(A, inc.id, { ledger: 'provider_claim', entry: 'received', amountKobo: 10000, reference: 'JAM-TRF-9', note: 'Paid by JAM' });
    await F.resolveIncident(A, inc.id, { version: fin.incidents[0].version, status: 'closed', resolution: 'Provider paid the claim' });
    fin = await F.shipmentFinance(A, id);
    assert.equal(fin.incidents[0].status, 'closed'); assert.equal(fin.incidents[0].totals.claimReceivedKobo, 10000);
    await assert.rejects(f.db.query('UPDATE logistics_incident_entries SET amount_kobo=1'), /insert-only/);

    // Invoice: base cost + approved charge match; an unknown booking is flagged.
    const inv = await F.recordInvoice(A, 'jam-forte', { invoiceNumber: 'JAM-INV-001', periodStart: '2026-12-01', periodEnd: '2026-12-07', totalKobo: 450100, receivedOn: '2026-12-08',
      lines: [{ bookingReference: 'JAM-BK-1', amountKobo: 400000, description: 'Delivery' }, { chargeId: w2.id, amountKobo: 50000, description: 'Waiting' }, { bookingReference: 'JAM-BK-404', amountKobo: 100, description: 'Unknown' }] });
    assert.equal(String(inv.invoice.dueOn instanceof Date ? inv.invoice.dueOn.toISOString().slice(0, 10) : inv.invoice.dueOn).slice(0, 10), '2026-12-15');
    assert.deepEqual(inv.reconciliation.issues.map(i => i.code), ['UNKNOWN_BOOKING']);
    await assert.rejects(F.setInvoiceStatus(A, inv.invoice.id, { version: inv.invoice.version, status: 'reconciled', note: 'All good' }), { code: 'RECONCILIATION_ISSUES' });
    await assert.rejects(F.setInvoiceStatus(A, inv.invoice.id, { version: inv.invoice.version, status: 'paid', note: 'Paid by bank', paymentReference: 'TRF-1', paidOn: '2026-12-09' }), { code: 'NOT_RECONCILED' });
    await assert.rejects(F.recordInvoice(A, 'jam-forte', { invoiceNumber: 'JAM-INV-001', periodStart: '2026-12-01', periodEnd: '2026-12-07', totalKobo: 1 }), { code: 'DUPLICATE_INVOICE' });
    const second = await F.recordInvoice(A, 'jam-forte', { invoiceNumber: 'JAM-INV-002', periodStart: '2026-12-01', periodEnd: '2026-12-07', totalKobo: 450000,
      lines: [{ bookingReference: 'JAM-BK-1', amountKobo: 400000, description: 'Delivery again' }, { chargeId: w2.id, amountKobo: 50000, description: 'Waiting again' }] });
    assert.ok(second.reconciliation.issues.filter(i => i.code === 'DUPLICATE_BILLING').length >= 2);
    const ok = await F.setInvoiceStatus(A, inv.invoice.id, { version: inv.invoice.version, status: 'reconciled', note: 'JAM-BK-404 is a test line JAM will credit', override: true });
    assert.equal(ok.invoice.status, 'reconciled');
    assert.equal((await F.setInvoiceStatus(A, inv.invoice.id, { version: ok.invoice.version, status: 'paid', note: 'Paid by transfer', paymentReference: 'TRF-1', paidOn: '2026-12-09' })).invoice.status, 'paid');

    const margin = await F.margin(A, new URLSearchParams());
    assert.deepEqual(margin.providers.map(p => [p.deliveries, p.deliveryRevenueKobo, p.providerCostKobo, p.chargesBilledKobo, p.chargesRecoveredKobo, p.marginKobo]), [[1, 400000, 400000, 50000, 50000, 0]]);
    assert.equal(margin.incidents.claimsReceivedKobo, 10000);
  } finally { await f.db.close(); }
});

test('evidence retention: preview, legal hold, blockers, confirmed purge', async () => {
  const { f, L, reservedOrder, markPaid, proof, now } = await setup();
  try {
    const R = logisticsRetention(f.db, KEY, now), F = logisticsFinance(f.db, now), A = f.admin.secret;
    const make = async (closedMonthsAgo: number) => {
      const o = await reservedOrder(); await markPaid(o.id);
      const { id } = await L.openShipment(A, o.id, { providerId: 'jam-forte' });
      const photo = await proof();
      await f.db.query("UPDATE shipments SET state='delivery_verified',verified_at=now()-make_interval(months=>$2),private_rider='sealed',delivery_code='sealed' WHERE id=$1", [id, closedMonthsAgo]);
      await f.db.query("UPDATE shipments SET version=version+1 WHERE id=$1", [id]);
      await f.db.query("INSERT INTO shipment_events(id,shipment_id,shipment_version,actor_role,event_type,from_state,to_state,evidence_upload_ids) SELECT $1,$2,version,'admin','moved_to_collected','paid','paid',$3 FROM shipments WHERE id=$2", [randomUUID(), id, [photo]]);
      return { id, photo };
    };
    const old = await make(7), recent = await make(1), held = await make(8), disputed = await make(9);
    const hold = await R.placeHold(A, held.id, { reason: 'Customer dispute pending with the bank' });
    await assert.rejects(R.placeHold(A, held.id, { reason: 'Second hold on the same shipment' }), { code: 'HOLD_EXISTS' });
    await F.openIncident(A, disputed.id, { kind: 'loss', description: 'Customer says it never arrived' });
    const preview = await R.preview(A);
    assert.deepEqual(preview.eligible.map(e => e.shipmentId), [old.id]);
    assert.equal(preview.notDue, 1);
    assert.deepEqual(Object.fromEntries(preview.blocked.map(b => [b.shipmentId, b.blockers])), { [held.id]: ['legal hold'], [disputed.id]: ['open incident'] });
    const ids = [old.id, held.id];
    await withFlags({ LOGISTICS_RETENTION_PURGE: undefined }, async () => assert.rejects(R.purge(A, { shipmentIds: ids, confirm: 'PURGE 2' }), { code: 'PURGE_DISABLED' }));
    await withFlags({ LOGISTICS_RETENTION_PURGE: 'true' }, async () => {
      await assert.rejects(R.purge(A, { shipmentIds: ids, confirm: 'PURGE' }), { code: 'CONFIRMATION_REQUIRED' });
      // The 6-month retention term is still proposed: deleting on it needs a recorded override.
      await assert.rejects(R.purge(A, { shipmentIds: ids, confirm: 'PURGE 2' }), { code: 'TERM_UNCONFIRMED' });
      const before = (await f.db.query<{ payload: string }>('SELECT payload FROM uploads WHERE id=$1', [old.photo])).rows[0].payload;
      const run = await R.purge(A, { shipmentIds: ids, confirm: 'PURGE 2', termsOverrideReason: 'Founder approved 6 months for the pilot' });
      assert.deepEqual(run.purged, [old.id]); assert.equal(run.uploadsPurged, 1);
      assert.deepEqual(run.skipped, [{ shipmentId: held.id, reason: 'legal hold' }]);
      const up = (await f.db.query<{ payload: string; purged_at: Date | null }>('SELECT payload,purged_at FROM uploads WHERE id=$1', [old.photo])).rows[0];
      assert.notEqual(up.payload, before); assert.ok(up.purged_at);
      const s = (await f.db.query<{ private_rider: string | null; delivery_code: string | null; evidence_purged_at: Date | null }>('SELECT private_rider,delivery_code,evidence_purged_at FROM shipments WHERE id=$1', [old.id])).rows[0];
      assert.equal(s.private_rider, null); assert.equal(s.delivery_code, null); assert.ok(s.evidence_purged_at);
      assert.equal((await L.detail(A, old.id)).events.at(-1)?.type, 'evidence_purged');
      // Held evidence is untouched; releasing the hold makes it eligible.
      assert.equal((await f.db.query<{ purged_at: Date | null }>('SELECT purged_at FROM uploads WHERE id=$1', [held.photo])).rows[0].purged_at, null);
      await R.releaseHold(A, hold.id, { reason: 'Bank dispute closed in our favour' });
      assert.deepEqual((await R.preview(A)).eligible.map(e => e.shipmentId), [held.id]);
      await assert.rejects(f.db.query('DELETE FROM logistics_retention_runs'), /insert-only/);
    });
  } finally { await f.db.close(); }
});
