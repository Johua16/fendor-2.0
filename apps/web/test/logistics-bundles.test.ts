// Multi-vendor gift bundles, GoCaby signed webhooks and JAM-Forte billing parsing. Courier replies are
// MOCKS shaped like the sandbox replies of 23 Dec 2026; nothing here proves live behaviour.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { fixture } from './order-fixture.ts';
import { seal } from '../src/lib/server/security.ts';
import { logistics } from '../src/lib/server/logistics.ts';
import { logisticsApi } from '../src/lib/server/logistics-api.ts';
import { logisticsBundles } from '../src/lib/server/logistics-bundles.ts';
import { checkout } from '../src/lib/server/checkout.ts';
import { allocate, recipientKey } from '../src/lib/logistics/bundles.ts';
import { createBody, secretFromReply, verifyGoCabySignature } from '../src/lib/logistics/gocaby.ts';
import { parseBilling, parseProviderOrder } from '../src/lib/logistics/jamforte.ts';

const KEY = 'ab'.repeat(32);
async function flags<T>(on: Record<string, string | undefined>, fn: () => Promise<T>) {
  const old = Object.fromEntries(Object.keys(on).map(k => [k, process.env[k]]));
  for (const [k, x] of Object.entries(on)) if (x === undefined) delete process.env[k]; else process.env[k] = x;
  try { return await fn(); } finally { for (const [k, x] of Object.entries(old)) { if (x === undefined) delete process.env[k]; else process.env[k] = x; } }
}

test('pure rules: shares add up, one recipient only, GoCaby signatures, multi-stop body, JAM-Forte billing', () => {
  assert.deepEqual(allocate(1000001, 3), [333335, 333333, 333333]);
  assert.equal(allocate(7, 2).reduce((a, b) => a + b, 0), 7);
  assert.throws(() => allocate(-1, 2));
  const plan = { recipientName: 'Ada Obi', phone: '0801 234 5678', address: '5 Gana St, Maitama' };
  assert.equal(recipientKey('z1', plan), recipientKey('z1', { ...plan, recipientName: 'ada  obi', phone: '+2348012345678' }));
  assert.notEqual(recipientKey('z1', plan), recipientKey('z2', plan));
  assert.notEqual(recipientKey('z1', plan), recipientKey('z1', { ...plan, deliveryMode: 'surprise' }));
  assert.equal(recipientKey('z1', { address: 'x' }), null);

  // X-GoApp-Signature: v1=<hex HMAC-SHA256 of "<timestamp>.<raw body>">, five minutes either way.
  const secret = 'goapp-signing-secret-test', body = '{"trackingNumber":"GSX","status":"ASSIGNED"}', now = Date.parse('2026-12-23T19:00:00Z'), ts = String(now / 1000);
  const sig = (t: string, b = body, s = secret) => `v1=${createHmac('sha256', s).update(`${t}.${b}`).digest('hex')}`;
  assert.equal(verifyGoCabySignature(body, ts, sig(ts), secret, now), true);
  assert.equal(verifyGoCabySignature(body, String(now), sig(String(now)), secret, now), true); // milliseconds
  assert.equal(verifyGoCabySignature(body, '2026-12-23T18:58:00Z', sig('2026-12-23T18:58:00Z'), secret, now), true); // ISO
  assert.equal(verifyGoCabySignature(`${body} `, ts, sig(ts), secret, now), false); // body changed
  assert.equal(verifyGoCabySignature(body, ts, sig(ts, body, 'other'), secret, now), false);
  assert.equal(verifyGoCabySignature(body, ts, sig(ts), secret, now + 301000), false); // replay window
  assert.equal(verifyGoCabySignature(body, ts, sig(ts).slice(3), secret, now), false); // needs v1=
  assert.equal(verifyGoCabySignature(body, ts, sig(ts), undefined, now), false);
  assert.equal(secretFromReply({ data: { signingSecret: 'whsec_0123456789abcdef' } }), 'whsec_0123456789abcdef');
  assert.equal(secretFromReply({ ok: true }), null);

  const order = { recipientName: 'Ada', recipientPhone: '+2348012345678', pickupAddress: 'Shop 1', pickupCity: 'Abuja', pickupState: 'FCT', pickupLat: 9.15, pickupLng: 7.33, deliveryAddress: 'Gana St', deliveryCity: 'Abuja', deliveryState: 'FCT', deliveryLat: 9.08, deliveryLng: 7.49,
    pickupContactName: 'Kemi', pickupContactPhone: '+2348099999999', deliveryFeeKobo: 480000, itemName: 'x', quantity: 1, weightKg: 1, reference: 'FSH-0000AAAA',
    extraPickups: [{ name: 'Shop 2, Gwarinpa', lat: 9.1, lng: 7.4, note: 'Collect Fendora parcel FSH-0000BBBB from Tola.', tellNumber: '+2348077777777' }], extraReferences: ['FSH-0000BBBB'] };
  const b = createBody({ vendorId: '00000000-0000-4000-8000-00000000abcd', environment: 'sandbox' }, order) as ReturnType<typeof createBody> & { stops: { order: number; finalStop: boolean; tellNumber: string; location: { name: string } }[] };
  assert.equal(b.stops.length, 2);
  assert.deepEqual(b.stops.map(s => [s.order, s.finalStop, s.tellNumber]), [[1, false, '+2348077777777'], [2, true, '+2348012345678']]);
  assert.equal(b.items.length, 2);
  assert.ok(!JSON.stringify(b).toLowerCase().includes('surprise'));

  // GET /v1/partner/billing (sandbox shape, 23 Dec 2026): amounts in naira.
  const bill = parseBilling({ profile: { billingMode: 'POSTPAID', settlementCycle: 'WEEKLY', gracePeriodDays: 3, nextSettlementDate: '2026-12-26T10:42:57.446Z', dispatchSuspended: false }, unpaidPrepaidOrders: [],
    invoices: [{ id: 'inv1', invoiceNumber: 'INV-1', status: 'OPEN', periodStart: '2026-12-19T10:42:57Z', periodEnd: '2026-12-26T10:42:57Z', dueDate: '2026-12-26T10:42:57Z', totalAmount: 14823, paidAmount: 0, orderCount: 2 }, { id: '', invoiceNumber: 'bad' }] });
  assert.equal(bill.billingMode, 'POSTPAID'); assert.equal(bill.invoices.length, 1); assert.equal(bill.invoices[0].totalKobo, 1482300);
  assert.equal(parseProviderOrder({ id: 'o1', deliveryFee: '7728', settlementInvoiceId: 'inv1', status: 'CANCELLED' }).settlementInvoiceId, 'inv1');
});

