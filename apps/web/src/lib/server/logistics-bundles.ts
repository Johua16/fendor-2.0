// Multi-vendor gift bundles ("deliver together"). Off unless LOGISTICS_ENABLED=true AND LOGISTICS_BUNDLES=true.
//
// Fendora has no warehouse, so a bundle is one courier trip that collects from each vendor and drops
// everything with one recipient. Rules:
//  - one customer, 2-5 orders, the same recipient, address, area and delivery mode;
//  - every vendor has confirmed stock (order "reserved") before a combined price is given;
//  - the price is the courier's own multi-stop estimate, or a price the courier confirmed in writing
//    (its reference recorded). Fendora never makes one up;
//  - each order keeps its own payment; the combined fee is split across the orders, and the trip is
//    booked only once every order is paid and every parcel is ready (logistics-api.ts);
//  - vendors never see the recipient (unchanged: they only see their own order);
//  - when combining is impossible or not cheaper, the bundle is split and each order is delivered alone.
import { randomBytes, randomUUID } from 'node:crypto';
import type { Database, Sql } from './database.ts';
import { actor, uuid } from './catalogue.ts';
import { fail, text } from './identity.ts';
import { unseal } from './security.ts';
import { notify, notifyAdmins } from './notifications.ts';
import { createShipment } from './logistics.ts';
import { envClients, type ClientFactory } from './logistics-api.ts';
import { pickupOrder } from '../logistics/areas.ts';
import { allocate, bundlesEnabled, BUNDLE_MAX_ORDERS, BUNDLE_MIN_ORDERS, BUNDLE_STATE_TEXT, combinedWorthIt, recipientKey, type BundleState } from '../logistics/bundles.ts';
import { ProviderCallError } from '../logistics/jamforte.ts';
import type { GoCabyClient } from '../logistics/gocaby.ts';
import { PROVIDER_ADAPTERS, isApiAdapter } from '../logistics/providers.ts';

export { bundlesEnabled };
const naira = (k: number) => `₦${(k / 100).toLocaleString('en-NG')}`;
type Bundle = { id: string; reference: string; customer_id: string; state: BundleState; provider_id: string | null; lead_shipment_id: string | null; quote_source: string | null; quote_reference: string | null; total_kobo: string | null; provider_cost_kobo: string | null; separate_kobo: string | null; duration_minutes: number | null; pickup_order: string[]; quoted_at: Date | null; expires_at: Date | null; closed_reason: string | null; version: number; created_at: Date };
type Member = { order_id: string; share_kobo: string | null; cost_share_kobo: string | null; state: string; payment_verified: boolean; vendor_id: string; customer_id: string; accepted_quote_id: string | null; quantity: number; title: string; business_name: string | null; shipment_id: string | null; shipment_reference: string | null; shipment_state: string | null; shipment_provider: string | null; pickup_point: { lat: number; lng: number; address?: string; contactName?: string; contactPhone?: string } | null; delivery_point: { lat: number; lng: number } | null; origin_area: string | null; destination_zone_id: string | null; zone_id: string | null; private_details: string | null; total_kobo: string | null };
const MEMBERS = `SELECT m.order_id,m.share_kobo,m.cost_share_kobo,o.state,o.payment_verified,o.vendor_id,o.customer_id,o.accepted_quote_id,o.quantity,o.total_kobo,o.product_snapshot->>'title' AS title,
  (SELECT business_name FROM vendor_applications v WHERE v.user_id=o.vendor_id LIMIT 1) AS business_name,
  s.id AS shipment_id,s.reference AS shipment_reference,s.state AS shipment_state,s.provider_id AS shipment_provider,s.pickup_point,s.delivery_point,s.origin_area,s.destination_zone_id,d.zone_id,d.private_details
  FROM delivery_bundle_members m JOIN order_requests o ON o.id=m.order_id LEFT JOIN shipments s ON s.order_id=o.id LEFT JOIN order_deliveries d ON d.order_id=o.id
  WHERE m.bundle_id=$1 AND m.active ORDER BY m.added_at,m.order_id`;

