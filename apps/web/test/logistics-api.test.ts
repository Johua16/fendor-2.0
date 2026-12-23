// JAM-Forte adapter and provider-API booking. Every provider reply here is a MOCK built from the
// documentation samples (or a guess where the docs give no schema). Passing these tests does not
// show that the real JAM-Forte API behaves this way: see docs/handoffs/jamforte-integration.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { fixture } from './order-fixture.ts';
import { seal } from '../src/lib/server/security.ts';
import { logistics } from '../src/lib/server/logistics.ts';
import { logisticsApi, type ClientFactory } from '../src/lib/server/logistics-api.ts';
import { logisticsResponse } from '../src/lib/server/http-logistics.ts';
import { jamForteClient, jamForteConfigFromEnv, joinUrl, orderBody, parseProviderOrder, parseWebhook, redact, verifyJamForteSignature, type Fetcher, type JamForteConfig } from '../src/lib/logistics/jamforte.ts';
import { PROVIDER_ADAPTERS } from '../src/lib/logistics/providers.ts';

const KEY = 'ab'.repeat(32), HOOK_SECRET = 'whsec-test-only';
const CFG: JamForteConfig = { baseUrl: 'https://api.jamfortelogistics.com/v1', apiKey: 'jf_test_abc123', merchantId: 'clxpartner001', environment: 'sandbox', timeoutMs: 50 };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const PRICING = (mode = 'POSTPAID', suspended = false) => ({ merchant: { id: 'clxpartner001', name: 'Fendora', email: 'ops@example.com', hasApiKey: true }, hasCustomPricing: true, pricing: { source: 'partner_custom', currencyCode: 'NGN', baseFee: 1200 }, billingPlan: { billingMode: mode, settlementCycle: 'WEEKLY', gracePeriodDays: 3, dispatchSuspended: suspended } });

type Mock = { calls: { url: string; init: RequestInit }[]; routes: Record<string, (init: RequestInit) => Response | Promise<Response>> };
function mockFetch(routes: Mock['routes']): { fetcher: Fetcher; calls: Mock['calls'] } {
  const calls: Mock['calls'] = [];
  return { calls, fetcher: async (url, init) => { calls.push({ url, init }); const path = new URL(url).pathname; const r = routes[`${init.method} ${path}`]; if (!r) return json(404, { message: 'not mocked' }); return r(init); } };
}
const happy = (over: Partial<Mock['routes']> = {}): Mock['routes'] => ({
  'GET /v1/partner/pricing': () => json(200, PRICING()),
  'GET /v1/partner/settings/notifications': () => json(200, { sendEmailToReceiver: true, sendEmailToSender: true, sendSmsToReceiver: false }),
  'GET /v1/partner/billing': () => json(200, { invoices: [] }),
  'GET /v1/partner/wallet': () => json(200, { balance: 50000 }),
  'POST /v1/orders/delivery-fee/quote': () => json(201, { totalDeliveryFee: 1700, distanceKm: 12.1 }),
  'POST /v1/orders': () => json(201, { id: 'jf-order-1', trackingNumber: 'TRK-1718700000-XYZ9', paymentStatus: 'PAID', status: 'PENDING' }),
  'GET /v1/partner/orders/jf-order-1': () => json(200, { id: 'jf-order-1', trackingNumber: 'TRK-1718700000-XYZ9', status: 'IN_TRANSIT', paymentStatus: 'PAID', updatedAt: new Date().toISOString(), customerName: 'Ada', pickupPin: '1234', items: [{ productName: 'Fendora parcel FSH-00000000' }] }),
  'GET /v1/partner/webhook': () => json(200, { enabled: false, webhookUrl: null, hasSecret: false }),
  ...over,
});

// ---------- pure client ----------
test('URL joining never doubles /v1 and config picks the key for its environment', () => {
  for (const base of ['https://api.jamfortelogistics.com/v1', 'https://api.jamfortelogistics.com/v1/', 'https://api.jamfortelogistics.com', 'https://api.jamfortelogistics.com/'])
    assert.equal(joinUrl(base, '/v1/partner/pricing'), 'https://api.jamfortelogistics.com/v1/partner/pricing');
  assert.equal(joinUrl('https://api.jamfortelogistics.com/v1', 'orders'), 'https://api.jamfortelogistics.com/v1/orders');
  assert.equal(jamForteConfigFromEnv({ JAMFORTE_TEST_API_KEY: 'k', JAMFORTE_MERCHANT_ID: 'm' })?.environment, 'sandbox');
  assert.equal(jamForteConfigFromEnv({ JAMFORTE_ENVIRONMENT: 'live', JAMFORTE_TEST_API_KEY: 'k', JAMFORTE_MERCHANT_ID: 'm' }), null); // live never falls back to the test key
  assert.equal(jamForteConfigFromEnv({ JAMFORTE_ENVIRONMENT: 'live', JAMFORTE_API_KEY: 'jf_live_x', JAMFORTE_MERCHANT_ID: 'm' })?.apiKey, 'jf_live_x');
  assert.equal(PROVIDER_ADAPTERS.gig.apiBooking, false);
  assert.equal(PROVIDER_ADAPTERS.jamforte.idempotencyKeys, false);
});