async function setup() {
  const f = await fixture();
  const L = logistics(f.db, KEY), B = logisticsBundles(f.db, KEY), A = logisticsApi(f.db, KEY, () => null), pay = checkout(f.db);
  await f.db.query('UPDATE product_variants SET stock_quantity=10');
  await f.db.query("INSERT INTO packaging_options(id,name,price_kobo) VALUES('wrap','Gift wrap',50000)");
  await L.activateRateCard(f.admin.secret, (await f.db.query<{ id: string }>("SELECT id FROM logistics_rate_cards WHERE provider_id='jam-forte'")).rows[0].id);
  await L.setProviderActive(f.admin.secret, 'jam-forte', { active: true, version: 0, reason: 'Pilot start' });
  let zone: string | null = null;
  /** A vendor-confirmed order with the shared recipient (or another one). */
  async function reserved(recipient = 'Recipient') {
    let o = await f.api.create(f.customer.secret, f.input());
    o = await f.api.change(f.vendor.secret, o.id, { version: o.version }, 'reserve');
    await f.seedDelivery(o.id);
    zone ??= (await f.db.query<{ zone_id: string }>('SELECT zone_id FROM order_deliveries WHERE order_id=$1', [o.id])).rows[0].zone_id;
    await f.db.query('UPDATE order_deliveries SET zone_id=$2,private_details=$3 WHERE order_id=$1', [o.id, zone, seal({ recipientName: recipient, phone: '+2348012345678', address: 'Private address, Abuja' }, KEY)]);
    await f.db.query('UPDATE delivery_zones SET fee_kobo=500000 WHERE id=$1', [zone]);
    return o.id;
  }
  type AdminBundle = { leadShipmentId: string | null; shipments: { shipmentId: string | null; state: string }[] };
  const adminView = async (id: string) => (await B.detail(f.admin.secret, id, 'admin')) as unknown as AdminBundle;
  const version = async (id: string) => (await B.detail(f.admin.secret, id, 'admin')).version;
  const autoQuote = async (orderId: string) => pay.change(f.customer.secret, orderId, { version: (await pay.summary(f.customer.secret, orderId)).version, packagingId: 'wrap' }, 'auto-quote');
  return { f, L, A, B, pay, reserved, version, autoQuote, adminView };
}