/** What checkout must charge for delivery on an order in a live bundle (null: not in one, or bundles off). */
export async function bundleDelivery(t: Sql, orderId: string, at: number) {
  if (!bundlesEnabled()) return null;
  const b = (await t.query<{ id: string; reference: string; state: BundleState; total_kobo: string | null; expires_at: Date | null; quoted_at: Date | null; share_kobo: string | null; members: string }>(
    `SELECT b.id,b.reference,b.state,b.total_kobo,b.expires_at,b.quoted_at,m.share_kobo,(SELECT count(*) FROM delivery_bundle_members x WHERE x.bundle_id=b.id AND x.active) AS members
     FROM delivery_bundle_members m JOIN delivery_bundles b ON b.id=m.bundle_id WHERE m.order_id=$1 AND m.active AND b.state IN ('awaiting_quote','quoted','booked') FOR SHARE OF b`, [orderId])).rows[0];
  if (!b) return null;
  if (b.state === 'awaiting_quote') fail(409, 'BUNDLE_QUOTE_PENDING', `Fendora is getting one delivery price for your gifts (${b.reference}). You can pay once it is ready; we will let you know.`);
  if (b.state === 'quoted' && (!b.expires_at || new Date(b.expires_at).getTime() <= at)) fail(409, 'BUNDLE_QUOTE_EXPIRED', `The combined delivery price for ${b.reference} has expired. Fendora is checking it again.`);
  return { bundleId: b.id, reference: b.reference, shareKobo: Number(b.share_kobo), totalKobo: Number(b.total_kobo), orders: Number(b.members), quotedAt: new Date(b.quoted_at!).toISOString() };
}
/** Before payment starts: the order's total must be built on the bundle's current price. */
export async function assertBundleQuote(t: Sql, orderId: string, orderQuoteId: string | null, at: number) {
  const b = await bundleDelivery(t, orderId, at);
  if (!b) return false;
  const details = orderQuoteId ? (await t.query<{ details: { bundle?: { id?: string; quotedAt?: string } } }>('SELECT details FROM order_quotes WHERE id=$1', [orderQuoteId])).rows[0]?.details : null;
  if (details?.bundle?.id !== b.bundleId || details.bundle.quotedAt !== b.quotedAt) fail(409, 'BUNDLE_QUOTE_CHANGED', 'The combined delivery price changed. Recalculate and review the new total before paying.');
  return true;
}

