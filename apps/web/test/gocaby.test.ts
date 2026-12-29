import { autoDispatch, riderHours } from '../src/lib/server/logistics-auto.ts';
import { recipientLocation } from '../src/lib/server/recipient-location.ts';
import { fitsArea, parseMapPoint } from '../src/lib/logistics/map-point.ts';
// GoCaby adapter, courier comparison and route comparison. Provider replies are MOCKS shaped like the
// ones GoCaby's sandbox sent on 22 Dec 2026 (docs/handoffs/gocaby-integration.md). The Vendor ID is fake.
import { checkout } from '../src/lib/server/checkout.ts';
import { customerDeliveryKobo } from '../src/lib/logistics/customer-price.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { fixture } from './order-fixture.ts';
import { seal, unseal } from '../src/lib/server/security.ts';
import { logistics } from '../src/lib/server/logistics.ts';
import { logisticsApi, type ClientFactory } from '../src/lib/server/logistics-api.ts';
import { logisticsCompare } from '../src/lib/server/logistics-compare.ts';
import { handleIdentity } from '../src/lib/server/http-identity.ts';
import { logisticsResponse } from '../src/lib/server/http-logistics.ts';
import type { Fetcher } from '../src/lib/logistics/jamforte.ts';
import { createBody, goCabyClient, goCabyConfigFromEnv, GOCABY_HOSTS, nigerianPhone, normaliseStatus, parseEstimate, parseShipment, parseTime, statusMove } from '../src/lib/logistics/gocaby.ts';
import { compareOffers, type Offer } from '../src/lib/logistics/compare.ts';
import { areaCentre, distanceKm, pickupOrder } from '../src/lib/logistics/areas.ts';
import { PROVIDER_ADAPTERS } from '../src/lib/logistics/providers.ts';

