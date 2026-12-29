// Choosing a courier: compares every configured provider for one shipment, records the
// recommendation and the administrator's choice, and compares combined pickup routes.
// Read-only at the couriers: nothing here books, cancels or prices anything for a customer.
import { randomUUID } from 'node:crypto';
import type { Database, Sql } from './database.ts';
import { actor, columns, present as presentProduct, publicGate, uuid, type Row } from './catalogue.ts';
import { fail, text } from './identity.ts';
import { unseal } from './security.ts';
import { logistics, logisticsEnabled, operator, SYSTEM, type Operator } from './logistics.ts';
import { apiBookingsEnabled, envClients, type ClientFactory } from './logistics-api.ts';
import { areaCentre, distanceKm, pickupOrder, routeKey, type LatLng } from '../logistics/areas.ts';
import { customerDeliveryKobo } from '../logistics/customer-price.ts';
import { compareOffers, type Offer, type RankedOffer } from '../logistics/compare.ts';
import { nigerianPhone, type GoCabyClient } from '../logistics/gocaby.ts';
import { ProviderCallError } from '../logistics/jamforte.ts';
import { parseZones, zoneForArea } from '../logistics/pricing.ts';
import { PROVIDER_ADAPTERS, isApiAdapter, readinessMissing, readinessUnconfirmed, type Readiness } from '../logistics/providers.ts';
import { classifyParcel, HIGH_VALUE_REASON } from '../logistics/risk.ts';
import { parseTerms } from '../logistics/terms.ts';

/** A choice made on prices older than this must be compared again. */
export const COMPARISON_VALID_MINUTES = 30;
const CHOOSABLE = ['awaiting_vendor_confirmation', 'awaiting_logistics_quotation', 'awaiting_logistics_acceptance', 'ready_for_payment', 'paid', 'preparing_parcel', 'ready_for_pickup'];
type Point = LatLng & { address?: string };
type ShipmentFacts = { id: string; order_id: string; provider_id: string; reference: string; state: string; version: number; delivery_mode: string; origin_area: string | null; destination_zone_id: string | null; zone_name: string | null; declared_value_kobo: string | null; weight_grams: number | null; length_mm: number | null; width_mm: number | null; height_mm: number | null; categories: string[]; pickup_point: Point | null; delivery_point: Point | null; private_details: string | null; customer_id: string };
type ProviderRow = { id: string; name: string; active: boolean; terms: unknown; zones: unknown; adapter: string | null; environment: 'sandbox' | 'live' | null; bookings_paused: boolean | null; dispatch_suspended: boolean | null; billing_mode: string | null; readiness: Readiness | null; verified: string; failed: string; incidents: string };
type Plan = { recipientName?: string; phone?: string; address?: string; senderPhone?: string; contactBeforeArrival?: string };
const FACTS = `SELECT s.*,z.name AS zone_name,d.private_details,o.customer_id FROM shipments s JOIN order_requests o ON o.id=s.order_id LEFT JOIN order_deliveries d ON d.order_id=s.order_id LEFT JOIN delivery_zones z ON z.id=coalesce(s.destination_zone_id,d.zone_id)`;
const naira = (k: number) => `₦${(k / 100).toLocaleString('en-NG')}`;

/** Automatic delivery prices for customers, from the courier's live estimate. Off unless LOGISTICS_LIVE_PRICES=true. */
export const livePricesEnabled = () => logisticsEnabled() && process.env.LOGISTICS_LIVE_PRICES === 'true';
/** The customer is waiting on the page: after this the fixed area price is used. */
const CUSTOMER_PRICE_TIMEOUT_MS = 6000;
export type CustomerPrice = { zoneId: string; feeKobo: number; courierKobo: number; provider: string };