test('bundles: switched off by default; one customer, one recipient, unpaid orders only', () => flags({ LOGISTICS_ENABLED: 'true', LOGISTICS_BUNDLES: undefined, APP_ORIGIN: 'http://localhost:3000' }, async () => {
  const { f, B, reserved } = await setup();
  try {
    const a = await reserved(), b = await reserved(), other = await reserved('Someone else');
    await assert.rejects(B.create(f.customer.secret, { orderIds: [a, b] }), { code: 'NOT_FOUND' });
    process.env.LOGISTICS_BUNDLES = 'true';
    await assert.rejects(B.create(f.customer.secret, { orderIds: [a] }), { code: 'INVALID_INPUT' });
    await assert.rejects(B.create(f.other.secret, { orderIds: [a, b] }), { code: 'NOT_FOUND' }); // not theirs
    await assert.rejects(B.create(f.customer.secret, { orderIds: [a, other] }), { code: 'DIFFERENT_RECIPIENTS' });
    const bundle = await B.create(f.customer.secret, { orderIds: [a, b] });
    assert.equal(bundle.state, 'awaiting_quote'); assert.match(bundle.reference, /^FDB-[0-9A-F]{8}$/);
    assert.ok(!('providerCostKobo' in bundle)); // customers never see the courier cost
    await assert.rejects(B.create(f.customer.secret, { orderIds: [a, other] }), { code: 'ALREADY_BUNDLED' });
    assert.ok((await f.db.query("SELECT id FROM notifications WHERE title='Combined delivery requested'")).rows.length > 0);
  } finally { await f.db.close(); }
}));