test('order body follows the documented example, sends no recipient email, and logs are redacted', async () => {
  const body = orderBody(CFG, { recipientName: 'Ada', recipientPhone: '+2348000000000', pickupAddress: 'Shop 4, Kubwa', pickupCity: 'Abuja', pickupState: 'FCT', pickupLat: 9.15, pickupLng: 7.33, deliveryAddress: 'Wuse 2', deliveryCity: 'Abuja', deliveryState: 'FCT', deliveryLat: 9.08, deliveryLng: 7.47, pickupContactName: 'Kemi Gifts', pickupContactPhone: '+2348099999999', deliveryFeeKobo: 170000, itemName: 'Fendora parcel FSH-0000AAAA', quantity: 1, weightKg: 2 });
  assert.equal(body.deliveryFee, 1700); assert.equal(body.orderType, 'DELIVERY'); assert.equal('customerEmail' in body, false);
  assert.equal(body.paymentType, 'PREPAID'); assert.equal(body.merchantName, 'Kemi Gifts'); assert.equal(body.merchantPhone, '+2348099999999');
  const r = JSON.stringify(redact(body));
  assert.ok(!r.includes('jf_test_abc123') && !r.includes('+2348000000000') && !r.includes('Ada') && !r.includes('+2348099999999'));
  // The sandbox order reply carries pickup/delivery PINs and proof photos: never kept in logs.
  const reply = JSON.stringify(redact({ id: 'o1', pickupPin: '1234', deliveryPin: '5678', pickupImage: 'https://x/p.jpg', trackingNumber: 'TRK-1' }));
  assert.ok(!reply.includes('1234') && !reply.includes('5678') && !reply.includes('p.jpg') && reply.includes('TRK-1'));
  const { fetcher, calls } = mockFetch(happy());
  await jamForteClient(CFG, fetcher).pricing();
  assert.equal((calls[0].init.headers as Record<string, string>)['x-api-key'], 'jf_test_abc123');
  assert.equal(calls[0].url, 'https://api.jamfortelogistics.com/v1/partner/pricing');
});

test('provider errors map to codes; only write failures that may have reached the provider are uncertain', async () => {
  const c = (routes: Mock['routes']) => jamForteClient(CFG, mockFetch(routes).fetcher);
  await assert.rejects(c({ 'GET /v1/partner/pricing': () => json(401, { message: 'Invalid x-api-key' }) }).pricing(), { code: 'PROVIDER_AUTH_FAILED', uncertain: false });
  await assert.rejects(c({ 'POST /v1/orders': () => json(400, { message: 'Insufficient balance' }) }).createOrder({} as never), { code: 'PROVIDER_INSUFFICIENT_BALANCE', uncertain: false });
  await assert.rejects(c({ 'POST /v1/orders': () => json(403, { message: 'Dispatch suspended' }) }).createOrder({} as never), { code: 'PROVIDER_DISPATCH_SUSPENDED', uncertain: false });
  await assert.rejects(c({ 'POST /v1/orders': () => json(502, { message: 'bad gateway' }) }).createOrder({} as never), { code: 'PROVIDER_ERROR', uncertain: true });
  await assert.rejects(c({ 'GET /v1/partner/pricing': () => json(503, {}) }).pricing(), { code: 'PROVIDER_ERROR', uncertain: false });
  const slow: Fetcher = (_u, init) => new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
  await assert.rejects(jamForteClient(CFG, slow).createOrder({} as never), { code: 'PROVIDER_TIMEOUT', uncertain: true });
  const down: Fetcher = async () => { throw new TypeError('fetch failed'); };
  await assert.rejects(jamForteClient(CFG, down).quote({} as never), { code: 'PROVIDER_UNREACHABLE', uncertain: false });
});