export function logisticsBundles(db: Database, key: string, clients: ClientFactory = envClients, now: () => number = Date.now) {
  const on = () => { if (!bundlesEnabled()) fail(404, 'NOT_FOUND', 'Combined delivery is not available.'); };
  const plan = (m: Member) => (m.private_details ? unseal(m.private_details, key) : {}) as { recipientName?: string; phone?: string; address?: string; city?: string; deliveryMode?: string };
  async function load(t: Sql, id: string, lock = false) {
    const b = (await t.query<Bundle>(`SELECT * FROM delivery_bundles WHERE id=$1${lock ? ' FOR UPDATE' : ''}`, [uuid(id)])).rows[0];
    if (!b) fail(404, 'NOT_FOUND', 'Combined delivery not found.');
    return b;
  }
  const members = async (t: Sql, id: string) => (await t.query<Member>(MEMBERS, [id])).rows;
  async function audit(t: Sql, by: string, b: Bundle, action: string, note: string) {
    await t.query('INSERT INTO operation_audit(id,actor_id,subject_id,action,note) VALUES($1,$2,NULL,$3,$4)', [randomUUID(), by, action, `${b.reference}: ${note}`.slice(0, 1000)]);
  }
  async function shipmentEvent(t: Sql, shipmentId: string, by: string | null, type: string, to: string | null, note: string) {
    const s = (await t.query<{ state: string; version: number }>('SELECT state,version FROM shipments WHERE id=$1 FOR UPDATE', [shipmentId])).rows[0];
    await t.query('UPDATE shipments SET state=coalesce($2,state),version=version+1,updated_at=now() WHERE id=$1', [shipmentId, to]);
    await t.query("INSERT INTO shipment_events(id,shipment_id,shipment_version,actor_id,actor_role,event_type,from_state,to_state,note) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)", [randomUUID(), shipmentId, s.version + 1, by, by ? 'admin' : 'system', type, s.state, to ?? s.state, note.slice(0, 1000)]);
  }
  /** Customer view: never shows provider cost, vendor contacts or anything about other customers. */
  function present(b: Bundle, list: Member[], scope: 'customer' | 'admin') {
    const base = {
      id: b.id, reference: b.reference, state: b.state, stateText: BUNDLE_STATE_TEXT[b.state], version: b.version, createdAt: b.created_at,
      deliveryTotalKobo: b.state === 'quoted' || b.state === 'booked' ? Number(b.total_kobo) : null, expiresAt: b.expires_at,
      orders: list.map(m => ({ orderId: m.order_id, title: m.title, vendor: m.business_name, quantity: m.quantity, state: m.state, paid: m.payment_verified, deliveryShareKobo: m.share_kobo === null ? null : Number(m.share_kobo), orderTotalKobo: m.total_kobo === null ? null : Number(m.total_kobo) })),
    };
    if (scope === 'customer') return base;
    return { ...base, customerId: b.customer_id, providerId: b.provider_id, leadShipmentId: b.lead_shipment_id, quoteSource: b.quote_source, quoteReference: b.quote_reference, providerCostKobo: b.provider_cost_kobo === null ? null : Number(b.provider_cost_kobo), separateKobo: b.separate_kobo === null ? null : Number(b.separate_kobo), durationMinutes: b.duration_minutes, quotedAt: b.quoted_at, closedReason: b.closed_reason,
      shipments: list.map(m => ({ orderId: m.order_id, shipmentId: m.shipment_id, reference: m.shipment_reference, state: m.shipment_state, providerId: m.shipment_provider, hasPickupPoint: !!m.pickup_point?.address && !!m.pickup_point.contactPhone, hasDeliveryPoint: !!m.delivery_point, costShareKobo: m.cost_share_kobo === null ? null : Number(m.cost_share_kobo) })) };
  }
  /** Ends a bundle; unpaid orders go back to their own delivery price. */
  /** by=null: the customer closed it (shipment history records it as a system event). */
  async function close(t: Sql, by: string | null, b: Bundle, state: 'split' | 'cancelled', reason: string, customer: string | null = null) {
    const list = await members(t, b.id);
    for (const m of list) {
      if (!m.shipment_id) continue;
      await t.query('UPDATE shipments SET bundle_id=NULL WHERE id=$1', [m.shipment_id]);
      // An unpaid order loses the combined share; a paid one keeps the price it paid (Fendora absorbs any difference).
      if (!m.payment_verified) {
        await t.query('UPDATE shipments SET accepted_quote_id=NULL,provider_accepted_at=NULL,provider_accepted_by=NULL,provider_acceptance_reference=NULL WHERE id=$1 AND state IN (\'awaiting_logistics_acceptance\',\'ready_for_payment\',\'awaiting_logistics_quotation\')', [m.shipment_id]);
        await shipmentEvent(t, m.shipment_id, by, 'bundle_closed', m.shipment_state === 'ready_for_payment' || m.shipment_state === 'awaiting_logistics_acceptance' ? 'awaiting_logistics_quotation' : null, `Combined delivery ${b.reference} ${state === 'split' ? 'split' : 'cancelled'}: ${reason}`);
      } else await shipmentEvent(t, m.shipment_id, by, 'bundle_closed', null, `Combined delivery ${b.reference} ${state}: ${reason}. This paid order keeps its delivery price; deliver it on its own.`);
    }
    await t.query('UPDATE delivery_bundle_members SET active=false WHERE bundle_id=$1', [b.id]);
    await t.query('UPDATE delivery_bundles SET state=$2,closed_reason=$3,version=version+1,updated_at=now() WHERE id=$1', [b.id, state, reason]);
    await audit(t, (by ?? customer)!, b, `logistics_bundle_${state}`, reason);
    const origin = process.env.APP_ORIGIN;
    if (origin) await notify(t, b.customer_id, `bundle-${state}:${b.id}`, 'Your gifts will be delivered separately', `Fendora could not deliver ${b.reference} in one trip. Each gift now has its own delivery price; open each order to check out.`, key, origin, true, '/orders');
  }

  return {
    /** Customer: ask for these orders to travel together. */
    async create(secret: string | undefined, input: Record<string, unknown>) {
      on();
      const ids = Array.isArray(input.orderIds) ? [...new Set(input.orderIds.map(uuid))] : [];
      if (ids.length < BUNDLE_MIN_ORDERS || ids.length > BUNDLE_MAX_ORDERS) fail(400, 'INVALID_INPUT', `Choose ${BUNDLE_MIN_ORDERS} to ${BUNDLE_MAX_ORDERS} orders.`);
      return db.transaction(async t => {
        const by = await actor(t, secret, 'customer');
        await t.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [by]);
        const rows = (await t.query<{ id: string; customer_id: string; state: string; payment_verified: boolean; accepted_quote_id: string | null; zone_id: string | null; private_details: string | null }>(
          'SELECT o.id,o.customer_id,o.state,o.payment_verified,o.accepted_quote_id,d.zone_id,d.private_details FROM order_requests o LEFT JOIN order_deliveries d ON d.order_id=o.id WHERE o.id = ANY($1) ORDER BY o.created_at FOR UPDATE OF o', [ids])).rows;
        if (rows.length !== ids.length || rows.some(r => r.customer_id !== by)) fail(404, 'NOT_FOUND', 'Order not found.');
        for (const r of rows) {
          if (!['checking_availability', 'reserved'].includes(r.state) || r.payment_verified || r.accepted_quote_id) fail(409, 'ORDER_NOT_BUNDLEABLE', 'Only unpaid orders that have not been checked out can be delivered together.');
          if ((await t.query("SELECT 1 FROM payment_attempts WHERE order_id=$1 AND status IN ('initializing','pending')", [r.id])).rows.length) fail(409, 'PAYMENT_PENDING', 'One of these orders has a payment in progress.');
          if ((await t.query('SELECT 1 FROM delivery_bundle_members WHERE order_id=$1 AND active', [r.id])).rows.length) fail(409, 'ALREADY_BUNDLED', 'One of these orders is already in a combined delivery.');
        }
        // If delivery details are saved, they must match. Missing ones are checked again before pricing.
        const keys = new Set(rows.filter(r => r.private_details && r.zone_id).map(r => recipientKey(r.zone_id!, unseal(r.private_details!, key) as never)));
        if (keys.has(null) || keys.size > 1) fail(409, 'DIFFERENT_RECIPIENTS', 'These gifts go to different recipients or addresses. Only gifts for one person at one address can travel together.');
        const id = randomUUID(), reference = `FDB-${randomBytes(4).toString('hex').toUpperCase()}`;
        await t.query('INSERT INTO delivery_bundles(id,reference,customer_id) VALUES($1,$2,$3)', [id, reference, by]);
        for (const r of rows) {
          await t.query('INSERT INTO delivery_bundle_members(bundle_id,order_id) VALUES($1,$2)', [id, r.id]);
          await t.query('UPDATE shipments SET bundle_id=$2 WHERE order_id=$1', [r.id, id]);
        }
        const origin = process.env.APP_ORIGIN;
        if (origin) await notifyAdmins(t, `bundle-new:${id}`, 'Combined delivery requested', `A customer asked for ${rows.length} gifts to travel together (${reference}). Get one courier price in Logistics > Combined deliveries.`, key, origin, '/admin/logistics');
        const b = await load(t, id);
        return present(b, await members(t, id), 'customer');
      });
    },
    async mine(secret: string | undefined) {
      on();
      return db.transaction(async t => {
        const by = await actor(t, secret, 'customer');
        const list = (await t.query<Bundle>("SELECT * FROM delivery_bundles WHERE customer_id=$1 ORDER BY created_at DESC LIMIT 20", [by])).rows;
        const out = [];
        for (const b of list) out.push(present(b, await members(t, b.id), 'customer'));
        return { bundles: out };
      });
    },
    async detail(secret: string | undefined, id: string, scope: 'customer' | 'admin') {
      on();
      return db.transaction(async t => {
        const by = await actor(t, secret, scope), b = await load(t, id);
        if (scope === 'customer' && b.customer_id !== by) fail(404, 'NOT_FOUND', 'Combined delivery not found.');
        // A closed bundle shows its last members to the customer.
        const list = b.state === 'split' || b.state === 'cancelled' ? (await t.query<Member>(MEMBERS.replace('AND m.active', ''), [b.id])).rows : await members(t, b.id);
        return present(b, list, scope);
      });
    },
    /** Customer: deliver separately instead (only before any order is paid). */
    async leave(secret: string | undefined, id: string) {
      on();
      return db.transaction(async t => {
        const by = await actor(t, secret, 'customer'), b = await load(t, id, true);
        if (b.customer_id !== by) fail(404, 'NOT_FOUND', 'Combined delivery not found.');
        if (!['awaiting_quote', 'quoted'].includes(b.state)) fail(409, 'INVALID_STATE', 'This combined delivery can no longer be changed.');
        if ((await members(t, b.id)).some(m => m.payment_verified)) fail(409, 'MEMBER_PAID', 'A gift in this delivery is already paid. Contact Fendora support to change it.');
        await close(t, null, b, 'cancelled', 'Customer chose separate deliveries.', by);
        return present(await load(t, id), [], 'customer');
      });
    },
    async list(secret: string | undefined, query: URLSearchParams) {
      on();
      const state = query.get('state');
      return db.transaction(async t => {
        await actor(t, secret, 'admin');
        const rows = (await t.query<Bundle>(`SELECT * FROM delivery_bundles ${state ? 'WHERE state=$1' : "WHERE state IN ('awaiting_quote','quoted','booked')"} ORDER BY updated_at DESC LIMIT 50`, state ? [state] : [])).rows;
        const out = [];
        for (const b of rows) out.push(present(b, await members(t, b.id), 'admin'));
        return { bundles: out };
      });
    },
    /**
     * Admin: one price for the whole trip.
     *  mode "estimate": the courier's own multi-stop estimate (GoCaby), compared with separate trips.
     *  mode "confirmed": a price the courier gave in writing for this trip (e.g. JAM-Forte by WhatsApp),
     *  with its reference. Then each order is quoted its share and the customer can check out.
     */
    async quote(secret: string | undefined, id: string, input: Record<string, unknown>) {
      on();
      const providerId = text(input.providerId, 'courier', 2, 40), mode = input.mode === 'confirmed' ? 'confirmed' : input.mode === 'estimate' ? 'estimate' : fail(400, 'INVALID_INPUT', 'Choose estimate or confirmed.');
      const hours = input.validHours === undefined ? 24 : Number(input.validHours);
      if (!Number.isInteger(hours) || hours < 1 || hours > 72) fail(400, 'INVALID_INPUT', 'The price can be held for 1 to 72 hours.');
      // 1. Check everything and make sure each order has a shipment with this courier.
      const prep = await db.transaction(async t => {
        const by = await actor(t, secret, 'admin'), b = await load(t, id, true);
        if (input.version !== b.version) fail(409, 'STALE_VERSION', 'Reload and try again.');
        if (!['awaiting_quote', 'quoted'].includes(b.state)) fail(409, 'INVALID_STATE', 'This combined delivery can no longer be priced.');
        const p = (await t.query<{ id: string; active: boolean; adapter: string | null; environment: 'sandbox' | 'live' | null }>('SELECT p.id,p.active,a.adapter,a.environment FROM logistics_providers p LEFT JOIN logistics_provider_api a ON a.provider_id=p.id WHERE p.id=$1', [providerId])).rows[0];
        if (!p) fail(404, 'NOT_FOUND', 'Courier not found.');
        if (!p.active) fail(409, 'PROVIDER_INACTIVE', 'This courier is not active.');
        let list = await members(t, b.id);
        if (list.length < BUNDLE_MIN_ORDERS) fail(409, 'TOO_FEW_ORDERS', 'Fewer than two orders are left. Split this delivery.');
        for (const m of list) {
          if (by === m.customer_id || by === m.vendor_id) fail(403, 'SELF_REVIEW', 'Another operator must handle this order.');
          if (m.payment_verified) fail(409, 'MEMBER_PAID', 'An order here is already paid on the current price. Keep that price or split the delivery.');
          if (!['reserved', 'awaiting_payment'].includes(m.state)) fail(409, 'STOCK_NOT_CONFIRMED', `Waiting for ${m.business_name ?? 'a vendor'} to confirm stock for “${m.title}”.`);
          if (!m.private_details || !m.zone_id) fail(409, 'DELIVERY_REQUIRED', `The customer has not saved delivery details on “${m.title}” yet.`);
          if (m.shipment_id && m.shipment_provider !== providerId) fail(409, 'PROVIDER_MISMATCH', `${m.shipment_reference} uses another courier. Choose the same courier for every parcel first.`);
        }
        const keys = new Set(list.map(m => recipientKey(m.zone_id!, plan(m))));
        if (keys.has(null) || keys.size > 1) fail(409, 'DIFFERENT_RECIPIENTS', 'The delivery details differ between these orders. Ask the customer to use the same recipient and address, or split.');
        for (const m of list) if (!m.shipment_id) {
          const sid = await createShipment(t, { id: m.order_id, state: m.state, payment_verified: m.payment_verified, customer_id: m.customer_id, vendor_id: m.vendor_id }, providerId, by, 'admin', `Opened for combined delivery ${b.reference}.`, key);
          await t.query('UPDATE shipments SET bundle_id=$2 WHERE id=$1', [sid, b.id]);
        }
        list = await members(t, b.id);
        return { by, b, list, p };
      });
      const { by, b, p } = prep; let list = prep.list;
      // 2. The price.
      let cost: number, separate: number | null = null, duration: number | null = null, source: 'provider_estimate' | 'provider_confirmed', reference: string, order = list.map((_, i) => i);
      if (mode === 'estimate') {
        if (!p.adapter || !isApiAdapter(p.adapter) || !PROVIDER_ADAPTERS[p.adapter].multiStopEstimate || !PROVIDER_ADAPTERS[p.adapter].multiStopBooking || !p.environment) fail(409, 'MULTI_STOP_UNAVAILABLE', 'This courier has no multi-stop price API. Ask them for a written price and use “confirmed”.');
        const missing = list.find(m => !m.pickup_point || !m.delivery_point);
        if (missing) fail(409, 'ROUTE_POINTS_REQUIRED', `Record the pickup and delivery points on ${missing.shipment_reference} first.`);
        const c = clients(p.adapter, p.environment) as GoCabyClient | null;
        if (!c || !('estimate' in c)) fail(503, 'PROVIDER_CREDENTIALS_MISSING', 'No credentials are configured for this courier.');
        const pickups = list.map(m => ({ lat: m.pickup_point!.lat, lng: m.pickup_point!.lng, name: m.pickup_point!.address ?? m.origin_area ?? 'Pickup, Abuja' })), drop = { ...list[0].delivery_point!, name: 'Delivery, Abuja' };
        order = pickupOrder(pickups, drop);
        try {
          const [combined, ...legs] = await Promise.all([c.estimate(pickups[order[0]], drop, order.slice(1).map(i => pickups[i])), ...pickups.map(x => c.estimate(x, drop))]);
          if (combined.feeKobo === null) fail(409, 'ROUTE_UNAVAILABLE', 'The courier gave no price for the combined trip.');
          cost = combined.feeKobo; duration = combined.durationMinutes;
          separate = legs.every(l => l.feeKobo !== null) ? legs.reduce((n, l) => n + l.feeKobo!, 0) : null;
        } catch (e) { if (e instanceof ProviderCallError) fail(502, e.code, e.message); throw e; }
        if (!combinedWorthIt(cost, separate) && input.allowHigher !== true) fail(409, 'COMBINED_NOT_CHEAPER', `One trip costs ${naira(cost)}, separate trips ${naira(separate!)}. Split the delivery, or confirm to use the combined trip anyway.`);
        source = 'provider_estimate'; reference = `${p.environment} multi-stop estimate`;
      } else {
        cost = Number(input.providerCostKobo);
        if (!Number.isSafeInteger(cost) || cost <= 0) fail(400, 'INVALID_INPUT', 'Enter the courier’s confirmed price in kobo.');
        reference = text(input.providerReference, 'the courier’s confirmation reference', 3, 120);
        source = 'provider_confirmed';
      }
      const total = input.totalKobo === undefined ? cost : Number(input.totalKobo);
      if (!Number.isSafeInteger(total) || total < 0) fail(400, 'INVALID_INPUT', 'Check the customer delivery total.');
      if (total < cost && typeof input.note !== 'string') fail(400, 'REASON_REQUIRED', 'Charging less than the courier costs needs a note.');
      // 3. Save: one accepted shipment quote per order (its share), so dispatch rules and margin reports work unchanged.
      return db.transaction(async t => {
        const again = await load(t, id, true);
        if (again.version !== b.version) fail(409, 'STALE_VERSION', 'Reload and try again.');
        list = await members(t, b.id);
        if (list.length !== prep.list.length || list.some(m => m.payment_verified || !m.shipment_id)) fail(409, 'STALE_VERSION', 'The orders changed. Reload and try again.');
        const ordered = order.map(i => list[i]), shares = allocate(total, ordered.length), costs = allocate(cost, ordered.length);
        const expires = new Date(now() + hours * 3600000);
        const terms = (await t.query<{ version: number }>('SELECT version FROM logistics_provider_terms WHERE provider_id=$1 ORDER BY version DESC LIMIT 1', [providerId])).rows[0];
        if (!terms) fail(409, 'TERMS_REQUIRED', 'Publish terms for this courier first.');
        for (let i = 0; i < ordered.length; i++) {
          const m = ordered[i], qid = randomUUID();
          const zone = m.destination_zone_id ?? m.zone_id;
          await t.query('INSERT INTO shipment_quotes(id,shipment_id,provider_id,terms_version,zone_code,origin_area,destination_zone_id,breakdown,total_kobo,provider_cost_kobo,expires_at,created_by) VALUES($1,$2,$3,$4,NULL,$5,$6,$7,$8,$9,$10,$11)',
            [qid, m.shipment_id, providerId, terms.version, m.origin_area ?? 'Combined pickup', zone, JSON.stringify({ bundleId: b.id, bundleReference: b.reference, bundleTotalKobo: total, bundleProviderCostKobo: cost, share: `${i + 1} of ${ordered.length}`, source, providerReference: reference }), shares[i], costs[i], expires, by]);
          await t.query('UPDATE shipments SET accepted_quote_id=$2,provider_accepted_at=now(),provider_accepted_by=$3,provider_acceptance_reference=$4 WHERE id=$1', [m.shipment_id, qid, by, `${b.reference}: ${reference}`.slice(0, 200)]);
          const move = ['awaiting_logistics_quotation', 'awaiting_logistics_acceptance', 'ready_for_payment', 'awaiting_vendor_confirmation'].includes(m.shipment_state ?? '') ? 'ready_for_payment' : null;
          await shipmentEvent(t, m.shipment_id!, by, 'bundle_quoted', move, `Combined delivery ${b.reference}: ${naira(shares[i])} of ${naira(total)} (${source === 'provider_estimate' ? 'courier estimate' : `confirmed by the courier, ${reference}`}).`);
          await t.query('UPDATE delivery_bundle_members SET share_kobo=$3,cost_share_kobo=$4 WHERE bundle_id=$1 AND order_id=$2', [b.id, m.order_id, shares[i], costs[i]]);
        }
        await t.query(`UPDATE delivery_bundles SET state='quoted',provider_id=$2,lead_shipment_id=$3,quote_source=$4,quote_reference=$5,total_kobo=$6,provider_cost_kobo=$7,separate_kobo=$8,duration_minutes=$9,pickup_order=$10,quoted_by=$11,quoted_at=$12,expires_at=$13,version=version+1,updated_at=now() WHERE id=$1`,
          [b.id, providerId, ordered[0].shipment_id, source, reference, total, cost, separate, duration, JSON.stringify(ordered.map(m => m.shipment_id)), by, new Date(now()), expires]);
        await audit(t, by, b, 'logistics_bundle_quoted', `${providerId} ${naira(total)} (cost ${naira(cost)}${separate !== null ? `, separate ${naira(separate)}` : ''}), ${source}`);
        const origin = process.env.APP_ORIGIN;
        if (origin) await notify(t, b.customer_id, `bundle-quoted:${b.id}:${now()}`, 'One delivery price for your gifts', `Delivering your ${ordered.length} gifts together costs ${naira(total)} in all. Open each order to check out; the price is held until ${expires.toUTCString()}.`, key, origin, true, `/orders/bundles/${b.id}`);
        return present(await load(t, id), await members(t, b.id), 'admin');
      });
    },
    /** Admin: fall back to separate deliveries (not after the combined trip is booked). */
    async split(secret: string | undefined, id: string, input: Record<string, unknown>) {
      on();
      const reason = text(input.reason, 'reason', 10, 500);
      return db.transaction(async t => {
        const by = await actor(t, secret, 'admin'), b = await load(t, id, true);
        if (input.version !== b.version) fail(409, 'STALE_VERSION', 'Reload and try again.');
        if (b.state === 'booked') fail(409, 'BUNDLE_BOOKED', 'The combined trip is booked. Cancel that booking first.');
        if (!['awaiting_quote', 'quoted'].includes(b.state)) fail(409, 'INVALID_STATE', 'This combined delivery is already closed.');
        await close(t, by, b, 'split', reason);
        return present(await load(t, id), [], 'admin');
      });
    },
  };
}