test('bundles: one confirmed courier price, split across orders, checked at payment; split falls back', () => flags({ LOGISTICS_ENABLED: 'true', LOGISTICS_BUNDLES: 'true', LOGISTICS_API_BOOKINGS: 'true', APP_ORIGIN: 'http://localhost:3000' }, async () => {
  const { f, A, B, pay, reserved, version, autoQuote, adminView } = await setup();
  try {
    const a = await reserved(), b = await reserved();
    const bundle = await B.create(f.customer.secret, { orderIds: [a, b] });
    // No price yet: checkout waits instead of charging the flat zone fee twice.
    await assert.rejects(autoQuote(a), { code: 'BUNDLE_QUOTE_PENDING' });
    // A price must come from the courier: estimate (no multi-stop API for JAM-Forte) or written confirmation.
    await assert.rejects(B.quote(f.admin.secret, bundle.id, { version: await version(bundle.id), providerId: 'jam-forte', mode: 'estimate' }), { code: 'MULTI_STOP_UNAVAILABLE' });
    await assert.rejects(B.quote(f.admin.secret, bundle.id, { version: await version(bundle.id), providerId: 'jam-forte', mode: 'confirmed', providerCostKobo: 600001 }), { code: 'INVALID_INPUT' }); // no reference
    await assert.rejects(B.quote(f.customer.secret, bundle.id, { version: 0, providerId: 'jam-forte', mode: 'confirmed', providerCostKobo: 600001, providerReference: 'WA 23/12 14:05' }), { code: 'FORBIDDEN' });
    const q = await B.quote(f.admin.secret, bundle.id, { version: await version(bundle.id), providerId: 'jam-forte', mode: 'confirmed', providerCostKobo: 600001, providerReference: 'JAM-Forte WhatsApp 23/12 14:05', validHours: 24 });
    assert.equal(q.state, 'quoted'); assert.equal(q.deliveryTotalKobo, 600001);
    assert.deepEqual(q.orders.map(o => o.deliveryShareKobo).sort(), [300000, 300001]);
    const qv = await adminView(bundle.id); assert.equal(qv.shipments.length, 2); assert.ok(qv.shipments.every(s => s.shipmentId && s.state === 'ready_for_payment'));
    // Each order's checkout uses its share, and says so.
    const qa = await autoQuote(a) as { quoteId: string; totalKobo: number };
    const details = (await f.db.query<{ details: { deliveryKobo: number; pricingSource: string; bundle: { reference: string } } }>('SELECT details FROM order_quotes WHERE id=$1', [qa.quoteId])).rows[0].details;
    assert.equal(details.pricingSource, 'bundle_quote'); assert.equal(details.bundle.reference, bundle.reference);
    assert.ok([300000, 300001].includes(details.deliveryKobo));
    // Accepting and paying works on the current price; a re-price makes the old total stale.
    const sa = await pay.summary(f.customer.secret, a) as { version: number };
    await pay.change(f.customer.secret, a, { version: sa.version, quoteId: qa.quoteId, totalKobo: qa.totalKobo }, 'accept-quote');
    await B.quote(f.admin.secret, bundle.id, { version: await version(bundle.id), providerId: 'jam-forte', mode: 'confirmed', providerCostKobo: 500000, providerReference: 'JAM-Forte WhatsApp 23/12 15:10' });
    const { assertPaymentGate } = await import('../src/lib/server/logistics-checkout.ts');
    const row = (await f.db.query<{ quote_id: string }>('SELECT quote_id FROM order_requests WHERE id=$1', [a])).rows[0];
    await assert.rejects(f.db.transaction(t => assertPaymentGate(t, a, row.quote_id, Date.now())), { code: 'BUNDLE_QUOTE_CHANGED' });
    // A gift in the trip cannot be booked on its own, and JAM-Forte's API cannot book several pickups.
    const lead = (await adminView(bundle.id)).leadShipmentId!;
    const other = (await adminView(bundle.id)).shipments.find(s => s.shipmentId !== lead)!.shipmentId!;
    await f.db.query("UPDATE logistics_provider_api SET bookings_paused=false WHERE provider_id='jam-forte'");
    await assert.rejects(A.book(f.admin.secret, other, { version: (await f.db.query<{ version: number }>('SELECT version FROM shipments WHERE id=$1', [other])).rows[0].version }), { code: 'BOOK_THE_BUNDLE' });
    await assert.rejects(A.book(f.admin.secret, lead, { version: (await f.db.query<{ version: number }>('SELECT version FROM shipments WHERE id=$1', [lead])).rows[0].version }), { code: 'BUNDLE_MANUAL_BOOKING' });
    // Changing a parcel's courier is refused while it travels in a combined delivery.
    const L2 = logistics(f.db, KEY);
    await assert.rejects(L2.reassignProvider(f.admin.secret, other, { version: (await f.db.query<{ version: number }>('SELECT version FROM shipments WHERE id=$1', [other])).rows[0].version, providerId: 'gocaby', reason: 'Testing a switch' }), { code: 'IN_BUNDLE' });
    // Fallback: split. Unpaid orders lose the share and go back to their own delivery price.
    await assert.rejects(B.split(f.admin.secret, bundle.id, { version: await version(bundle.id), reason: 'short' }), { code: 'INVALID_INPUT' });
    const split = await B.split(f.admin.secret, bundle.id, { version: await version(bundle.id), reason: 'Courier cannot do both pickups today' });
    assert.equal(split.state, 'split');
    const s = (await f.db.query<{ bundle_id: string | null; accepted_quote_id: string | null; state: string }>('SELECT bundle_id,accepted_quote_id,state FROM shipments WHERE id=$1', [other])).rows[0];
    assert.equal(s.bundle_id, null); assert.equal(s.accepted_quote_id, null); assert.equal(s.state, 'awaiting_logistics_quotation');
    const again = await autoQuote(b) as { quoteId: string };
    assert.equal((await f.db.query<{ details: { deliveryKobo: number } }>('SELECT details FROM order_quotes WHERE id=$1', [again.quoteId])).rows[0].details.deliveryKobo, 500000); // the zone fee again
    assert.ok((await f.db.query("SELECT id FROM notifications WHERE title='Your gifts will be delivered separately'")).rows.length > 0);
  } finally { await f.db.close(); }
}));

test('bundles: the customer can choose separate deliveries before paying', () => flags({ LOGISTICS_ENABLED: 'true', LOGISTICS_BUNDLES: 'true' }, async () => {
  const { f, B, reserved } = await setup();
  try {
    const a = await reserved(), b = await reserved();
    const bundle = await B.create(f.customer.secret, { orderIds: [a, b] });
    await assert.rejects(B.leave(f.other.secret, bundle.id), { code: 'NOT_FOUND' });
    const left = await B.leave(f.customer.secret, bundle.id);
    assert.equal(left.state, 'cancelled');
    assert.equal((await B.mine(f.customer.secret)).bundles[0].state, 'cancelled');
    // Free to bundle again.
    assert.equal((await B.create(f.customer.secret, { orderIds: [a, b] })).state, 'awaiting_quote');
  } finally { await f.db.close(); }
}));