const signHeader = (raw: string, secret = HOOK_SECRET, t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`;
test('webhook signatures: t=<seconds>,v1=<hex HMAC of "t.body">, constant-time, 5-minute replay window', () => {
  const raw = JSON.stringify({ id: 'evt_1', event: 'order.delivered', occurredAt: '2026-12-19T14:00:00.000Z', merchantId: 'clxpartner001', data: { orderId: 'jf-order-1', trackingNumber: 'TRK-1', status: 'DELIVERED', merchantStatus: 'DELIVERED', customerPhone: '+2348000000000' } });
  const now = Date.now(), t = Math.floor(now / 1000);
  assert.equal(verifyJamForteSignature(raw, signHeader(raw, HOOK_SECRET, t), HOOK_SECRET, now), true);
  assert.equal(verifyJamForteSignature(raw + ' ', signHeader(raw, HOOK_SECRET, t), HOOK_SECRET, now), false);
  assert.equal(verifyJamForteSignature(raw, signHeader(raw, HOOK_SECRET, t), 'other', now), false);
  assert.equal(verifyJamForteSignature(raw, signHeader(raw, HOOK_SECRET, t - 301), HOOK_SECRET, now), false); // replayed
  assert.equal(verifyJamForteSignature(raw, signHeader(raw, HOOK_SECRET, t + 301), HOOK_SECRET, now), false);
  assert.equal(verifyJamForteSignature(raw, createHmac('sha256', HOOK_SECRET).update(raw).digest('hex'), HOOK_SECRET, now), false); // bare body HMAC is not the format
  assert.equal(verifyJamForteSignature(raw, `t=${t + 1},${signHeader(raw, HOOK_SECRET, t).split(',')[1]}`, HOOK_SECRET, now), false); // timestamp is signed
  assert.equal(verifyJamForteSignature(raw, null, HOOK_SECRET, now), false);
  assert.equal(verifyJamForteSignature(raw, signHeader(raw, HOOK_SECRET, t), undefined, now), false);
  assert.deepEqual(parseWebhook(raw), { eventType: 'order.delivered', eventId: 'evt_1', providerOrderId: 'jf-order-1', trackingNumber: 'TRK-1', status: 'DELIVERED', paymentStatus: null, occurredAt: new Date('2026-12-19T14:00:00.000Z') });
  // Order lookups keep only status fields and our reference: no names, phones or PINs.
  const o = parseProviderOrder({ id: 'o1', trackingNumber: 'TRK-1', status: 'CONFIRMED', paymentStatus: 'PAID', deliveryFee: '7095', customerName: 'Ada', customerPhone: '+234', pickupPin: '1234', items: [{ productName: 'Fendora parcel FSH-0000ABCD' }] });
  assert.equal(o.reference, 'FSH-0000ABCD'); assert.equal(o.feeKobo, 709500); assert.ok(!JSON.stringify(o).includes('Ada') && !JSON.stringify(o).includes('1234'));
});

// ---------- service with a database ----------
async function setup(routes: Mock['routes'] = happy()) {
  const f = await fixture();
  const L = logistics(f.db, KEY);
  const mock = mockFetch(routes);
  const factory: ClientFactory = (adapter, env) => adapter === 'jamforte' && env === 'sandbox' ? jamForteClient(CFG, mock.fetcher) : null;
  const A = logisticsApi(f.db, KEY, factory);
  await f.db.query('UPDATE product_variants SET stock_quantity=10');
  await L.activateRateCard(f.admin.secret, (await f.db.query<{ id: string }>("SELECT id FROM logistics_rate_cards WHERE provider_id='jam-forte'")).rows[0].id);
  await L.setProviderActive(f.admin.secret, 'jam-forte', { active: true, version: 0, reason: 'Pilot start' });
  const v = async (id: string) => (await L.detail(f.admin.secret, id)).shipment.version;
  const photo = async () => { const id = randomUUID(); await f.db.query("INSERT INTO uploads(id,owner_id,purpose,payload,bytes,status) VALUES($1,$2,'parcel',$3,1,'approved')", [id, f.vendor.id, seal('photo', KEY)]); return id; };
  /** A paid shipment, vendor checklist done, provider-accepted quote, ready for pickup. */
  async function ready(plan?: Record<string, unknown>) {
    let o = await f.api.create(f.customer.secret, f.input());
    o = await f.api.change(f.vendor.secret, o.id, { version: o.version }, 'reserve');
    await f.seedDelivery(o.id);
    if (plan) await f.db.query('UPDATE order_deliveries SET private_details=$2 WHERE order_id=$1', [o.id, seal({ recipientName: 'Recipient', phone: '+2348012345678', address: 'Private address, Abuja', ...plan }, KEY)]);
    await f.db.query("UPDATE order_requests SET total_kobo=10000,accepted_total_kobo=10000,payment_verified=true,state='confirmed',stock_held=false,reservation_expires_at=NULL WHERE id=$1", [o.id]);
    const s = await L.openShipment(f.admin.secret, o.id, { providerId: 'jam-forte' });
    if (plan?.deliveryMode) await f.db.query('UPDATE shipments SET delivery_mode=$2 WHERE id=$1', [s.id, plan.deliveryMode]);
    await L.transition(f.vendor.secret, s.id, { version: await v(s.id), to: 'preparing_parcel' }, 'vendor');
    await L.updateParcel(f.admin.secret, s.id, { version: await v(s.id), declaredValueKobo: 30_000_00, originArea: 'Kubwa' });
    const reference = (await L.detail(f.admin.secret, s.id)).shipment.reference;
    for (const step of [{ task: 'product_inspection', note: 'Checked colour and seal' }, { task: 'product_photos', uploadIds: [await photo()] }, { task: 'serial_numbers', notApplicable: true, reason: 'Not serialised' }, { task: 'packaging_condition', note: 'New box, no dents', uploadIds: [await photo()] }, { task: 'sealed_parcel_photo', uploadIds: [await photo()] }, { task: 'weight_dimensions', weightGrams: 2000, dimensionsMm: [300, 300, 200] }, { task: 'shipment_reference', reference }, { task: 'readiness_confirmation', confirmed: true }])
      await L.recordPreparation(f.vendor.secret, s.id, { version: await v(s.id), ...step }, 'vendor');
    await L.transition(f.vendor.secret, s.id, { version: await v(s.id), to: 'ready_for_pickup' }, 'vendor');
    await L.verifyRoute(f.admin.secret, s.id, { version: await v(s.id), originChecked: true, destinationChecked: true });
    const q = await L.issueQuote(f.admin.secret, s.id, { version: await v(s.id), zoneCode: '1A' });
    await L.recordProviderAcceptance(f.admin.secret, s.id, { version: q.version, quoteId: q.quote.id, providerReference: 'JAM-WA-1', declaredValueAccepted: true, windowStart: new Date().toISOString(), windowEnd: new Date(Date.now() + 3600000).toISOString(), termsOverrideReason: 'Contract signed 16 Dec' });
    await A.setPoints(f.admin.secret, s.id, { version: await v(s.id), pickup: { lat: 9.1555, lng: 7.3311, address: 'Shop 4, Kubwa market', contactName: 'Kemi Gifts', contactPhone: '+234 809 999 9999' }, delivery: { lat: 9.0765, lng: 7.4983 } });
    return { orderId: o.id, id: s.id, reference };
  }
  const unpause = async () => { const row = (await f.db.query<{ version: number }>("SELECT version FROM logistics_provider_api WHERE provider_id='jam-forte'")).rows[0]; return A.setPaused(f.admin.secret, 'jam-forte', { paused: false, version: row.version, environment: 'sandbox' }); };
  return { f, L, A, v, ready, unpause, mock };
}
async function flags<T>(on: Record<string, string | undefined>, fn: () => Promise<T>) {
  const old = Object.fromEntries(Object.keys(on).map(k => [k, process.env[k]]));
  Object.assign(process.env, on); for (const [k, x] of Object.entries(on)) if (x === undefined) delete process.env[k];
  try { return await fn(); } finally { for (const [k, x] of Object.entries(old)) { if (x === undefined) delete process.env[k]; else process.env[k] = x; } }
}

test('sandbox booking: flags, kill switch, gating, one booking only, audit and vendor view', () => flags({ LOGISTICS_ENABLED: 'true', LOGISTICS_API_BOOKINGS: undefined }, async () => {
  const { f, L, A, v, ready, unpause, mock } = await setup();
  try {
    const s = await ready();
    await assert.rejects(A.book(f.admin.secret, s.id, { version: await v(s.id) }), { code: 'API_BOOKINGS_DISABLED' });
    process.env.LOGISTICS_API_BOOKINGS = 'true';
    await assert.rejects(A.book(f.admin.secret, s.id, { version: await v(s.id) }), { code: 'PROVIDER_BOOKINGS_PAUSED' }); // seeded paused
    await assert.rejects(A.setPaused(f.admin.secret, 'jam-forte', { paused: false, version: 0, environment: 'live' }), { code: 'ENVIRONMENT_CONFIRMATION' });
    await unpause();
    await assert.rejects(A.book(f.vendor.secret, s.id, { version: await v(s.id) }), { code: 'FORBIDDEN' });
    await assert.rejects(A.book(f.admin.secret, s.id, { version: 0 }), { code: 'STALE_VERSION' });
    const r = await A.book(f.admin.secret, s.id, { version: await v(s.id) });
    assert.deepEqual(r, { bookingId: r.bookingId, status: 'confirmed', providerOrderId: 'jf-order-1', trackingNumber: 'TRK-1718700000-XYZ9', paymentStatus: 'PAID' });
    const sent = JSON.parse(String(mock.calls.find(c => c.init.method === 'POST' && c.url.endsWith('/v1/orders'))!.init.body));
    assert.equal(sent.items[0].productName, `Fendora parcel ${s.reference}`); assert.equal(sent.paymentType, 'PREPAID'); assert.equal(sent.merchantPhone, '+2348099999999'); assert.equal(sent.deliveryFee, 1700); assert.equal(sent.customerEmail, undefined);
    // Second attempt refused; the order is created once.
    await assert.rejects(A.book(f.admin.secret, s.id, { version: await v(s.id) }), { code: 'ALREADY_BOOKED' });
    assert.equal(mock.calls.filter(c => c.init.method === 'POST' && c.url.endsWith('/v1/orders')).length, 1);
    const detail = await L.detail(f.admin.secret, s.id);
    assert.equal(detail.shipment.bookingReference, 'jf-order-1'); assert.equal(detail.shipment.state, 'ready_for_pickup'); // custody still needs the rider + evidence
    assert.ok(detail.events.some(e => e.type === 'api_booking_confirmed'));
    assert.equal((await L.vendorView(f.vendor.secret, s.orderId)).bookingReference, 'jf-order-1');
    // Stored excerpts never hold the API key.
    const stored = JSON.stringify((await f.db.query('SELECT * FROM shipment_api_bookings')).rows) + JSON.stringify((await f.db.query('SELECT account_snapshot FROM logistics_provider_api')).rows);
    assert.ok(!stored.includes('jf_test_abc123'));
    // Kill switch stops new bookings only.
    await A.setPaused(f.admin.secret, 'jam-forte', { paused: true, version: (await A.status(f.admin.secret, 'jam-forte')).version, reason: 'Courier holiday' });
    const other = await ready();
    await assert.rejects(A.book(f.admin.secret, other.id, { version: await v(other.id) }), { code: 'PROVIDER_BOOKINGS_PAUSED' });
    const status = await A.status(f.admin.secret, 'jam-forte');
    assert.equal(status.credentialsConfigured, true); assert.equal(status.lastCheck?.billingMode, 'POSTPAID'); assert.equal(JSON.stringify(status).includes('jf_test_abc123'), false);
  } finally { await f.db.close(); }
}));

test('booking timeouts are uncertain: no retry, no second booking until an admin resolves it', () => flags({ LOGISTICS_ENABLED: 'true', LOGISTICS_API_BOOKINGS: 'true' }, async () => {
  let creates = 0;
  const { f, A, v, ready, unpause } = await setup(happy({ 'POST /v1/orders': init => { creates++; return new Promise<Response>((_, reject) => init.signal!.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))); } }));
  try {
    await unpause();
    const s = await ready();
    const r = await A.book(f.admin.secret, s.id, { version: await v(s.id) });
    assert.equal(r.status, 'uncertain'); assert.equal(creates, 1);
    await assert.rejects(A.book(f.admin.secret, s.id, { version: await v(s.id) }), { code: 'BOOKING_UNRESOLVED' });
    assert.equal(creates, 1);
    const q = await A.exceptions(f.admin.secret);
    assert.equal(q.bookings.length, 1);
    await assert.rejects(A.resolveBooking(f.admin.secret, r.bookingId, { outcome: 'confirmed', note: 'Checked dashboard' }), { code: 'INVALID_INPUT' });
    await A.resolveBooking(f.admin.secret, r.bookingId, { outcome: 'not_created', note: 'Not in JAM-Forte dashboard at 14:05' });
    await assert.rejects(A.resolveBooking(f.admin.secret, r.bookingId, { outcome: 'not_created', note: 'again please' }), { code: 'ALREADY_RESOLVED' });
    // Now a new attempt is allowed (and times out again here).
    assert.equal((await A.book(f.admin.secret, s.id, { version: await v(s.id) })).status, 'uncertain'); assert.equal(creates, 2);
    const open = (await f.db.query<{ id: string }>("SELECT id FROM shipment_api_bookings WHERE status='uncertain'")).rows[0].id;
    await A.resolveBooking(f.admin.secret, open, { outcome: 'confirmed', providerOrderId: 'jf-late-9', note: 'Found it in dashboard' });
    assert.equal((await f.db.query<{ provider_order_id: string }>('SELECT provider_order_id FROM shipments WHERE id=$1', [s.id])).rows[0].provider_order_id, 'jf-late-9');
  } finally { await f.db.close(); }
}));

test('billing readiness: suspended dispatch, low prepaid wallet, changed fee, bad key and unreadable replies', () => flags({ LOGISTICS_ENABLED: 'true', LOGISTICS_API_BOOKINGS: 'true' }, async () => {
  const cases: [Partial<Mock['routes']>, string][] = [
    [{ 'GET /v1/partner/pricing': () => json(200, PRICING('POSTPAID', true)) }, 'PROVIDER_DISPATCH_SUSPENDED'],
    [{ 'GET /v1/partner/pricing': () => json(200, PRICING('PREPAID')), 'GET /v1/partner/wallet': () => json(200, { balance: 500 }) }, 'PROVIDER_INSUFFICIENT_BALANCE'],
    [{ 'POST /v1/orders/delivery-fee/quote': () => json(201, { totalDeliveryFee: 2500 }) }, 'QUOTE_CHANGED'],
    [{ 'GET /v1/partner/pricing': () => json(401, { message: 'Invalid x-api-key' }) }, 'BILLING_UNVERIFIED'],
    [{ 'POST /v1/orders/delivery-fee/quote': () => json(200, { price: 1700 }) }, 'PROVIDER_RESPONSE_UNRECOGNISED'],
    [{ 'POST /v1/orders/delivery-fee/quote': () => json(503, {}) }, 'PROVIDER_ERROR'],
  ];
  for (const [over, code] of cases) {
    let creates = 0;
    const { f, A, v, ready, unpause } = await setup(happy({ ...over, 'POST /v1/orders': () => { creates++; return json(201, { id: 'x' }); } }));
    try {
      await unpause();
      const s = await ready();
      await assert.rejects(A.book(f.admin.secret, s.id, { version: await v(s.id) }), { code }, code);
      assert.equal(creates, 0, code);
      assert.equal((await f.db.query<{ status: string }>('SELECT status FROM shipment_api_bookings')).rows[0].status, 'failed', code);
    } finally { await f.db.close(); }
  }
  // Provider rejects the order: failed (definitely not created), so a later attempt is allowed.
  const { f, A, v, ready, unpause } = await setup(happy({ 'POST /v1/orders': () => json(400, { message: 'deliveryLat is required' }) }));
  try {
    await unpause(); const s = await ready();
    await assert.rejects(A.book(f.admin.secret, s.id, { version: await v(s.id) }), { code: 'PROVIDER_REJECTED' });
    await assert.rejects(A.book(f.admin.secret, s.id, { version: await v(s.id) }), { code: 'PROVIDER_REJECTED' });
  } finally { await f.db.close(); }
  // Reply without a recognised order id or tracking number: uncertain, not confirmed.
  const u = await setup(happy({ 'POST /v1/orders': () => json(201, { ok: true }) }));
  try {
    await u.unpause(); const s = await u.ready();
    assert.equal((await u.A.book(u.f.admin.secret, s.id, { version: await u.v(s.id) })).status, 'uncertain');
    await assert.rejects(u.A.book(u.f.admin.secret, s.id, { version: await u.v(s.id) }), { code: 'BOOKING_UNRESOLVED' });
  } finally { await u.f.db.close(); }
}));

test('surprise deliveries: receiver notifications must be off; the rider calls the sender', () => flags({ LOGISTICS_ENABLED: 'true', LOGISTICS_API_BOOKINGS: 'true' }, async () => {
  const { f, A, v, ready, unpause, mock } = await setup(happy({ 'GET /v1/partner/settings/notifications': () => json(200, { sendEmailToReceiver: true, sendSmsToReceiver: true }) }));
  try {
    await unpause();
    const s = await ready({ deliveryMode: 'surprise', contactBeforeArrival: 'sender', senderPhone: '+447700900123' });
    await assert.rejects(A.book(f.admin.secret, s.id, { version: await v(s.id) }), { code: 'RECEIVER_NOTIFICATIONS_ON' });
    mock.calls.length = 0;
    // Settings changed at JAM-Forte: SMS off.
    const { f: f2, A: A2, v: v2, ready: ready2, unpause: unpause2, mock: mock2 } = await setup();
    try {
      await unpause2();
      const s2 = await ready2({ deliveryMode: 'surprise', contactBeforeArrival: 'sender', senderPhone: '+447700900123' });
      assert.equal((await A2.book(f2.admin.secret, s2.id, { version: await v2(s2.id) })).status, 'confirmed');
      const sent = JSON.parse(String(mock2.calls.find(c => c.url.endsWith('/v1/orders'))!.init.body));
      assert.equal(sent.customerPhone, '+447700900123'); assert.equal(sent.customerEmail, undefined);
    } finally { await f2.db.close(); }
  } finally { await f.db.close(); }
}));

test('webhooks: signature, dedupe, stale and out-of-order events, delivered never reverses, billing suspension', () => flags({ LOGISTICS_ENABLED: 'true', LOGISTICS_API_BOOKINGS: 'true', JAMFORTE_WEBHOOK_SECRET: HOOK_SECRET }, async () => {
  const { f, A, v, ready, unpause } = await setup();
  const sign = (raw: string) => new Headers({ 'x-jamforte-signature': signHeader(raw) });
  let n = 0;
  const hook = (event: string, data: Record<string, unknown>, occurredAt?: string) => ({ id: `evt_${++n}`, event, occurredAt, merchantId: 'clxpartner001', data });
  const send = async (body: unknown) => { const raw = JSON.stringify(body); const id = await A.acceptWebhook('jam-forte', raw, sign(raw)); return id ? A.processWebhook(id) : { outcome: 'duplicate' }; };
  const ps = async (id: string) => (await f.db.query<{ provider_status: string; provider_payment_status: string | null; provider_delivered_at: Date | null }>('SELECT provider_status,provider_payment_status,provider_delivered_at FROM shipments WHERE id=$1', [id])).rows[0];
  try {
    await unpause(); const s = await ready();
    await A.book(f.admin.secret, s.id, { version: await v(s.id) });
    const raw = JSON.stringify(hook('order.status_changed', { orderId: 'jf-order-1', status: 'IN_FULFILLMENT', merchantStatus: 'PICKED_UP', customerPhone: '+2348000000000' }, '2026-12-18T10:00:00Z'));
    await assert.rejects(A.acceptWebhook('jam-forte', raw, new Headers({ 'x-jamforte-signature': 'bad' })), { code: 'INVALID_SIGNATURE' });
    assert.equal((await send(JSON.parse(raw))).outcome, 'applied');
    assert.equal((await send(JSON.parse(raw))).outcome, 'duplicate'); // same event id
    assert.equal((await ps(s.id)).provider_status, 'IN_FULFILLMENT');
    assert.equal((await send(hook('order.rider_accepted', { orderId: 'jf-order-1', status: 'ASSIGNED' }, '2026-12-18T09:00:00Z'))).outcome, 'ignored_stale');
    assert.equal((await send(hook('order.payment_required', { orderId: 'jf-order-1', status: 'IN_FULFILLMENT' }, '2026-12-18T10:05:00Z'))).outcome, 'applied');
    assert.equal((await ps(s.id)).provider_payment_status, 'AWAITING_PAYMENT');
    assert.equal((await send(hook('order.delivery_pin_verified', { orderId: 'jf-order-1', status: 'DELIVERED' }, '2026-12-18T11:00:00Z'))).outcome, 'applied');
    assert.equal((await send(hook('order.delivered', { orderId: 'jf-order-1', status: 'DELIVERED' }, '2026-12-18T11:00:01Z'))).outcome, 'ignored_duplicate_state');
    // A late "in transit" never reverses a delivery; the shipment's custody state is untouched.
    assert.equal((await send(hook('order.status_changed', { orderId: 'jf-order-1', status: 'IN_TRANSIT' }, '2026-12-18T12:00:00Z'))).outcome, 'ignored_stale');
    const after = await ps(s.id);
    assert.equal(after.provider_status, 'DELIVERED'); assert.ok(after.provider_delivered_at);
    assert.equal((await f.db.query<{ state: string }>('SELECT state FROM shipments WHERE id=$1', [s.id])).rows[0].state, 'ready_for_pickup');
    // Unknown order mentioning an uncertain shipment's reference is flagged, not applied.
    assert.equal((await send(hook('order.created', { orderId: 'jf-unknown', items: [{ productName: 'Fendora parcel FSH-00000000' }] }))).outcome, 'unmatched');
    // Billing: overdue invoice marks dispatch suspended for the provider.
    assert.equal((await send(hook('billing.invoice_overdue', { invoiceId: 'inv-1' }))).outcome, 'billing_recorded');
    assert.equal((await A.status(f.admin.secret, 'jam-forte')).lastCheck?.dispatchSuspended, true);
    // Stored bodies are sealed.
    const bodies = (await f.db.query<{ sealed_body: string }>('SELECT sealed_body FROM logistics_webhook_events')).rows;
    assert.ok(bodies.every(b => !b.sealed_body.includes('jf-order-1') && !b.sealed_body.includes('+2348000000000')));
    assert.ok((await A.shipmentApi(f.admin.secret, s.id)).webhooks.length >= 4);
  } finally { await f.db.close(); }
}));

test('webhook registration, status check without webhooks, and finding an uncertain booking', () => flags({ LOGISTICS_ENABLED: 'true', LOGISTICS_API_BOOKINGS: 'true', JAMFORTE_WEBHOOK_SECRET: undefined }, async () => {
  let registered: { webhookUrl: string; webhookSecret: string } | null = null;
  const { f, A, v, ready, unpause, mock } = await setup(happy({
    'PUT /v1/partner/webhook': init => { registered = JSON.parse(String(init.body)); return json(200, { enabled: true, webhookUrl: registered!.webhookUrl, hasSecret: true }); },
    'GET /v1/partner/orders': () => json(200, { data: [{ id: 'jf-found', trackingNumber: 'TRK-F', status: 'CONFIRMED', createdAt: '2026-12-19T10:00:00Z', customerName: 'Ada', items: [{ productName: 'Fendora parcel FSH-REPLACE1' }] }], metadata: { totalPage: 1 } }),
  }));
  try {
    await assert.rejects(A.registerWebhook(f.vendor.secret, 'jam-forte', { url: 'https://fendoraworld.com/api/logistics/webhooks/jamforte' }), { code: 'FORBIDDEN' });
    await assert.rejects(A.registerWebhook(f.admin.secret, 'jam-forte', { url: 'http://localhost/api/logistics/webhooks/jamforte' }), { code: 'INVALID_INPUT' });
    const r = await A.registerWebhook(f.admin.secret, 'jam-forte', { url: 'https://fendoraworld.com/api/logistics/webhooks/jamforte' });
    assert.equal(r.url, 'https://fendoraworld.com/api/logistics/webhooks/jamforte'); assert.equal(JSON.stringify(r).includes('whsec_'), false);
    const secret = registered!.webhookSecret; assert.match(secret, /^whsec_[0-9a-f]{48}$/);
    const stored = (await f.db.query<{ webhook_secret_sealed: string }>("SELECT webhook_secret_sealed FROM logistics_provider_api WHERE provider_id='jam-forte'")).rows[0].webhook_secret_sealed;
    assert.ok(stored && !stored.includes(secret));
    const st = await A.status(f.admin.secret, 'jam-forte'); assert.equal(st.webhook.secret, 'stored'); assert.equal(JSON.stringify(st).includes(secret), false);
    // The stored secret verifies JAM-Forte's signatures; a different one does not.
    await unpause(); const s = await ready();
    await A.book(f.admin.secret, s.id, { version: await v(s.id) });
    const raw = JSON.stringify({ id: 'evt_reg', event: 'order.rider_accepted', occurredAt: new Date().toISOString(), data: { orderId: 'jf-order-1', status: 'ASSIGNED' } });
    await assert.rejects(A.acceptWebhook('jam-forte', raw, new Headers({ 'x-jamforte-signature': signHeader(raw, 'whsec_wrong_secret_value') })), { code: 'INVALID_SIGNATURE' });
    assert.ok(await A.acceptWebhook('jam-forte', raw, new Headers({ 'x-jamforte-signature': signHeader(raw, secret) })));
    // Status check reads the provider order and records it (no custody move).
    const chk = await A.refreshShipment(f.admin.secret, s.id);
    assert.equal(chk.status, 'IN_TRANSIT'); assert.equal(chk.outcome, 'applied'); assert.equal(JSON.stringify(chk).includes('1234'), false);
    assert.ok(mock.calls.some(c => c.url.endsWith('/v1/partner/orders/jf-order-1')));
    // Uncertain attempt: search provider orders by our reference.
    const s2 = await ready();
    await f.db.query('UPDATE shipments SET reference=$2 WHERE id=$1', [s2.id, 'FSH-REPLACE1']);
    const b = randomUUID();
    await f.db.query("INSERT INTO shipment_api_bookings(id,shipment_id,provider_id,environment,status,request_digest) VALUES($1,$2,'jam-forte','sandbox','uncertain','')", [b, s2.id]);
    const found = await A.findProviderOrders(f.admin.secret, b);
    assert.deepEqual(found.matches.map(m => m.providerOrderId), ['jf-found']); assert.equal(JSON.stringify(found).includes('Ada'), false);
    // A Worker secret, when set, wins and blocks re-registration from admin.
    process.env.JAMFORTE_WEBHOOK_SECRET = HOOK_SECRET;
    await assert.rejects(A.registerWebhook(f.admin.secret, 'jam-forte', { url: 'https://fendoraworld.com/api/logistics/webhooks/jamforte' }), { code: 'WEBHOOK_SECRET_PINNED' });
  } finally { delete process.env.JAMFORTE_WEBHOOK_SECRET; await f.db.close(); }
}));

test('an order.created webhook that beats the booking reply is matched once the booking is saved', () => flags({ LOGISTICS_ENABLED: 'true', LOGISTICS_API_BOOKINGS: 'true', JAMFORTE_WEBHOOK_SECRET: HOOK_SECRET }, async () => {
  const { f, A, v, ready, unpause } = await setup();
  try {
    await unpause(); const s = await ready();
    const raw = JSON.stringify({ id: 'evt_early', event: 'order.created', occurredAt: new Date().toISOString(), data: { orderId: 'jf-order-1', trackingNumber: 'TRK-1718700000-XYZ9', status: 'CONFIRMED' } });
    const id = await A.acceptWebhook('jam-forte', raw, new Headers({ 'x-jamforte-signature': signHeader(raw) }));
    assert.equal((await A.processWebhook(id!)).outcome, 'unmatched');
    await A.book(f.admin.secret, s.id, { version: await v(s.id) });
    const ev = (await f.db.query<{ outcome: string; shipment_id: string | null }>('SELECT outcome,shipment_id FROM logistics_webhook_events WHERE id=$1', [id])).rows[0];
    assert.equal(ev.outcome, 'applied'); assert.equal(ev.shipment_id, s.id);
    assert.equal((await f.db.query<{ provider_status: string }>('SELECT provider_status FROM shipments WHERE id=$1', [s.id])).rows[0].provider_status, 'CONFIRMED');
  } finally { await f.db.close(); }
}));

test('API routes are admin-only and hidden while logistics is off', () => flags({ LOGISTICS_ENABLED: undefined }, async () => {
  const { f } = await setup();
  try {
    const req = (path: string, secret?: string) => logisticsResponse(new Request(`https://x/api/${path}`, { headers: secret ? { cookie: `fendor_session=${secret}` } : {} }), path.split('/'), f.db, secret, new Headers(), { outboxKey: KEY });
    await assert.rejects(req('admin/logistics/providers/jam-forte/api', f.admin.secret), { code: 'NOT_FOUND' });
    process.env.LOGISTICS_ENABLED = 'true';
    await assert.rejects(req('admin/logistics/providers/jam-forte/api', f.vendor.secret), { code: 'FORBIDDEN' });
    await assert.rejects(req('admin/logistics/api-exceptions', f.customer.secret), { code: 'FORBIDDEN' });
    const ok = await req('admin/logistics/providers/jam-forte/api', f.admin.secret);
    const body = await ok!.json() as { bookingsPaused: boolean; environment: string };
    assert.equal(body.bookingsPaused, true); assert.equal(body.environment, 'sandbox');
  } finally { await f.db.close(); }
}));