export function logisticsCompare(db: Database, key: string, clients: ClientFactory = envClients, now: () => number = Date.now) {
  const plan = (s: { private_details: string | null }) => (s.private_details ? unseal(s.private_details, key) : {}) as Plan;
  async function providers(t: Sql) {
    return (await t.query<ProviderRow>(`SELECT p.id,p.name,p.active,tm.terms,r.zones,a.adapter,a.environment,a.bookings_paused,a.dispatch_suspended,a.billing_mode,a.readiness,
        (SELECT count(*) FROM shipments s WHERE s.provider_id=p.id AND s.state='delivery_verified') AS verified,
        (SELECT count(DISTINCT e.shipment_id) FROM shipment_events e JOIN shipments s ON s.id=e.shipment_id WHERE s.provider_id=p.id AND e.to_state='delivery_failed') AS failed,
        (SELECT count(DISTINCT i.shipment_id) FROM logistics_incidents i JOIN shipments s ON s.id=i.shipment_id WHERE s.provider_id=p.id) AS incidents
      FROM logistics_providers p LEFT JOIN logistics_provider_api a ON a.provider_id=p.id
      LEFT JOIN LATERAL (SELECT terms FROM logistics_provider_terms WHERE provider_id=p.id ORDER BY version DESC LIMIT 1) tm ON true
      LEFT JOIN logistics_rate_cards r ON r.provider_id=p.id AND r.status='active' ORDER BY p.id`)).rows;
  }
  /** Checked coordinates when recorded, else the middle of the area (indicative). */
  function route(s: ShipmentFacts) {
    const from = s.pickup_point ?? areaCentre(s.origin_area), to = s.delivery_point ?? areaCentre(s.zone_name);
    return from && to ? { from, to, approximate: !s.pickup_point || !s.delivery_point } : null;
  }
  async function offer(p: ProviderRow, s: ShipmentFacts, ratePrice: { feeKobo: number } | null): Promise<Offer> {
    const caps = isApiAdapter(p.adapter) ? PROVIDER_ADAPTERS[p.adapter] : null, live = caps?.pricing === 'live', path = route(s);
    const o: Offer = { providerId: p.id, name: p.name, costKobo: null, costSource: 'none', approximate: false, routeKey: path && !path.approximate ? routeKey(path.from, path.to) : null, durationMinutes: null, distanceKm: path ? Math.round(distanceKm(path.from, path.to) * 10) / 10 : null, blockers: [], warnings: [],
      record: { verified: Number(p.verified), failed: Number(p.failed), incidents: Number(p.incidents) }, billingReady: false, booking: 'manual' };
    if (!p.active) o.blockers.push('Not switched on in Providers & pricing');
    if (p.dispatch_suspended) o.blockers.push('The courier has suspended dispatch (overdue invoice)');
    if (p.terms) {
      const terms = parseTerms(p.terms), categories = s.categories;
      const risk = classifyParcel({ declaredValueKobo: s.declared_value_kobo === null ? null : Number(s.declared_value_kobo), weightGrams: s.weight_grams, dimensionsMm: s.length_mm && s.width_mm && s.height_mm ? [s.length_mm, s.width_mm, s.height_mm] : null, categories }, terms);
      if (risk.riskClass === 'blocked') o.blockers.push(...risk.reasons);
      else for (const r of risk.reasons) (r === 'Weight above the standard limit' || r === 'Dimensions above the standard limit' ? o.blockers : o.warnings).push(r);
    } else o.blockers.push('No terms published');
    if (live) {
      const missing = readinessMissing(p.readiness ?? {}), unconfirmed = readinessUnconfirmed(p.readiness ?? {}), pl = plan(s);
      o.billingReady = !unconfirmed.includes('billing');
      if (p.environment === 'sandbox') o.warnings.push('Sandbox price, not a real one');
      if (missing.length && p.environment === 'live') o.blockers.push('Live checks not finished in Providers & pricing');
      if (unconfirmed.includes('coverage')) o.warnings.push('Abuja coverage not confirmed by the courier');
      if (!o.billingReady) o.warnings.push('Billing not agreed yet');
      if (s.delivery_mode === 'surprise' && unconfirmed.includes('recipient_messages')) o.blockers.push('Surprise gift: the courier has not confirmed what it sends to the receiver');
      const call = s.delivery_mode === 'surprise' || (pl.contactBeforeArrival === 'sender' && pl.senderPhone) ? pl.senderPhone : pl.phone ?? pl.senderPhone;
      if (s.private_details && !nigerianPhone(call)) o.blockers.push('Needs a Nigerian number for the rider to call');
      const c = isApiAdapter(p.adapter) && p.environment ? clients(p.adapter, p.environment) : null;
      if (!c) o.blockers.push('No API credentials configured');
      else if (!path) o.warnings.push('Set the pickup area and delivery area to get a price');
      else try {
        const e = await (c as GoCabyClient).estimate({ name: s.origin_area ?? 'Pickup, Abuja', ...path.from }, { name: s.zone_name ?? 'Delivery, Abuja', ...path.to }, [], false);
        if (e.feeKobo === null) o.blockers.push('The courier has no service for this route');
        else Object.assign(o, { costKobo: e.feeKobo, costSource: 'live_estimate', approximate: path.approximate, durationMinutes: e.durationMinutes });
      } catch (e) { o.blockers.push(`Price check failed (${e instanceof ProviderCallError ? e.code : 'ERROR'})`); }
    } else {
      // Manual billing by invoice, unless the account check says otherwise.
      o.billingReady = p.active;
      if (ratePrice) Object.assign(o, { costKobo: ratePrice.feeKobo, costSource: 'rate_card' });
    }
    if (caps?.apiBooking && isApiAdapter(p.adapter) && apiBookingsEnabled(p.adapter) && !p.bookings_paused) o.booking = 'api';
    else if (live) o.blockers.push('New bookings are switched off or paused');
    return o;
  }
  async function ratePrice(t: Sql, p: ProviderRow, s: ShipmentFacts) {
    if (!p.zones) return null;
    const zones = parseZones(p.zones);
    const override = s.origin_area ? (await t.query<{ fee_kobo: string }>("SELECT o.fee_kobo FROM logistics_route_overrides o JOIN logistics_rate_cards r ON r.id=o.rate_card_id WHERE r.provider_id=$1 AND r.status='active' AND o.active AND lower(o.origin_area)=lower($2) AND o.destination_zone_id=$3", [p.id, s.origin_area, s.destination_zone_id])).rows[0] : undefined;
    if (override) return { feeKobo: Number(override.fee_kobo) };
    const mapped = (await t.query<{ zone_code: string }>('SELECT zone_code FROM logistics_zone_areas WHERE provider_id=$1 AND delivery_zone_id=$2', [p.id, s.destination_zone_id])).rows[0];
    const code = mapped?.zone_code ?? zoneForArea(zones, s.zone_name), zone = zones.find(z => z.code === code);
    return zone ? { feeKobo: zone.feeKobo } : null;
  }
  async function facts(t: Sql, id: string) {
    const s = (await t.query<ShipmentFacts>(`${FACTS} WHERE s.id=$1`, [uuid(id)])).rows[0];
    if (!s) fail(404, 'NOT_FOUND', 'Shipment not found.');
    return s;
  }
  type Saved = { id: string; offers: RankedOffer[]; recommended_provider_id: string | null; created_at: Date; selected_provider_id: string | null; selected_at: Date | null; selection_reason: string | null };
  const present = (c: Saved, reasons: string[] = []) => ({ id: c.id, offers: c.offers, recommendedProviderId: c.recommended_provider_id, reasons: reasons.length ? reasons : compareOffers(c.offers).reasons, createdAt: c.created_at,
    expired: new Date(c.created_at).getTime() + COMPARISON_VALID_MINUTES * 60000 < now(), selectedProviderId: c.selected_provider_id, selectedAt: c.selected_at, selectionReason: c.selection_reason });

  return {
    /**
     * The delivery price a customer pays, worked out from the vendor's area to the recipient's area.
     * Returns null whenever the courier could not take or price this trip (switched off, paused, no map
     * point, value above its limit, surprise, slow answer): the caller then uses the fixed area price, so
     * a courier problem never stops a checkout. Read-only at the courier; books nothing.
     */
    async customerPrice(secret: string | undefined, orderId: string, preview?: { zoneId: string; mode?: string }): Promise<CustomerPrice | null> {
      const found = await db.transaction(async t => {
        const by = await actor(t, secret, 'customer');
        const o = (await t.query<{ customer_id: string; state: string; quantity: number; product_snapshot: { unitPriceKobo?: number }; area: string | null; zone_id: string | null; private_details: string | null }>(`SELECT o.customer_id,o.state,o.quantity,o.product_snapshot,a.area,d.zone_id,d.private_details
          FROM order_requests o LEFT JOIN vendor_pickup_areas a ON a.vendor_user_id=o.vendor_id LEFT JOIN order_deliveries d ON d.order_id=o.id WHERE o.id=$1`, [uuid(orderId)])).rows[0];
        if (!o || o.customer_id !== by) fail(404, 'NOT_FOUND', 'Order not found.');
        if (!livePricesEnabled() || !['checking_availability', 'reserved'].includes(o.state)) return null;
        const zoneId = preview ? uuid(preview.zoneId) : o.zone_id;
        const zone = zoneId ? (await t.query<{ name: string }>('SELECT name FROM delivery_zones WHERE id=$1 AND active', [zoneId])).rows[0] : undefined;
        const p = (await providers(t)).find(x => x.adapter === 'gocaby');
        return zoneId && zone && p ? { o, zoneId, zone, p } : null;
      });
      if (!found) return null;
      const { o, zoneId, zone, p } = found, from = areaCentre(o.area), to = areaCentre(zone.name);
      // Sandbox prices are not real. Within one area the two map points are the same, so there is no trip to price.
      if (p.environment !== 'live' && process.env.PUBLIC_CHECKOUT_ENABLED === 'true') return null;
      if (!from || !to || routeKey(from, from) === routeKey(from, to)) return null;
      const mode = preview ? preview.mode : (plan(o) as { deliveryMode?: string }).deliveryMode, unit = o.product_snapshot?.unitPriceKobo;
      const facts = { delivery_mode: mode ?? 'standard', origin_area: o.area, destination_zone_id: zoneId, zone_name: zone.name, declared_value_kobo: typeof unit === 'number' ? String(unit * o.quantity) : null,
        weight_grams: null, length_mm: null, width_mm: null, height_mm: null, categories: [], pickup_point: null, delivery_point: null, private_details: preview ? null : o.private_details } as unknown as ShipmentFacts;
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const result = await Promise.race([offer(p, facts, null), new Promise<null>(done => { timer = setTimeout(() => done(null), CUSTOMER_PRICE_TIMEOUT_MS); })]);
        if (!result || result.blockers.length || result.costSource !== 'live_estimate' || !result.costKobo || result.costKobo < 0) return null;
        // Above the courier's standard value an admin must get its agreement first, so its price is not promised.
        if (result.warnings.includes(HIGH_VALUE_REASON)) return null;
        return { zoneId, feeKobo: customerDeliveryKobo(result.costKobo), courierKobo: result.costKobo, provider: p.name };
      } catch { return null; }
      finally { clearTimeout(timer); }
    },
    /** Asks every configured courier for its price on this shipment and saves the comparison. */
    async compare(secret: Operator, shipmentId: string) {
      const { by, s, list } = await db.transaction(async t => {
        const by = await operator(t, secret), s = await facts(t, shipmentId), rows = await providers(t);
        if (!CHOOSABLE.includes(s.state)) fail(409, 'INVALID_STATE', 'A courier can only be chosen before a rider is assigned.');
        // Providers with neither a rate card nor an API (for example Fendora's own, not set up) are left out.
        const list = [];
        for (const p of rows) if (p.active || p.zones || (isApiAdapter(p.adapter) && PROVIDER_ADAPTERS[p.adapter].apiQuote)) list.push({ p, price: await ratePrice(t, p, s) });
        return { by, s, list };
      });
      const result = compareOffers(await Promise.all(list.map(x => offer(x.p, s, x.price)))), id = randomUUID(), at = new Date(now());
      await db.query('INSERT INTO shipment_provider_comparisons(id,shipment_id,offers,recommended_provider_id,created_by,created_at) VALUES($1,$2,$3,$4,$5,$6)', [id, s.id, JSON.stringify(result.offers), result.recommendedProviderId, by, at]);
      return present({ id, offers: result.offers, recommended_provider_id: result.recommendedProviderId, created_at: at, selected_provider_id: null, selected_at: null, selection_reason: null }, result.reasons);
    },
    async latest(secret: string | undefined, shipmentId: string) {
      await db.transaction(t => actor(t, secret, 'admin'));
      const c = (await db.query<Saved>('SELECT * FROM shipment_provider_comparisons WHERE shipment_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1', [uuid(shipmentId)])).rows[0];
      return { comparison: c ? present(c) : null };
    },
    /**
     * The administrator's choice. Taking the recommendation needs no reason; overriding it does. If the
     * courier changes, the usual reassignment rules apply (no open booking, no rider, fresh quote).
     */
    async select(secret: Operator, comparisonId: string, input: Record<string, unknown>) {
      const providerId = text(input.providerId, 'provider', 2, 40);
      const c = await db.transaction(async t => { await operator(t, secret); return (await t.query<Saved & { shipment_id: string }>('SELECT * FROM shipment_provider_comparisons WHERE id=$1', [uuid(comparisonId)])).rows[0]; });
      if (!c) fail(404, 'NOT_FOUND', 'Comparison not found.');
      if (c.selected_provider_id) fail(409, 'ALREADY_SELECTED', 'A courier was already chosen from this comparison. Compare again to change it.');
      if (present(c).expired) fail(409, 'COMPARISON_EXPIRED', 'These prices are old. Compare again first.');
      const chosen = c.offers.find(o => o.providerId === providerId);
      if (!chosen?.eligible) fail(409, 'PROVIDER_INELIGIBLE', chosen ? `${chosen.name} cannot take this parcel: ${chosen.blockers.join('; ')}.` : 'That courier was not compared.');
      const override = providerId !== c.recommended_provider_id, reason = override ? text(input.reason, 'reason for overriding the recommendation', 10, 500) : null;
      const s = await db.transaction(t => facts(t, c.shipment_id));
      if (input.version !== s.version) fail(409, 'STALE_VERSION', 'Reload and try again.');
      if (!CHOOSABLE.includes(s.state)) fail(409, 'INVALID_STATE', 'A courier can only be chosen before a rider is assigned.');
      const why = `${override ? `${secret === SYSTEM ? 'Override' : 'Admin override'}: ${reason}` : 'Recommended courier'} (${chosen.costKobo === null ? 'no price' : naira(chosen.costKobo)}).`;
      if (s.provider_id !== providerId) await logistics(db, key, now).reassignProvider(secret, s.id, { version: s.version, providerId, reason: why });
      return db.transaction(async t => {
        const by = await operator(t, secret);
        const saved = (await t.query('UPDATE shipment_provider_comparisons SET selected_provider_id=$2,selected_by=$3,selected_at=$4,selection_reason=$5 WHERE id=$1 AND selected_provider_id IS NULL RETURNING id', [c.id, providerId, by, new Date(now()), reason])).rows;
        if (!saved.length) fail(409, 'ALREADY_SELECTED', 'A courier was already chosen from this comparison.');
        const row = (await t.query<{ state: string; version: number }>('SELECT state,version FROM shipments WHERE id=$1 FOR UPDATE', [s.id])).rows[0];
        await t.query('UPDATE shipments SET version=version+1,updated_at=now() WHERE id=$1', [s.id]);
        await t.query("INSERT INTO shipment_events(id,shipment_id,shipment_version,actor_id,actor_role,event_type,from_state,to_state,note) VALUES($1,$2,$3,$4,$8,$5,$6,$6,$7)", [randomUUID(), s.id, row.version + 1, by, override ? 'courier_overridden' : 'courier_selected', row.state, `${chosen.name}. ${why}`, by ? 'admin' : 'system']);
        return { providerId, override, version: row.version + 1 };
      });
    },
    /** Other shipments that could share one trip: same customer and recipient address, not yet collected or booked. */
    async combinable(secret: string | undefined, shipmentId: string) {
      return db.transaction(async t => {
        await actor(t, secret, 'admin');
        const s = await facts(t, shipmentId), address = (x: ShipmentFacts) => { const p = plan(x); return p.address ? `${p.recipientName ?? ''}|${p.address}|${x.destination_zone_id ?? x.zone_name}`.toLowerCase().replace(/\s+/g, ' ') : null; };
        const mine = address(s);
        if (!mine) return { shipments: [] };
        const rows = (await t.query<ShipmentFacts & { business_name: string | null }>(`${FACTS.replace(',o.customer_id', ',o.customer_id,(SELECT business_name FROM vendor_applications v WHERE v.user_id=o.vendor_id LIMIT 1) AS business_name')} WHERE o.customer_id=$1 AND s.id<>$2 AND s.state = ANY($3) AND s.booking_reference IS NULL ORDER BY s.created_at DESC LIMIT 20`, [s.customer_id, s.id, CHOOSABLE])).rows;
        return { shipments: rows.filter(r => address(r) === mine).slice(0, 4).map(r => ({ id: r.id, reference: r.reference, vendor: r.business_name, originArea: r.origin_area, hasPoints: !!r.pickup_point && !!r.delivery_point })) };
      });
    },
    /**
     * Separate deliveries against one route that collects from every vendor. An estimate only: one trip
     * is booked through a combined delivery (logistics-bundles.ts), never from here.
     */
    async compareRoutes(secret: string | undefined, input: Record<string, unknown>) {
      const ids = Array.isArray(input.shipmentIds) ? [...new Set(input.shipmentIds.map(uuid))] : [];
      if (ids.length < 2 || ids.length > 5) fail(400, 'INVALID_INPUT', 'Choose two to five shipments.');
      const { by, rows, p } = await db.transaction(async t => {
        const by = await actor(t, secret, 'admin'), rows = [];
        for (const id of ids) rows.push(await facts(t, id));
        const p = (await providers(t)).find(x => isApiAdapter(x.adapter) && PROVIDER_ADAPTERS[x.adapter].multiStopEstimate);
        return { by, rows, p };
      });
      if (new Set(rows.map(r => r.customer_id)).size > 1) fail(409, 'DIFFERENT_CUSTOMERS', 'Only one customer’s shipments can be compared together.');
      if (rows.some(r => !CHOOSABLE.includes(r.state))) fail(409, 'INVALID_STATE', 'One of these shipments already has a rider or is closed.');
      if (new Set(rows.map(r => (plan(r).address ?? '').toLowerCase().replace(/\s+/g, ' ').trim())).size > 1) fail(409, 'DIFFERENT_DESTINATIONS', 'These shipments go to different addresses.');
      const paths = rows.map(route);
      if (paths.some(x => !x)) fail(409, 'ROUTE_POINTS_REQUIRED', 'Each shipment needs a pickup area and a delivery area.');
      const c = p?.environment && isApiAdapter(p.adapter) ? clients(p.adapter, p.environment) as GoCabyClient | null : null;
      if (!p || !c) fail(503, 'PROVIDER_CREDENTIALS_MISSING', 'No courier with multi-stop estimates is configured.');
      const pickups = paths.map((x, i) => ({ ...x!.from, name: rows[i].origin_area ?? 'Pickup, Abuja' })), dropOff = { ...paths[0]!.to, name: rows[0].zone_name ?? 'Delivery, Abuja' };
      const order = pickupOrder(pickups, dropOff), at = (i: number) => ({ name: pickups[i].name, lat: pickups[i].lat, lng: pickups[i].lng });
      let separate, combined;
      try { [combined, ...separate] = await Promise.all([c.estimate(at(order[0]), dropOff, order.slice(1).map(at)), ...pickups.map((_, i) => c.estimate(at(i), dropOff))]); }
      catch (e) { if (e instanceof ProviderCallError) fail(502, e.code, e.message); throw e; }
      if (combined.feeKobo === null || separate.some(e => e.feeKobo === null)) fail(409, 'ROUTE_UNAVAILABLE', 'The courier has no price for one of these routes.');
      const separateKobo = separate.reduce((n, e) => n + e.feeKobo!, 0), savingKobo = separateKobo - combined.feeKobo;
      const approximate = paths.some(x => x!.approximate);
      await db.query('INSERT INTO operation_audit(id,actor_id,subject_id,action,note) VALUES($1,$2,NULL,$3,$4)', [randomUUID(), by, 'logistics_routes_compared', `${rows.map(r => r.reference).join(', ')}: separate ${naira(separateKobo)}, combined ${naira(combined.feeKobo)}`]);
      return {
        provider: p.name, environment: p.environment, approximate,
        separate: { totalKobo: separateKobo, longestMinutes: Math.max(...separate.map(e => e.durationMinutes ?? 0)) || null, legs: separate.map((e, i) => ({ reference: rows[i].reference, from: pickups[i].name, feeKobo: e.feeKobo, durationMinutes: e.durationMinutes })) },
        combined: { totalKobo: combined.feeKobo, durationMinutes: combined.durationMinutes, pickupOrder: order.map(i => ({ reference: rows[i].reference, from: pickups[i].name })) },
        savingKobo, cheaper: savingKobo > 0 ? 'combined' as const : savingKobo < 0 ? 'separate' as const : 'same' as const,
        bookable: false as const, note: 'Comparison only. To book one trip, the customer asks for a combined delivery (Combined deliveries tab), which is priced and booked as one.',
      };
    },
    /**
     * Public, area-level only: how far this product's vendor is from the delivery area, and similar
     * in-stock products from closer vendors. Never exposes a vendor address or coordinates.
     */
    async nearby(productId: string, zoneId: string) {
      const zone = (await db.query<{ name: string }>('SELECT name FROM delivery_zones WHERE id=$1 AND active', [uuid(zoneId)])).rows[0], to = areaCentre(zone?.name);
      const product = (await db.query<{ category: string | null; vendor_user_id: string; area: string | null; price_kobo: string }>('SELECT p.category,p.vendor_user_id,a.area,v.price_kobo FROM products p JOIN product_variants v ON v.product_id=p.id LEFT JOIN vendor_pickup_areas a ON a.vendor_user_id=p.vendor_user_id WHERE p.id=$1', [uuid(productId)])).rows[0];
      const from = areaCentre(product?.area);
      if (!product || !to || !from) return { distanceKm: null, closer: [] };
      const mine = distanceKm(from, to);
      const areas = (await db.query<{ vendor_user_id: string; area: string }>('SELECT vendor_user_id,area FROM vendor_pickup_areas WHERE vendor_user_id<>$1 LIMIT 500', [product.vendor_user_id])).rows
        .flatMap(a => { const c = areaCentre(a.area); return c ? [{ id: a.vendor_user_id, km: distanceKm(c, to) }] : []; })
        // "Closer" has to be worth a different vendor: at least 3 km and a third nearer.
        .filter(a => mine - a.km >= 3 && a.km <= mine * 0.67);
      if (!areas.length || !product.category) return { distanceKm: Math.round(mine), closer: [] };
      const km = new Map(areas.map(a => [a.id, a.km])), price = Number(product.price_kobo);
      const rows = (await db.query<Row>(`SELECT ${columns} FROM products p JOIN product_variants v ON v.product_id=p.id
        WHERE ${publicGate} AND p.category=$1 AND p.vendor_user_id = ANY($2) AND v.stock_quantity>v.reserved_quantity AND v.price_kobo BETWEEN $3 AND $4
          AND COALESCE((SELECT vs.accepting_orders FROM vendor_store_status vs WHERE vs.user_id=p.vendor_user_id),true) ORDER BY p.id LIMIT 60`, [product.category, [...km.keys()], Math.round(price / 2), price * 2])).rows;
      // Rounded distance only: the vendor's pickup area itself stays private.
      return { distanceKm: Math.round(mine), closer: rows.sort((a, b) => km.get(a.vendor_user_id)! - km.get(b.vendor_user_id)!).slice(0, 4).map(r => ({ ...presentProduct(r), distanceKm: Math.round(km.get(r.vendor_user_id)!) })) };
    },
  };
}