// Longer than a real 4-digit PIN, so random ids and sealed text can never contain it by chance.
const KEY = 'ab'.repeat(32), VENDOR = '00000000-0000-4000-8000-00000000abcd', TOKEN = 'test-token-'.padEnd(40, 'x'), PIN = 'PIN-4821-TEST';
const json = (status: number, body: unknown) => new Response(body === null ? '' : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
type Ship = Record<string, unknown> & { id: string; trackingNumber: string; status: string; driverId: string | null };

/** A tiny GoCaby: remembers shipments. Cancel replies are empty, as in the sandbox. */
function fakeGoCaby() {
  const g = {
    calls: [] as { method: string; path: string; headers: Record<string, string>; body: any }[], ships: [] as Ship[], price: 1600,
    onCreate: null as null | 'timeout' | 'timeout_after' | 'reject', cancelWorks: true, down: false, unknownVendor: false, hookUrl: null as string | null, secret: null as string | null,
    count: (method: string, part: string) => g.calls.filter(c => c.method === method && c.path.includes(part)).length,
    fetcher: (async (url, init) => {
      const u = new URL(url), path = u.pathname.replace('/grocery/v1/business-api', ''), body = init.body ? JSON.parse(String(init.body)) : null;
      g.calls.push({ method: init.method!, path, headers: init.headers as Record<string, string>, body });
      if (g.down) throw new TypeError('fetch failed');
      if (path === '/shipments/estimate' && g.unknownVendor) return json(404, { message: `Vendor with id ${VENDOR} does not exist` }); // only the estimate validates the ID
      if (path === '/shipments/estimate') { const legs = Math.max(1, body.stops.length); /* with stops, the drop-off is the final stop */ return json(200, { details: [{ amountToPay: g.price * legs, available: true, type: 'BIKE' }], distanceInKm: legs, duration: 17 * legs }); }
      if (path === '/shipments/create') {
        const abort = () => { throw Object.assign(new Error('aborted'), { name: 'AbortError' }); };
        if (g.onCreate === 'timeout') abort();
        if (g.onCreate === 'reject') return json(400, { message: `Receiver phone number is not valid for ${VENDOR}` });
        const n = g.ships.length + 1, s: Ship = { ...body, id: `1111111${n}-0000-4000-8000-000000000000`, trackingNumber: `GSTEST${n}`, status: 'AVAILABLE_FOR_PICKUP', driverId: null, amountCharged: g.price, paymentMethod: 'CASH', deliveryCompletionPin: PIN, createdAt: '2026-12-22T08:41:17.99', modifiedAt: '2026-12-22T08:41:17.99', createdBy: VENDOR, shipmentItems: body.items };
        g.ships.push(s);
        if (g.onCreate === 'timeout_after') abort();
        return json(200, s);
      }
      if (path === '/shipments/track') { const s = g.ships.find(x => x.trackingNumber === u.searchParams.get('trackingCode')); return s ? json(200, s) : json(400, { message: 'Cannot find shipment' }); }
      if (path === '/shipments/list') { const q = u.searchParams.get('search'), hit = g.ships.filter(s => !q || s.receiverName === q || s.trackingNumber === q); return json(200, { content: hit, totalElements: hit.length, totalPages: 1 }); }
      if (path === '/webhooks' && init.method === 'PUT') { g.hookUrl = body.url; return json(200, { url: body.url }); }
      if (path === '/webhooks/rotate-secret') { g.secret = `whsec_${g.calls.length}`.padEnd(32, '0'); return json(200, { signingSecret: g.secret }); }
      if (path === '/webhooks/test') return json(200, { queued: true });
      if (path === '/webhooks/deliveries') return json(200, { content: [{ id: 'dlv_1', event: 'shipment.updated', status: 'SUCCESS', attempts: 1, createdAt: '2026-12-23T19:00:00Z' }] });
      const c = /^\/shipments\/([^/]+)\/cancel$/.exec(path);
      if (c) { const s = g.ships.find(x => x.id === c[1]); if (s && g.cancelWorks) s.status = 'CANCEL'; return json(200, null); }
      return json(404, { message: 'not mocked' });
    }) as Fetcher,
  };
  return g;
}

// ---------- pure ----------
test('configuration: fixed hosts, live never uses the test Vendor ID, capabilities are honest', async () => {
  assert.equal(goCabyConfigFromEnv({}), null);
  assert.equal(goCabyConfigFromEnv({ GOCABY_TEST_VENDOR_ID: VENDOR })?.environment, 'sandbox');
  assert.equal(goCabyConfigFromEnv({ GOCABY_ENVIRONMENT: 'live', GOCABY_TEST_VENDOR_ID: VENDOR }), null);
  const caps = PROVIDER_ADAPTERS.gocaby;
  assert.equal(caps.multiStopEstimate, true); assert.equal(caps.multiStopBooking, true); assert.equal(caps.scheduledBooking, false); assert.equal(caps.webhookTrust, 'none');
  const g = fakeGoCaby(), c = goCabyClient({ vendorId: VENDOR, environment: 'sandbox', apiKey: 'key-test-only' }, g.fetcher);
  const e = await c.estimate({ name: 'Kubwa', lat: 9.15, lng: 7.33 }, { name: 'Wuse 2', lat: 9.08, lng: 7.47 }, [{ name: 'Dutse', lat: 9.16, lng: 7.38 }]);
  assert.deepEqual(e, { feeKobo: 320000, distanceKm: 2, durationMinutes: 34, available: true });
  assert.equal(g.calls[0].headers['x-auth-user'], VENDOR); assert.equal(g.calls[0].headers['x-api-key'], 'key-test-only');
  // Without the API key nothing is sent, except public tracking.
  const bare = goCabyClient({ vendorId: VENDOR, environment: 'sandbox' }, g.fetcher), sent = g.calls.length;
  await assert.rejects(bare.estimate({ name: 'Kubwa', lat: 9.15, lng: 7.33 }, { name: 'Wuse 2', lat: 9.08, lng: 7.47 }), { code: 'PROVIDER_CREDENTIALS_MISSING' });
  assert.equal(g.calls.length, sent);
  await assert.rejects(bare.track('GSNONE'), { code: 'PROVIDER_NOT_FOUND' }); assert.equal(g.calls.at(-1)!.headers['x-api-key'], undefined);
  assert.equal(goCabyConfigFromEnv({ GOCABY_ENVIRONMENT: 'live', GOCABY_VENDOR_ID: VENDOR, GOCABY_TEST_API_KEY: 'x' })?.apiKey, null);
  assert.deepEqual(g.calls[0].body.stops, [{ location: { name: 'Dutse', latitude: 9.16, longitude: 7.38 }, order: 1, finalStop: false }, { location: { name: 'Wuse 2', latitude: 9.08, longitude: 7.47 }, order: 2, finalStop: true }]);
});
test('replies: statuses, UTC times, prices, phones, and errors that never repeat the Vendor ID', async () => {
  assert.equal(normaliseStatus('CANCEL'), 'CANCELLED'); assert.equal(normaliseStatus('SOMETHING_NEW'), null);
  assert.equal(parseTime('2026-12-22T08:41:17.99')?.toISOString(), '2026-12-22T08:41:17.990Z');
  assert.equal(parseEstimate({ details: [{ amountToPay: 1600, available: false }] }).feeKobo, null);
  assert.equal(parseEstimate({ details: [{ amountToPay: 1600, available: true }, { amountToPay: 2500, available: true }] }).feeKobo, 250000);
  assert.equal(nigerianPhone('0801 234 5678'), '+2348012345678'); assert.equal(nigerianPhone('+447700900123'), null);
  assert.equal(statusMove('DELIVERED', 'IN_TRANSIT'), 'refused'); assert.equal(statusMove('IN_TRANSIT', 'ASSIGNED'), 'refused'); assert.equal(statusMove('ASSIGNED', 'AVAILABLE_FOR_PICKUP'), 'ok');
  assert.equal(parseShipment({ id: 'a', packageDescription: 'Fendora parcel FSH-0000ABCD' }).reference, 'FSH-0000ABCD');
  const g = fakeGoCaby(); g.onCreate = 'reject';
  const c = goCabyClient({ vendorId: VENDOR, environment: 'sandbox', apiKey: 'key-test-only' }, g.fetcher), order = { recipientName: 'Ada', reference: 'FSH-0000ABCD', surprise: true, instructions: 'It is a birthday surprise', categories: [], quantity: 1, weightKg: 1 } as never;
  await assert.rejects(c.createShipment(order), (e: Error & { code: string; uncertain: boolean }) => e.code === 'PROVIDER_REJECTED' && !e.uncertain && !e.message.includes(VENDOR));
  assert.ok(!/surprise|birthday/i.test(createBody({ vendorId: VENDOR, environment: 'sandbox' }, order).directionNote)); // couriers read the note
});
test('comparison: weighs cost, time, record and billing; blocked couriers never win; ties are stable', () => {
  const o = (providerId: string, over: Partial<Offer> = {}): Offer => ({ providerId, name: providerId, costKobo: 400000, costSource: 'rate_card', approximate: false, routeKey: null, durationMinutes: null, distanceKm: null, blockers: [], warnings: [], record: { verified: 0, failed: 0, incidents: 0 }, billingReady: true, booking: 'manual', ...over });
  assert.equal(compareOffers([o('a'), o('b', { costKobo: 160000, durationMinutes: 17 })]).recommendedProviderId, 'b');
  assert.equal(compareOffers([o('a'), o('b', { costKobo: 160000, blockers: ['Paused'] })]).recommendedProviderId, 'a');
  assert.equal(compareOffers([o('b'), o('a')]).recommendedProviderId, 'a');
  // Slightly dearer but proven beats slightly cheaper with a poor record and no billing.
  assert.equal(compareOffers([o('a', { record: { verified: 40, failed: 0, incidents: 0 } }), o('b', { costKobo: 380000, billingReady: false, record: { verified: 2, failed: 6, incidents: 2 } })]).recommendedProviderId, 'a');
  const none = compareOffers([o('a', { costKobo: null })]);
  assert.equal(none.recommendedProviderId, null); assert.deepEqual(none.offers[0].blockers, ['No price available']);
});
test('areas: known names resolve, pickups are visited in the shortest order', () => {
  assert.deepEqual(areaCentre('Kubwa Phase 2'), areaCentre('kubwa')); assert.equal(areaCentre('Atlantis'), null);
  const at = (n: string) => areaCentre(n)!;
  assert.ok(distanceKm(at('Kubwa'), at('Wuse 2')) > 10);
  assert.deepEqual(pickupOrder([at('Gwarinpa'), at('Kubwa'), at('Jabi')], at('Garki')), [1, 0, 2]);
});

// ---------- service ----------
async function setup() {
  const f = await fixture(), g = fakeGoCaby(), clock = { shift: 0 }, now = () => Date.now() + clock.shift;
  const factory: ClientFactory = (adapter, env) => adapter === 'gocaby' ? goCabyClient({ vendorId: VENDOR, environment: env, timeoutMs: 50, apiKey: 'key-test-only', apiToken: 'tok-test-only' }, g.fetcher) : null;
  const L = logistics(f.db, KEY, now), A = logisticsApi(f.db, KEY, factory, now), C = logisticsCompare(f.db, KEY, factory, now), admin = f.admin.secret;
  await f.db.query('UPDATE product_variants SET stock_quantity=20');
  await L.activateRateCard(admin, (await f.db.query<{ id: string }>("SELECT id FROM logistics_rate_cards WHERE provider_id='jam-forte'")).rows[0].id);
  await L.setProviderActive(admin, 'jam-forte', { active: true, version: 0, reason: 'Pilot start' });
  const v = async (id: string) => (await L.detail(admin, id)).shipment.version;
  const api = async () => (await f.db.query<{ version: number }>("SELECT version FROM logistics_provider_api WHERE provider_id='gocaby'")).rows[0].version;
  const photo = async () => { const id = randomUUID(); await f.db.query("INSERT INTO uploads(id,owner_id,purpose,payload,bytes,status) VALUES($1,$2,'parcel',$3,1,'approved')", [id, f.vendor.id, seal('photo', KEY)]); return id; };
  const goCabyOn = async () => { await L.setProviderActive(admin, 'gocaby', { active: true, version: 0, reason: 'Sandbox test' }); await A.setPaused(admin, 'gocaby', { paused: false, version: await api(), environment: 'sandbox' }); };
  /** A paid parcel ready for pickup, with JAM-Forte assigned but nothing quoted or booked. */
  async function ready(plan: Record<string, unknown> = {}, from = 'Kubwa') {
    let o = await f.api.create(f.customer.secret, f.input());
    o = await f.api.change(f.vendor.secret, o.id, { version: o.version }, 'reserve');
    await f.seedDelivery(o.id);
    await f.db.query("UPDATE delivery_zones SET name='Wuse 2' WHERE id=(SELECT zone_id FROM order_deliveries WHERE order_id=$1)", [o.id]);
    await f.db.query('UPDATE order_deliveries SET private_details=$2 WHERE order_id=$1', [o.id, seal({ recipientName: 'Recipient', phone: '+2348012345678', address: 'Private address, Abuja', ...plan }, KEY)]);
    await f.db.query("UPDATE order_requests SET total_kobo=10000,accepted_total_kobo=10000,payment_verified=true,state='confirmed',stock_held=false,reservation_expires_at=NULL WHERE id=$1", [o.id]);
    const s = await L.openShipment(admin, o.id, { providerId: 'jam-forte' });
    await L.transition(f.vendor.secret, s.id, { version: await v(s.id), to: 'preparing_parcel' }, 'vendor');
    await L.updateParcel(admin, s.id, { version: await v(s.id), declaredValueKobo: 15_000_00, originArea: from, deliveryMode: plan.deliveryMode ?? 'standard' });
    for (const step of [{ task: 'product_inspection', note: 'Checked colour and seal' }, { task: 'product_photos', uploadIds: [await photo()] }, { task: 'serial_numbers', notApplicable: true, reason: 'Not serialised' }, { task: 'packaging_condition', note: 'New box, no dents', uploadIds: [await photo()] }, { task: 'sealed_parcel_photo', uploadIds: [await photo()] }, { task: 'weight_dimensions', weightGrams: 1500, dimensionsMm: [200, 200, 100] }, { task: 'shipment_reference', reference: s.reference }, { task: 'readiness_confirmation', confirmed: true }])
      await L.recordPreparation(f.vendor.secret, s.id, { version: await v(s.id), ...step }, 'vendor');
    await L.transition(f.vendor.secret, s.id, { version: await v(s.id), to: 'ready_for_pickup' }, 'vendor');
    await L.verifyRoute(admin, s.id, { version: await v(s.id), originChecked: true, destinationChecked: true });
    return { id: s.id, orderId: o.id, reference: s.reference };
  }
  const points = async (id: string, lat = 9.1555) => A.setPoints(admin, id, { version: await v(id), pickup: { lat, lng: 7.3311, address: 'Shop 4, Kubwa market', contactName: 'Kemi Gifts', contactPhone: '+234 809 999 9999' }, delivery: { lat: 9.0765, lng: 7.4683 } });
  /** Compares, takes GoCaby, quotes from its live price and records acceptance. */
  async function viaGoCaby(id: string) {
    await points(id);
    const c = await C.compare(admin, id);
    await C.select(admin, c.id, { version: await v(id), providerId: 'gocaby', ...(c.recommendedProviderId === 'gocaby' ? {} : { reason: 'Testing the second courier' }) });
    const q = await L.issueQuote(admin, id, { version: await v(id), comparisonId: c.id });
    await L.recordProviderAcceptance(admin, id, { version: q.version, quoteId: q.quote.id, providerReference: 'Sandbox', declaredValueAccepted: true, windowStart: new Date().toISOString(), windowEnd: new Date(Date.now() + 3600000).toISOString(), termsOverrideReason: 'Sandbox test only' });
    return q;
  }
  return { f, g, L, A, C, admin, v, api, ready, points, viaGoCaby, goCabyOn, clock, now, book: async (id: string) => A.book(admin, id, { version: await v(id) }) };
}
async function flags<T>(on: Record<string, string | undefined>, fn: () => Promise<T>) {
  const old = Object.fromEntries(Object.keys(on).map(k => [k, process.env[k]]));
  Object.assign(process.env, on); for (const [k, x] of Object.entries(on)) if (x === undefined) delete process.env[k];
  try { return await fn(); } finally { for (const [k, x] of Object.entries(old)) { if (x === undefined) delete process.env[k]; else process.env[k] = x; } }
}
const ON = { LOGISTICS_ENABLED: 'true', LOGISTICS_API_BOOKINGS: 'true', GOCABY_BOOKINGS: 'true', GOCABY_WEBHOOK_TOKEN: TOKEN, PUBLIC_CHECKOUT_ENABLED: undefined };

test('seeded off: inactive, sandbox, paused, own booking switch, and never active in sandbox while checkout is open', () => flags({ ...ON, GOCABY_BOOKINGS: undefined }, async () => {
  const x = await setup();
  try {
    const st = await x.A.status(x.admin, 'gocaby');
    assert.equal(st.environment, 'sandbox'); assert.equal(st.bookingsPaused, true); assert.equal(st.bookingsFlag, false); assert.equal(st.readiness.length, 5); assert.ok(!JSON.stringify(st).includes(VENDOR));
    process.env.PUBLIC_CHECKOUT_ENABLED = 'true';
    await assert.rejects(x.L.setProviderActive(x.admin, 'gocaby', { active: true, version: 0, reason: 'Go live early' }), { code: 'SANDBOX_PROVIDER' });
    delete process.env.PUBLIC_CHECKOUT_ENABLED;
    const s = await x.ready(), c = await x.C.compare(x.admin, s.id);
    assert.equal(c.recommendedProviderId, 'jam-forte');
    const go = c.offers.find(o => o.providerId === 'gocaby')!;
    assert.ok(go.blockers.some(b => /Not switched on/.test(b)) && go.blockers.some(b => /switched off or paused/.test(b)) && go.approximate);
    await assert.rejects(x.C.select(x.admin, c.id, { version: await x.v(s.id), providerId: 'gocaby', reason: 'I want this one anyway' }), { code: 'PROVIDER_INELIGIBLE' });
    await x.goCabyOn(); await x.viaGoCaby(s.id).then(() => assert.fail('should be blocked'), e => assert.equal(e.code, 'PROVIDER_INELIGIBLE'));
    process.env.GOCABY_BOOKINGS = 'true'; await x.viaGoCaby(s.id); delete process.env.GOCABY_BOOKINGS;
    await assert.rejects(x.book(s.id), { code: 'API_BOOKINGS_DISABLED' });
    assert.equal(x.g.count('POST', '/create'), 0);
  } finally { await x.f.db.close(); }
}));

test('account check: the estimate proves the Vendor ID', () => flags(ON, async () => {
  assert.equal(GOCABY_HOSTS.live, 'https://prod-api.gocaby.com/grocery/v1/business-api');
  const x = await setup();
  try {
    const snapshot = async () => (await x.f.db.query<{ account_snapshot: any }>("SELECT account_snapshot FROM logistics_provider_api WHERE provider_id='gocaby'")).rows[0].account_snapshot;
    assert.deepEqual((await x.A.checkAccount(x.admin, 'gocaby')).errors, {}); assert.equal((await snapshot()).credentialsAccepted, true);
    x.g.unknownVendor = true;
    assert.deepEqual((await x.A.checkAccount(x.admin, 'gocaby')).errors, { credentials: 'PROVIDER_AUTH_FAILED' });
    const after = await snapshot(); assert.equal(after.credentialsAccepted, false); assert.ok(!JSON.stringify(after).includes(VENDOR));
    assert.equal(x.g.count('POST', '/create'), 0);
  } finally { await x.f.db.close(); }
}));

test('comparison and choice: live price, override needs a reason, quotes need a fresh exact price', () => flags(ON, async () => {
  const x = await setup();
  try {
    await x.goCabyOn();
    const s = await x.ready();
    const rough = await x.C.compare(x.admin, s.id);
    assert.equal(rough.recommendedProviderId, 'gocaby'); assert.deepEqual(rough.offers.map(o => [o.providerId, o.costKobo, o.costSource]), [['gocaby', 160000, 'live_estimate'], ['jam-forte', 400000, 'rate_card']]);
    await assert.rejects(x.C.compare(x.f.vendor.secret, s.id), { code: 'FORBIDDEN' });
    await assert.rejects(x.C.select(x.admin, rough.id, { version: await x.v(s.id), providerId: 'jam-forte' }), { code: 'INVALID_INPUT' });
    const kept = await x.C.select(x.admin, rough.id, { version: await x.v(s.id), providerId: 'jam-forte', reason: 'Customer asked for JAM-Forte' });
    assert.equal(kept.override, true);
    await assert.rejects(x.C.select(x.admin, rough.id, { version: await x.v(s.id), providerId: 'gocaby' }), { code: 'ALREADY_SELECTED' });
    const again = await x.C.compare(x.admin, s.id);
    assert.equal((await x.C.select(x.admin, again.id, { version: await x.v(s.id), providerId: 'gocaby' })).override, false);
    assert.equal((await x.L.detail(x.admin, s.id)).shipment.providerId, 'gocaby');
    // An indicative price, no price, or a price for another route is never quoted.
    await assert.rejects(x.L.issueQuote(x.admin, s.id, { version: await x.v(s.id) }), { code: 'LIVE_ESTIMATE_REQUIRED' });
    await assert.rejects(x.L.issueQuote(x.admin, s.id, { version: await x.v(s.id), comparisonId: again.id }), { code: 'ROUTE_POINTS_REQUIRED' });
    await x.points(s.id); const exact = await x.C.compare(x.admin, s.id);
    await x.points(s.id, 9.2);
    await assert.rejects(x.L.issueQuote(x.admin, s.id, { version: await x.v(s.id), comparisonId: exact.id }), { code: 'LIVE_ESTIMATE_REQUIRED' });
    const fresh = await x.C.compare(x.admin, s.id), q = await x.L.issueQuote(x.admin, s.id, { version: await x.v(s.id), comparisonId: fresh.id });
    assert.equal(q.quote.totalKobo, 160000); assert.equal(q.quote.breakdown.zoneSource, 'live_estimate'); assert.ok(q.quote.breakdown.unconfirmedTerms.includes('sandboxPrice'));
    x.clock.shift = 31 * 60000;
    await assert.rejects(x.C.select(x.admin, fresh.id, { version: await x.v(s.id), providerId: 'gocaby' }), { code: 'COMPARISON_EXPIRED' });
    await assert.rejects(x.L.issueQuote(x.admin, s.id, { version: await x.v(s.id), comparisonId: fresh.id }), { code: 'LIVE_ESTIMATE_REQUIRED' });
    x.clock.shift = 0; x.g.down = true;
    const without = await x.C.compare(x.admin, s.id);
    assert.equal(without.recommendedProviderId, 'jam-forte'); assert.ok(without.offers.find(o => o.providerId === 'gocaby')!.blockers[0].includes('PROVIDER_UNREACHABLE'));
  } finally { await x.f.db.close(); }
}));

test('booking: once only, PIN sealed and shown to the customer alone, no switch while booked, verified cancel', () => flags(ON, async () => {
  const x = await setup();
  try {
    await x.goCabyOn();
    const s = await x.ready(); await x.viaGoCaby(s.id);
    x.g.price = 1700; await assert.rejects(x.book(s.id), { code: 'QUOTE_CHANGED' }); x.g.price = 1600;
    const places = recipientLocation(x.f.db, KEY), link = (await places.link(x.f.customer.secret, s.orderId)).token;
    const b = await x.book(s.id);
    assert.equal(b.status, 'confirmed'); assert.equal(x.g.count('POST', '/create'), 1);
    await assert.rejects(places.share(link, { latitude: 9.08, longitude: 7.47, accuracy: 10 }), { code: 'LOCATION_CLOSED' }); // the rider already has a place
    await assert.rejects(x.book(s.id), { code: 'ALREADY_BOOKED' }); assert.equal(x.g.count('POST', '/create'), 1);
    await assert.rejects(x.L.reassignProvider(x.admin, s.id, { version: await x.v(s.id), providerId: 'jam-forte', reason: 'Try the other courier' }), { code: 'BOOKING_OPEN' });
    const rider = { to: 'rider_assigned', riderName: 'Musa Test', riderPhone: '+2348011111111', riderIdReference: 'GC-1' };
    await assert.rejects(x.L.transition(x.admin, s.id, { version: await x.v(s.id), ...rider, bookingReference: 'SOMETHING-ELSE' }), { code: 'DUPLICATE_BOOKING' });
    // Neither the Vendor ID nor the PIN is stored or shown in the clear.
    const stored = JSON.stringify([(await x.f.db.query('SELECT * FROM shipment_api_bookings')).rows, (await x.f.db.query('SELECT * FROM shipments')).rows, (await x.f.db.query('SELECT * FROM shipment_events')).rows, await x.A.shipmentApi(x.admin, s.id), await x.L.vendorView(x.f.vendor.secret, s.orderId)]);
    assert.ok(!stored.includes(VENDOR) && !stored.includes(PIN) && !stored.includes('+2348012345678'));
    assert.deepEqual(unseal((await x.f.db.query<{ p: string }>('SELECT provider_pin_sealed AS p FROM shipments')).rows[0].p, KEY), { pin: PIN });
    assert.equal((await x.L.customerView(x.f.customer.secret, s.orderId)).shipment!.courierPin, null); // not until a rider is recorded
    // Cancelling is believed only when tracking says so.
    x.g.cancelWorks = false;
    assert.equal((await x.A.cancelBooking(x.admin, b.bookingId, { note: 'Vendor asked for a later pickup' })).status, 'unconfirmed');
    await assert.rejects(x.book(s.id), { code: 'ALREADY_BOOKED' });
    x.g.cancelWorks = true;
    assert.equal((await x.A.cancelBooking(x.admin, b.bookingId, { note: 'Vendor asked for a later pickup' })).status, 'cancelled');
    const second = await x.book(s.id); assert.equal(second.status, 'confirmed'); assert.equal(x.g.ships.filter(k => k.status !== 'CANCEL').length, 1);
    x.g.ships[1].status = 'ASSIGNED'; x.g.ships[1].driverId = 'rider-1';
    await assert.rejects(x.A.cancelBooking(x.admin, second.bookingId, { note: 'Too late to change this' }), { code: 'RIDER_ALREADY_ASSIGNED' });
    await x.L.transition(x.admin, s.id, { version: await x.v(s.id), ...rider, bookingReference: 'GSTEST2' });
    const mine = (await x.L.customerView(x.f.customer.secret, s.orderId)).shipment!;
    assert.equal(mine.courierPin, PIN); assert.equal(mine.courier!.name, 'GoCaby'); assert.match(mine.courier!.status!, /on the way to collect/); assert.match(mine.deliveryCode!, /^\d{6}$/);
    assert.equal((await x.L.customerView(x.f.other.secret, s.orderId)).shipment, null);
    // GoCaby saying "delivered" neither completes the delivery nor touches payouts.
    x.g.ships[1].status = 'DELIVERED'; await x.A.refreshShipment(x.admin, s.id);
    assert.equal((await x.L.detail(x.admin, s.id)).shipment.state, 'rider_assigned'); assert.equal((await x.L.customerView(x.f.customer.secret, s.orderId)).shipment!.courierPin, null);
  } finally { await x.f.db.close(); }
}));

test('timeouts: no second booking or courier until resolved, and the lost booking can be found', () => flags(ON, async () => {
  const x = await setup();
  try {
    await x.goCabyOn(); const s = await x.ready(); await x.viaGoCaby(s.id);
    x.g.onCreate = 'timeout_after';
    const b = await x.book(s.id); assert.equal(b.status, 'uncertain');
    await assert.rejects(x.book(s.id), { code: 'BOOKING_UNRESOLVED' }); assert.equal(x.g.count('POST', '/create'), 1);
    await assert.rejects(x.L.reassignProvider(x.admin, s.id, { version: await x.v(s.id), providerId: 'jam-forte', reason: 'Try the other courier' }), { code: 'BOOKING_UNRESOLVED' });
    const found = await x.A.findProviderOrders(x.admin, b.bookingId);
    assert.deepEqual(found.matches.map(m => m.trackingNumber), ['GSTEST1']);
    await x.A.resolveBooking(x.admin, b.bookingId, { outcome: 'confirmed', providerOrderId: found.matches[0].providerOrderId, trackingNumber: 'GSTEST1', note: 'Found in GoCaby' });
    // Reconciliation: clean, then a courier cancellation and a fee change show up.
    assert.deepEqual((await x.A.reconcileBookings(x.admin, 'gocaby')).issues, []);
    x.g.ships[0].status = 'CANCEL'; x.g.ships[0].amountCharged = 1900;
    assert.deepEqual((await x.A.reconcileBookings(x.admin, 'gocaby')).issues.map(i => i.code).sort(), ['CANCELLED_AT_PROVIDER', 'FEE_MISMATCH']);
    // A Worker that died mid-booking leaves "pending"; the background sync hands it to an admin.
    await x.f.db.query("UPDATE shipment_api_bookings SET status='pending',created_at=now()-interval '10 minutes'");
    assert.equal((await x.A.sync()).stuck, 1);
    assert.equal((await x.f.db.query<{ status: string }>('SELECT status FROM shipment_api_bookings')).rows[0].status, 'uncertain');
  } finally { await x.f.db.close(); }
}));

test('webhooks are hints: token, dedupe, GoCaby asked for the truth, impossible moves refused, sync recovers', () => flags(ON, async () => {
  const x = await setup();
  try {
    await x.goCabyOn(); const s = await x.ready(); await x.viaGoCaby(s.id); await x.book(s.id);
    const hook = (status: string, at: string, id = x.g.ships[0].id, trackingNumber = 'GSTEST1') => JSON.stringify({ trackingNumber, shipmentId: id, status, vendorId: VENDOR, updatedAt: at });
    const status = async () => (await x.A.shipmentApi(x.admin, s.id)).provider.status, H = new Headers();
    await assert.rejects(x.A.acceptWebhook('gocaby', hook('DELIVERED', '1'), H, 'wrong'), { code: 'INVALID_TOKEN' });
    await assert.rejects(x.A.acceptWebhook('gocaby', hook('DELIVERED', '1'), H), { code: 'INVALID_TOKEN' });
    // A forged "delivered" changes nothing: GoCaby still says it is waiting for a rider.
    const forged = await x.A.acceptWebhook('gocaby', hook('DELIVERED', '1'), H, TOKEN);
    assert.equal((await x.A.processWebhook(forged!)).outcome, 'ignored_duplicate_state'); assert.equal(await status(), 'AVAILABLE_FOR_PICKUP');
    assert.equal(await x.A.acceptWebhook('gocaby', hook('DELIVERED', '1'), H, TOKEN), null);
    x.g.ships[0].status = 'IN_TRANSIT';
    assert.equal((await x.A.processWebhook((await x.A.acceptWebhook('gocaby', hook('IN_TRANSIT', '2'), H, TOKEN))!)).outcome, 'applied'); assert.equal(await status(), 'IN_TRANSIT');
    x.g.ships[0].status = 'ASSIGNED';
    assert.equal((await x.A.processWebhook((await x.A.acceptWebhook('gocaby', hook('ASSIGNED', '3'), H, TOKEN))!)).outcome, 'failed'); assert.equal(await status(), 'IN_TRANSIT');
    assert.equal((await x.A.processWebhook((await x.A.acceptWebhook('gocaby', hook('DELIVERED', '4', 'nobody', 'GSNONE'), H, TOKEN))!)).outcome, 'unmatched');
    // GoCaby unreachable: kept, and the background check finishes the job with no further webhook.
    x.g.ships[0].status = 'DELIVERED'; x.g.down = true;
    assert.equal((await x.A.processWebhook((await x.A.acceptWebhook('gocaby', hook('DELIVERED', '5'), H, TOKEN))!)).outcome, 'received');
    x.g.down = false; x.clock.shift = 11 * 60000;
    assert.ok((await x.A.sync()).hints >= 1); assert.equal(await status(), 'DELIVERED');
    assert.equal((await x.L.detail(x.admin, s.id)).shipment.state, 'ready_for_pickup');
  } finally { await x.f.db.close(); }
}));

test('live bookings need every readiness item; surprises and foreign numbers are kept away from GoCaby', () => flags(ON, async () => {
  const x = await setup();
  try {
    await x.goCabyOn();
    const surprise = await x.ready({ deliveryMode: 'surprise', contactBeforeArrival: 'sender', senderPhone: '+447700900123' });
    const b = (await x.C.compare(x.admin, surprise.id)).offers.find(o => o.providerId === 'gocaby')!.blockers;
    assert.ok(b.some(t => /Surprise gift/.test(t)) && b.some(t => /Nigerian number/.test(t)));
    const s = await x.ready(); await x.viaGoCaby(s.id);
    await x.f.db.query("UPDATE logistics_provider_api SET environment='live' WHERE provider_id='gocaby'");
    await assert.rejects(x.book(s.id), { code: 'PROVIDER_NOT_READY' });
    await assert.rejects(x.A.setReadiness(x.f.vendor.secret, 'gocaby', { version: await x.api(), item: 'billing', confirmed: true, note: 'Agreed by email' }), { code: 'FORBIDDEN' });
    for (const item of ['billing', 'coverage', 'liability', 'recipient_messages']) await x.A.setReadiness(x.admin, 'gocaby', { version: await x.api(), item, confirmed: true, note: 'Test evidence only' });
    await assert.rejects(x.book(s.id), { code: 'PROVIDER_NOT_READY' });
    assert.equal(x.g.count('POST', '/create'), 0);
    assert.deepEqual((await x.A.setReadiness(x.admin, 'gocaby', { version: await x.api(), item: 'controlled_test', confirmed: true, note: 'Test evidence only' })).missing, []);
    assert.equal((await x.f.db.query<{ n: number }>("SELECT count(*)::int AS n FROM operation_audit WHERE action='logistics_readiness_confirmed'")).rows[0].n, 5);
  } finally { await x.f.db.close(); }
}));

test('an accepted risk opens live bookings without claiming a confirmation, and never for a surprise', () => flags(ON, async () => {
  const x = await setup();
  try {
    await x.goCabyOn();
    const s = await x.ready(); await x.viaGoCaby(s.id);
    const surprise = await x.ready({ deliveryMode: 'surprise', contactBeforeArrival: 'sender', senderPhone: '+2348012345678' });
    await x.f.db.query("UPDATE logistics_provider_api SET environment='live' WHERE provider_id='gocaby'");
    await assert.rejects(x.A.setReadiness(x.admin, 'gocaby', { version: await x.api(), item: 'billing', confirmed: true, riskAccepted: true, note: 'Cannot be both' }), { code: 'INVALID_INPUT' });
    for (const item of ['billing', 'liability', 'recipient_messages', 'controlled_test']) await x.A.setReadiness(x.admin, 'gocaby', { version: await x.api(), item, riskAccepted: true, note: 'Founder accepts this for now' });
    await assert.rejects(x.book(s.id), { code: 'PROVIDER_NOT_READY' }); // coverage is still open
    await x.A.setReadiness(x.admin, 'gocaby', { version: await x.api(), item: 'coverage', confirmed: true, note: 'Test evidence only' });
    const shown = (await x.A.status(x.admin, 'gocaby')).readiness;
    assert.deepEqual(shown.filter(r => r.riskAccepted).map(r => r.item), ['billing', 'liability', 'recipient_messages', 'controlled_test']);
    await assert.rejects(x.viaGoCaby(surprise.id), { code: 'PROVIDER_INELIGIBLE', message: /Surprise gift/ });
    await x.book(s.id);
    assert.equal(x.g.count('POST', '/create'), 1);
    const offer = (await x.C.compare(x.admin, s.id)).offers.find(o => o.providerId === 'gocaby')!;
    assert.ok(!offer.blockers.includes('Live checks not finished in Providers & pricing')); assert.ok(offer.warnings.includes('Billing not agreed yet'));
    assert.equal((await x.f.db.query<{ n: number }>("SELECT count(*)::int AS n FROM operation_audit WHERE action='logistics_readiness_risk_accepted'")).rows[0].n, 4);
  } finally { await x.f.db.close(); }
}));

test('combined route: same recipient only, both totals, never bookable; closer vendors stay area-level', () => flags(ON, async () => {
  const x = await setup();
  try {
    const a = await x.ready(), b = await x.ready({}, 'Gwarinpa'), c = await x.ready({ address: 'Somewhere else, Abuja' });
    await x.f.db.query('UPDATE order_deliveries SET zone_id=(SELECT zone_id FROM order_deliveries WHERE order_id=$1)', [a.orderId]);
    await x.f.db.query('UPDATE shipments SET destination_zone_id=(SELECT zone_id FROM order_deliveries WHERE order_id=$1)', [a.orderId]);
    assert.deepEqual((await x.C.combinable(x.admin, a.id)).shipments.map(s => s.id), [b.id]);
    await assert.rejects(x.C.compareRoutes(x.admin, { shipmentIds: [a.id] }), { code: 'INVALID_INPUT' });
    await assert.rejects(x.C.compareRoutes(x.admin, { shipmentIds: [a.id, c.id] }), { code: 'DIFFERENT_DESTINATIONS' });
    const r = await x.C.compareRoutes(x.admin, { shipmentIds: [b.id, a.id] });
    assert.equal(r.separate.totalKobo, 320000); assert.equal(r.combined.totalKobo, 320000); assert.equal(r.cheaper, 'same'); assert.equal(r.bookable, false); assert.equal(r.approximate, true);
    assert.deepEqual(r.combined.pickupOrder.map(p => p.from), ['Kubwa', 'Gwarinpa']); assert.equal(x.g.count('POST', '/create'), 0);
    const zone = (await x.f.db.query<{ zone_id: string }>('SELECT zone_id FROM order_deliveries LIMIT 1')).rows[0].zone_id, path = `https://fendora.test/api/logistics/nearby?productId=${x.f.productId}&zoneId=${zone}`;
    await x.f.db.query("INSERT INTO vendor_pickup_areas(vendor_user_id,area) VALUES($1,'Kubwa')", [x.f.vendor.id]);
    const get = async () => (await logisticsResponse(new Request(path), ['logistics', 'nearby'], x.f.db, undefined, new Headers(), { outboxKey: KEY }))!.json();
    assert.deepEqual(await get(), { distanceKm: null, closer: [] }); // flag off
    await flags({ LOGISTICS_NEARBY_VENDORS: 'true' }, async () => { const n = await get(); assert.ok(n.distanceKm > 10); assert.deepEqual(n.closer, []);
      await x.f.db.query("INSERT INTO vendor_pickup_areas(vendor_user_id,area) VALUES($1,'Maitama')", [x.f.outsider.id]);
      assert.deepEqual(await (await handleIdentity(new Request('https://fendora.test/api/logistics/status'), ['logistics', 'status'])).json(), { enabled: true, nearbyVendors: true });
      const near = randomUUID();
      await x.f.db.query("UPDATE products SET category='home'");
      await x.f.db.query("INSERT INTO products(id,vendor_user_id,title,category,status) SELECT $1,$2,'Closer hamper',category,'approved' FROM products WHERE id=$3", [near, x.f.outsider.id, x.f.productId]);
      await x.f.db.query("INSERT INTO product_variants(id,product_id,vendor_user_id,sku,price_kobo,stock_quantity) VALUES($1,$2,$3,'TWO',12000,4)", [randomUUID(), near, x.f.outsider.id]);
      const closer = (await get()).closer;
      assert.deepEqual(closer.map((p: { id: string }) => p.id), [near]); assert.ok(closer[0].distanceKm < 5 && !JSON.stringify(closer).includes('Maitama') && !JSON.stringify(closer).includes(x.f.outsider.id));
    });
  } finally { await x.f.db.close(); }
}));

test('signed GoApp webhooks: register + rotate stores the secret sealed, signature and window enforced, delivery id dedupes, test events', () => flags({ ...ON, GOCABY_WEBHOOK_SECRET: undefined }, async () => {
  const x = await setup();
  try {
    await x.goCabyOn(); const s = await x.ready(); await x.viaGoCaby(s.id); await x.book(s.id);
    await assert.rejects(x.A.registerWebhook(x.admin, 'gocaby', { url: 'https://evil.example/hook' }), { code: 'INVALID_INPUT' });
    const r = await x.A.registerWebhook(x.admin, 'gocaby', { url: 'https://fendoraworld.com/api/logistics/webhooks/gocaby', rotateSecret: true }) as { signingSecretStored: boolean };
    assert.equal(r.signingSecretStored, true); assert.equal(x.g.hookUrl, 'https://fendoraworld.com/api/logistics/webhooks/gocaby');
    const put = x.g.calls.find(c => c.path === '/webhooks')!;
    assert.equal(put.headers['x-auth-user'], VENDOR); assert.equal(put.headers['x-auth-token-key'], 'tok-test-only');
    const stored = (await x.f.db.query<{ webhook_secret_sealed: string }>("SELECT webhook_secret_sealed FROM logistics_provider_api WHERE provider_id='gocaby'")).rows[0].webhook_secret_sealed;
    assert.ok(!stored.includes(x.g.secret!)); assert.equal(unseal(stored, KEY), x.g.secret);
    assert.equal((await x.A.status(x.admin, 'gocaby')).webhook.secret, 'stored');
    assert.equal(JSON.stringify(await x.A.status(x.admin, 'gocaby')).includes(x.g.secret!), false);
    assert.deepEqual(await x.A.testWebhook(x.admin, 'gocaby'), { sent: true });
    assert.equal((await x.A.webhookConfig(x.admin, 'gocaby') as { deliveries: { id: string }[] }).deliveries[0].id, 'dlv_1');

    const body = JSON.stringify({ trackingNumber: 'GSTEST1', shipmentId: x.g.ships[0].id, status: 'IN_TRANSIT', updatedAt: '2' });
    const signed = (raw: string, delivery: string, ts = String(Math.floor(x.now() / 1000)), secret = x.g.secret!) => new Headers({ 'x-goapp-event': 'shipment.updated', 'x-goapp-delivery': delivery, 'x-goapp-timestamp': ts, 'x-goapp-signature': `v1=${createHmac('sha256', secret).update(`${ts}.${raw}`).digest('hex')}` });
    // Once signed, the old address token alone is not enough.
    await assert.rejects(x.A.acceptWebhook('gocaby', body, new Headers(), TOKEN), { code: 'INVALID_SIGNATURE' });
    await assert.rejects(x.A.acceptWebhook('gocaby', body, signed(body, 'dlv_aaaa', undefined, 'wrong-secret')), { code: 'INVALID_SIGNATURE' });
    await assert.rejects(x.A.acceptWebhook('gocaby', body, signed(body, 'dlv_aaaa', String(Math.floor(x.now() / 1000) - 301))), { code: 'INVALID_SIGNATURE' });
    await assert.rejects(x.A.acceptWebhook('gocaby', `${body} `, signed(body, 'dlv_aaaa')), { code: 'INVALID_SIGNATURE' });
    x.g.ships[0].status = 'IN_TRANSIT';
    const id = await x.A.acceptWebhook('gocaby', body, signed(body, 'dlv_aaaa'));
    assert.equal((await x.f.db.query("SELECT count(*)::int AS n FROM logistics_webhook_events WHERE dedupe_key='delivery:dlv_aaaa'")).rows[0].n, 1);
    assert.ok(id); assert.equal(await x.A.acceptWebhook('gocaby', body, signed(body, 'dlv_aaaa')), null); // retry of the same delivery
    assert.equal((await x.A.processWebhook(id!)).outcome, 'applied');
    // GoApp's test event is verified and recorded, nothing to process.
    const ping = JSON.stringify({ event: 'webhook.test' });
    assert.equal(await x.A.acceptWebhook('gocaby', ping, new Headers({ ...Object.fromEntries(signed(ping, 'dlv_test')), 'x-goapp-event': 'webhook.test' })), null);
    assert.equal((await x.f.db.query("SELECT outcome FROM logistics_webhook_events WHERE dedupe_key='delivery:dlv_test'")).rows[0]?.outcome, 'ignored_duplicate_state');
    // A pinned Worker secret wins over the stored one.
    process.env.GOCABY_WEBHOOK_SECRET = 'pinned-secret-for-tests-only';
    await assert.rejects(x.A.acceptWebhook('gocaby', body, signed(body, 'dlv_bbbb')), { code: 'INVALID_SIGNATURE' });
    const pinned = await x.A.acceptWebhook('gocaby', body, signed(body, 'dlv_bbbb', undefined, 'pinned-secret-for-tests-only'));
    assert.ok(pinned);
    await assert.rejects(x.A.registerWebhook(x.admin, 'gocaby', { url: 'https://fendoraworld.com/api/logistics/webhooks/gocaby', rotateSecret: true }), { code: 'WEBHOOK_SECRET_PINNED' });
  } finally { await x.f.db.close(); }
}));

test('customer price: GoCaby plus 10%, and the area price whenever GoCaby cannot take or price the trip', () => flags({ ...ON, LOGISTICS_LIVE_PRICES: 'true' }, async () => {
  assert.equal(customerDeliveryKobo(500000), 550000); assert.equal(customerDeliveryKobo(270000), 300000); assert.throws(() => customerDeliveryKobo(0));
  const x = await setup();
  try {
    const { f, g, C } = x, pay = checkout(f.db);
    const o = await f.api.create(f.customer.secret, f.input()); await f.api.change(f.vendor.secret, o.id, { version: 0 }, 'reserve'); await f.seedDelivery(o.id);
    const zoneId = (await f.db.query<{ zone_id: string }>('SELECT zone_id FROM order_deliveries WHERE order_id=$1', [o.id])).rows[0].zone_id;
    const plan = (p: object) => f.db.query('UPDATE order_deliveries SET private_details=$2 WHERE order_id=$1', [o.id, seal({ recipientName: 'R', phone: '+2348012345678', address: 'Private address, Abuja', ...p }, KEY)]);
    await f.db.query("UPDATE delivery_zones SET name='Kuje',fee_kobo=700000 WHERE id=$1", [zoneId]); await plan({});
    await f.db.query("INSERT INTO vendor_pickup_areas(vendor_user_id,area) VALUES($1,'Gwagwalada')", [f.vendor.id]);
    const price = () => C.customerPrice(f.customer.secret, o.id);
    g.price = 5000;
    assert.equal(await price(), null, 'inactive and paused'); await x.goCabyOn();
    const p = await price(); assert.deepEqual([p?.feeKobo, p?.courierKobo, p?.zoneId], [550000, 500000, zoneId]);
    assert.equal(g.count('POST', '/create'), 0);
    await assert.rejects(C.customerPrice(f.other.secret, o.id), { code: 'NOT_FOUND' });
    // Every reason to fall back.
    g.down = true; assert.equal(await price(), null); g.down = false;
    process.env.PUBLIC_CHECKOUT_ENABLED = 'true'; assert.equal(await price(), null, 'a sandbox price is never charged'); delete process.env.PUBLIC_CHECKOUT_ENABLED;
    process.env.LOGISTICS_LIVE_PRICES = ''; assert.equal(await price(), null); process.env.LOGISTICS_LIVE_PRICES = 'true';
    delete process.env.GOCABY_BOOKINGS; assert.equal(await price(), null, 'cannot be booked'); process.env.GOCABY_BOOKINGS = 'true';
    await plan({ deliveryMode: 'surprise', senderPhone: '+2348012345678' }); assert.equal(await price(), null); await plan({ phone: '+447700900123' }); assert.equal(await price(), null); await plan({});
    await f.db.query("UPDATE vendor_pickup_areas SET area='Atlantis'"); assert.equal(await price(), null); await f.db.query("UPDATE vendor_pickup_areas SET area='Kuje'"); assert.equal(await price(), null, 'same area'); await f.db.query("UPDATE vendor_pickup_areas SET area='Gwagwalada'");
    await f.db.query("UPDATE order_requests SET product_snapshot=jsonb_set(product_snapshot,'{unitPriceKobo}','9000000') WHERE id=$1", [o.id]); assert.equal(await price(), null, 'worth more than the limit'); await f.db.query("UPDATE order_requests SET product_snapshot=jsonb_set(product_snapshot,'{unitPriceKobo}','10000') WHERE id=$1", [o.id]);
    // The preview needs no saved phone and prices the area being looked at.
    assert.equal((await C.customerPrice(f.customer.secret, o.id, { zoneId, mode: 'standard' }))?.feeKobo, 550000);
    // Checkout charges it, keeps the courier's cost out of the quote, and ignores a price for another area.
    await f.db.query("INSERT INTO packaging_options(id,name,price_kobo) VALUES('wrap','Gift wrap',50000)");
    const pack = 'wrap', version = async () => (await f.db.query<{ version: number }>('SELECT version FROM order_requests WHERE id=$1', [o.id])).rows[0].version;
    const total = async (live: Awaited<ReturnType<typeof price>>) => { await pay.change(f.customer.secret, o.id, { version: await version(), packagingId: pack }, 'auto-quote', live); return (await pay.summary(f.customer.secret, o.id)).quote!.details as Record<string, unknown>; };
    const q = await total(p); assert.equal(q.deliveryKobo, 550000); assert.equal(q.pricingSource, 'live_courier_price'); assert.ok(!JSON.stringify(q).includes('500000'));
    assert.match((await f.db.query<{ note: string }>("SELECT note FROM operation_audit WHERE action='live_delivery_price'")).rows[0].note, /500000 kobo, customer pays 550000/);
    assert.equal((await total({ ...p!, zoneId: '00000000-0000-4000-8000-000000000000' })).deliveryKobo, 700000);
    const plain = await total(null); assert.equal(plain.deliveryKobo, 700000); assert.equal(plain.pricingSource, 'standard_rates');
  } finally { await x.f.db.close(); }
}));

test('map locations: WhatsApp and Google Maps links and plain numbers, never a place outside Abuja', () => {
  const at = { lat: 9.0765, lng: 7.4683 };
  for (const x of ['9.0765, 7.4683', 'https://maps.google.com/?q=9.0765,7.4683', 'https://www.google.com/maps/search/?api=1&query=9.0765%2C7.4683', 'https://www.google.com/maps/place/Shop/@9.2,7.2,17z/data=!3m1!4b1!4m6!3d9.0765!4d7.4683', 'https://www.google.com/maps/search/9.0765,+7.4683']) assert.deepEqual(parseMapPoint(x), at, x);
  for (const x of ['', 'Wuse 2', 'https://maps.app.goo.gl/abc123', '7.4683, 9.0765', '6.5244, 3.3792']) assert.equal(parseMapPoint(x), null, x);
  assert.equal(fitsArea(at, 'Wuse 2'), true); assert.equal(fitsArea(at, 'Gwagwalada'), false); assert.equal(fitsArea(at, 'Dape'), true);
});

const NINE = (() => { const d = new Date(); d.setUTCHours(9, 0, 0, 0); return d.getTime(); })();
test('automatic delivery: books once, only within what the customer paid, and hands everything else to an admin', () => flags({ ...ON, LOGISTICS_AUTO_DISPATCH: 'true', LOGISTICS_AUTO_DAILY_LIMIT: undefined }, async () => {
  assert.equal(riderHours(Date.UTC(2026, 11, 29, 6, 59)), false); assert.equal(riderHours(Date.UTC(2026, 11, 29, 7, 0)), true); assert.equal(riderHours(Date.UTC(2026, 11, 29, 16, 0)), false);
  const x = await setup();
  try {
    const { f, g } = x, factory: ClientFactory = (a, env) => a === 'gocaby' ? goCabyClient({ vendorId: VENDOR, environment: env, timeoutMs: 50, apiKey: 'key-test-only' }, g.fetcher) : null;
    x.clock.shift = NINE - Date.now();
    const run = () => autoDispatch(f.db, KEY, 'https://fendora.test', factory, x.now);
    const state = async (id: string) => (await f.db.query<{ auto_dispatch: string | null; auto_dispatch_note: string | null; booking_reference: string | null; provider_id: string }>('SELECT auto_dispatch,auto_dispatch_note,booking_reference,provider_id FROM shipments WHERE id=$1', [id])).rows[0];
    const pin = (p: object | null) => f.db.query("INSERT INTO vendor_pickup_areas(vendor_user_id,area,private_point) VALUES($1,'Kubwa',$2) ON CONFLICT(vendor_user_id) DO UPDATE SET private_point=$2", [f.vendor.id, p && seal(p, KEY)]);
    await f.db.query('UPDATE vendor_profiles SET private_details=$2 WHERE user_id=$1', [f.vendor.id, seal({ phone: '+2348099999999', backupPhone: '', pickupAddress: 'Shop 4, Kubwa market' }, KEY)]);
    /** A parcel ready for pickup whose customer paid ₦2,000 for delivery. */
    const parcel = async (plan: Record<string, unknown> = { mapPoint: { lat: 9.0765, lng: 7.4683 } }, paidKobo = 200000) => {
      const s = await x.ready(plan), q = randomUUID();
      await f.db.query('INSERT INTO order_quotes(id,order_id,created_by,order_version,details) VALUES($1,$2,$3,99,$4)', [q, s.orderId, f.customer.id, JSON.stringify({ deliveryKobo: paidKobo })]);
      await f.db.query('UPDATE order_requests SET quote_id=$2,accepted_quote_id=$2 WHERE id=$1', [s.orderId, q]);
      return s;
    };
    await pin({ lat: 9.1555, lng: 7.3311 });
    const a = await parcel();
    // Off, paused or out of hours: nothing is touched.
    process.env.LOGISTICS_AUTO_DISPATCH = ''; assert.equal(await run(), null); process.env.LOGISTICS_AUTO_DISPATCH = 'true';
    assert.equal((await run())!.booked, 0, 'GoCaby still inactive and paused'); await x.goCabyOn();
    x.clock.shift += 10 * 3600000; assert.equal((await run())!.booked, 0, 'evening'); x.clock.shift -= 10 * 3600000;
    process.env.LOGISTICS_AUTO_DAILY_LIMIT = '0'; assert.equal((await run())!.booked, 0, 'daily limit'); delete process.env.LOGISTICS_AUTO_DAILY_LIMIT;
    assert.equal((await state(a.id)).auto_dispatch, null);
    // Two runs at once make one booking.
    await Promise.all([run(), run()]); await run();
    const done = await state(a.id); assert.equal(done.auto_dispatch, 'booked', done.auto_dispatch_note ?? ''); assert.ok(done.booking_reference); assert.equal(done.provider_id, 'gocaby'); assert.equal(g.count('POST', '/create'), 1);
    assert.equal((await f.db.query("SELECT 1 FROM shipment_events WHERE shipment_id=$1 AND event_type='provider_accepted' AND actor_role='system' AND actor_id IS NULL", [a.id])).rows.length, 1);
    // Handed over, nothing booked.
    const refused = async (why: RegExp, s: { id: string }) => { await run(); const r = await state(s.id); assert.equal(r.auto_dispatch, 'needs_admin'); assert.match(r.auto_dispatch_note!, why); assert.equal(r.booking_reference, null); };
    g.price = 2500; await refused(/asks ₦2,500, but the customer paid ₦2,000/, await parcel()); g.price = 1600;
    // No map location from the customer: the middle of the area, and the rider is told to use the address.
    const plain = await parcel({}); await run(); assert.equal((await state(plain.id)).auto_dispatch, 'booked');
    const sent = g.calls.filter(c => c.path === '/shipments/create'); assert.equal(sent.length, 2);
    assert.match(sent[1].body.directionNote, /only the middle of the area: use the written address and call/); assert.doesNotMatch(sent[0].body.directionNote, /middle of the area/);
    assert.match(JSON.stringify(sent[1].body.shipmentLocation), /9\.08.*7\.47/);
    const lost = await parcel({}); await f.db.query("UPDATE delivery_zones SET name='Dape' WHERE id=(SELECT zone_id FROM order_deliveries WHERE order_id=$1)", [lost.orderId]); await refused(/no map point for this area/, lost);
    await refused(/far from the area/, await parcel({ mapPoint: { lat: 8.94, lng: 7.08 } }));
    await pin(null); await refused(/vendor has not saved an exact pickup/, await parcel()); await pin({ lat: 9.1555, lng: 7.3311 });
    assert.equal(g.count('POST', '/create'), 2);
    // A courier that does not answer is asked three times, then handed over.
    const slow = await parcel(); g.down = true;
    assert.equal((await run())!.retried, 1); assert.equal((await run())!.retried, 1); await refused(/Price check failed/, slow); g.down = false;
    // An unclear answer to a booking is never repeated.
    const unclear = await parcel(); g.onCreate = 'timeout_after'; await refused(/Do not book again/, unclear); g.onCreate = null;
    const n = g.count('POST', '/create'); await run(); assert.equal(g.count('POST', '/create'), n);
    // A run that died half-way is not resumed.
    const died = await parcel(); await f.db.query("UPDATE shipments SET auto_dispatch='working',auto_dispatch_at=$2 WHERE id=$1", [died.id, new Date(x.now() - 3600000)]); await refused(/interrupted/, died);
    assert.equal(g.count('POST', '/create'), n);
  } finally { await x.f.db.close(); }
}));

test('automatic delivery: a newly paid order gets one shipment', () => flags({ ...ON, LOGISTICS_AUTO_DISPATCH: 'true' }, async () => {
  const x = await setup();
  try {
    const { f } = x; const o = await f.api.create(f.customer.secret, f.input()); await f.api.change(f.vendor.secret, o.id, { version: 0 }, 'reserve'); await f.seedDelivery(o.id);
    const run = () => autoDispatch(f.db, KEY, 'https://fendora.test', () => null, x.now), count = async () => (await f.db.query('SELECT 1 FROM shipments WHERE order_id=$1', [o.id])).rows.length;
    await run(); assert.equal(await count(), 0, 'not paid');
    await f.db.query("UPDATE order_requests SET total_kobo=10000,accepted_total_kobo=10000,payment_verified=true,state='confirmed',stock_held=false,reservation_expires_at=NULL WHERE id=$1", [o.id]);
    await run(); assert.equal(await count(), 0, 'no verified payment on record');
    await f.db.query("INSERT INTO payment_records(id,order_id,bank_reference,received_kobo,status,verified_by,verified_at,received_by) VALUES($1,$2,'T-1',10000,'verified',$3,now(),$3)", [randomUUID(), o.id, f.admin.id]);
    await Promise.all([run(), run()]); await run(); assert.equal(await count(), 1);
    const s = (await f.db.query<{ state: string; provider_id: string }>('SELECT state,provider_id FROM shipments')).rows[0]; assert.deepEqual([s.state, s.provider_id], ['paid', 'jam-forte']);
    // The vendor's pin: read, kept while it fits, dropped when the area moves away.
    const save = (i: object) => x.L.savePickupArea(f.vendor.secret, i as Record<string, unknown>);
    assert.equal((await save({ area: 'Kubwa', mapLocation: 'https://maps.google.com/?q=9.1555,7.3311' })).hasPoint, true);
    await assert.rejects(save({ area: 'Kubwa', version: 0, mapLocation: 'https://maps.app.goo.gl/x1y2z3' }), { code: 'INVALID_MAP_LOCATION' }); await assert.rejects(save({ area: 'Kubwa', version: 0, mapLocation: '8.94, 7.08' }), { code: 'MAP_LOCATION_TOO_FAR' });
    assert.equal((await save({ area: 'Kubwa Phase 2', version: 0 })).hasPoint, true); assert.equal((await save({ area: 'Gwagwalada', version: 1 })).hasPoint, false);
    assert.ok(!JSON.stringify(await x.L.pickupArea(f.vendor.secret)).includes('9.15'));
  } finally { await x.f.db.close(); }
}));