test('JAM-Forte cancel: only in cancellable states, verified, booking freed; never trusts a missing reply', () => flags({ LOGISTICS_ENABLED: 'true', LOGISTICS_API_BOOKINGS: 'true' }, async () => {
  let status = 'CREATED', cancelReply: 'ok' | 'timeout' | 'stale' = 'ok';
  const order = () => json(200, { id: 'jf-order-1', trackingNumber: 'TRK-1718700000-XYZ9', status, paymentStatus: 'PAID', deliveryFee: 1700, updatedAt: new Date().toISOString() });
  const { f, L, A, v, ready, unpause, mock } = await setup(happy({
    'GET /v1/partner/orders/jf-order-1': order,
    'POST /v1/partner/orders/jf-order-1/cancel': init => {
      if (cancelReply === 'timeout') return new Promise<Response>((_, reject) => init.signal!.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
      if (cancelReply === 'ok') status = 'CANCELLED';
      return order();
    },
  }));
  try {
    const s = await ready(); await unpause();
    const r = await A.book(f.admin.secret, s.id, { version: await v(s.id) });
    await assert.rejects(A.cancelBooking(f.admin.secret, r.bookingId, { note: 'short' }), { code: 'INVALID_INPUT' });
    await assert.rejects(A.cancelBooking(f.vendor.secret, r.bookingId, { note: 'Vendor asked for a later pickup' }), { code: 'FORBIDDEN' });
    // A rider already on it: JAM-Forte's API cannot cancel, and nothing is sent.
    status = 'PICKED_UP';
    await assert.rejects(A.cancelBooking(f.admin.secret, r.bookingId, { note: 'Vendor asked for a later pickup' }), { code: 'RIDER_ALREADY_ASSIGNED' });
    assert.equal(mock.calls.filter(c => c.url.endsWith('/cancel')).length, 0);
    // No answer and still CREATED on read-back: the booking stands.
    status = 'CREATED'; cancelReply = 'timeout';
    assert.equal((await A.cancelBooking(f.admin.secret, r.bookingId, { note: 'Vendor asked for a later pickup' })).status, 'unconfirmed');
    assert.equal((await L.detail(f.admin.secret, s.id)).shipment.bookingReference, 'jf-order-1');
    cancelReply = 'stale';
    assert.equal((await A.cancelBooking(f.admin.secret, r.bookingId, { note: 'Vendor asked for a later pickup' })).status, 'unconfirmed');
    cancelReply = 'ok';
    assert.equal((await A.cancelBooking(f.admin.secret, r.bookingId, { note: 'Vendor asked for a later pickup' })).status, 'cancelled');
    const d = await L.detail(f.admin.secret, s.id);
    assert.equal(d.shipment.bookingReference, null); assert.ok(d.events.some(e => e.type === 'api_booking_cancelled'));
    assert.equal((await f.db.query<{ status: string }>('SELECT status FROM shipment_api_bookings WHERE id=$1', [r.bookingId])).rows[0].status, 'cancelled');
    await assert.rejects(A.cancelBooking(f.admin.secret, r.bookingId, { note: 'Vendor asked for a later pickup' }), { code: 'NOT_BOOKED' });
  } finally { await f.db.close(); }
}));

test('JAM-Forte invoices: compared with Fendora bookings, closed cycles imported once, open ones never, nothing paid', () => flags({ LOGISTICS_ENABLED: 'true', LOGISTICS_API_BOOKINGS: 'true' }, async () => {
  const inv = (id: string, status: string, total: number, count: number) => ({ id, invoiceNumber: `INV-${id}`, status, periodStart: '2026-12-14T00:00:00Z', periodEnd: '2026-12-21T00:00:00Z', dueDate: '2026-12-24T00:00:00Z', totalAmount: total, paidAmount: 0, orderCount: count });
  const { f, A, v, ready, unpause, mock } = await setup(happy({
    'GET /v1/partner/billing': () => json(200, { profile: { billingMode: 'POSTPAID', settlementCycle: 'WEEKLY', gracePeriodDays: 3, dispatchSuspended: false }, invoices: [inv('closed', 'DUE', 3400, 2), inv('open', 'OPEN', 900, 1), inv('late', 'OVERDUE', 1000, 1)] }),
    'GET /v1/partner/orders': () => json(200, { data: [
      { id: 'jf-order-1', trackingNumber: 'TRK-1718700000-XYZ9', status: 'DELIVERED', deliveryFee: 2000, settlementInvoiceId: 'closed', items: [{ productName: 'Fendora parcel' }] },
      { id: 'jf-manual', trackingNumber: 'TRK-MANUAL', status: 'DELIVERED', deliveryFee: 1400, settlementInvoiceId: 'closed', items: [{ productName: 'Box' }] },
      { id: 'jf-open', trackingNumber: 'TRK-OPEN', status: 'CREATED', deliveryFee: 900, settlementInvoiceId: 'open' },
      { id: 'jf-late', trackingNumber: 'TRK-LATE', status: 'CANCELLED', deliveryFee: 1000, settlementInvoiceId: 'late' },
    ], metadata: { currentPage: 1, totalPage: 1, limit: 50, total: 4 } }),
  }));
  try {
    const s = await ready(); await unpause();
    await A.book(f.admin.secret, s.id, { version: await v(s.id) });
    await assert.rejects(A.reconcileInvoices(f.vendor.secret, 'jam-forte'), { code: 'FORBIDDEN' });
    const check = await A.reconcileInvoices(f.admin.secret, 'jam-forte');
    assert.equal(check.complete, true); assert.deepEqual(check.imported, []);
    const closed = check.invoices.find(i => i.id === 'closed')!;
    assert.equal(closed.orders.length, 2); assert.equal(closed.orders[0].reference, s.reference);
    assert.ok(closed.issues.some(i => i.includes('TRK-MANUAL') && i.includes('not booked through')));
    assert.ok(closed.issues.some(i => i.includes(s.reference) && i.includes('charged ₦2,000, booked at ₦1,700')));
    const late = check.invoices.find(i => i.id === 'late')!;
    assert.ok(late.issues.some(i => i.startsWith('OVERDUE'))); assert.ok(late.issues.some(i => i.includes('differs')));
    const imp = await A.reconcileInvoices(f.admin.secret, 'jam-forte', { import: true });
    assert.deepEqual(imp.imported.sort(), ['INV-closed', 'INV-late']);
    assert.deepEqual((await A.reconcileInvoices(f.admin.secret, 'jam-forte', { import: true })).imported, []); // once only
    const rows = (await f.db.query<{ invoice_number: string; total_kobo: string; status: string }>("SELECT invoice_number,total_kobo,status FROM provider_invoices WHERE provider_id='jam-forte' ORDER BY invoice_number")).rows;
    assert.deepEqual(rows.map(r => [r.invoice_number, Number(r.total_kobo), r.status]), [['INV-closed', 340000, 'received'], ['INV-late', 100000, 'received']]);
    assert.equal((await f.db.query('SELECT id FROM provider_invoice_lines')).rows.length, 3);
    assert.ok(!mock.calls.some(c => c.url.includes('/settle'))); // Fendora never pays
  } finally { await f.db.close(); }
}));

test('JAM-Forte sync re-reads active bookings without webhooks', () => flags({ LOGISTICS_ENABLED: 'true', LOGISTICS_API_BOOKINGS: 'true' }, async () => {
  let status = 'ASSIGNED';
  const { f, A, v, ready, unpause } = await setup(happy({ 'GET /v1/partner/orders/jf-order-1': () => json(200, { id: 'jf-order-1', trackingNumber: 'TRK-1718700000-XYZ9', status, paymentStatus: 'PAID', updatedAt: new Date().toISOString() }) }));
  try {
    const s = await ready(); await unpause();
    await A.book(f.admin.secret, s.id, { version: await v(s.id) });
    await f.db.query("UPDATE shipments SET provider_status='CREATED',provider_status_at=now()-interval '1 hour' WHERE id=$1", [s.id]);
    status = 'IN_TRANSIT';
    await A.sync();
    assert.equal((await A.shipmentApi(f.admin.secret, s.id)).provider.status, 'IN_TRANSIT');
  } finally { await f.db.close(); }
}));
