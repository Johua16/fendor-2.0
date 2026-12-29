// Logistics service: providers, terms, rate cards, shipments, quotes and custody.
// Every entry point is unused unless LOGISTICS_ENABLED=true (see http-logistics.ts).
import { payoutHook } from './payout-ledger.ts';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { Database, Sql } from './database.ts';
import { actor, uuid } from './catalogue.ts';
import { fail, text } from './identity.ts';
import { seal, unseal } from './security.ts';
import { notifyAdmins } from './notifications.ts';
import { LogisticsRuleError, rule } from '../logistics/errors.ts';
import { assertTransition, isShipmentState, PRE_PAYMENT_STATES, RIDER_ENGAGED_STATES, type ShipmentState, type TransitionFacts } from '../logistics/states.ts';
import { parseTerms, termValue, unconfirmedTerms, type ProviderTerms } from '../logistics/terms.ts';
import { computeQuote, parseZones, zoneForArea, type RateZone } from '../logistics/pricing.ts';
import { classifyParcel, MEASUREMENT_PENDING_REASONS } from '../logistics/risk.ts';
import { adapterFor, isApiAdapter, PROVIDER_ADAPTERS, type BookingMode } from '../logistics/providers.ts';
import { courierStatusText } from '../logistics/courier-status.ts';
import { routeKey, type LatLng } from '../logistics/areas.ts';
import { fitsArea, parseMapPoint } from '../logistics/map-point.ts';
import { canConfirmReadiness, checklist, preparationData, type PreparationEntry } from '../logistics/preparation.ts';

/** Fendora's own worker. A symbol can never arrive in a request, so only server code can act as it. */
export const SYSTEM: unique symbol = Symbol('fendora-system');
export type Operator = string | undefined | typeof SYSTEM;
/** The signed-in administrator's id, or null for Fendora's worker. */
export async function operator(t: Sql, who: Operator): Promise<string | null> { return who === SYSTEM ? null : actor(t, who, 'admin'); }
export function logisticsEnabled() { return process.env.LOGISTICS_ENABLED === 'true'; }
/** What the browser may know about the feature flags. */
export function logisticsStatus() { return { enabled: logisticsEnabled(), ...(logisticsEnabled() && process.env.LOGISTICS_NEARBY_VENDORS === 'true' ? { nearbyVendors: true } : {}), ...(logisticsEnabled() && process.env.LOGISTICS_BUNDLES === 'true' ? { bundles: true } : {}) }; }

type ShipmentRow = { bundle_id?: string | null;
  id: string; order_id: string; provider_id: string; reference: string; state: ShipmentState; version: number;
  delivery_mode: string; window_start: Date | null; window_end: Date | null;
  origin_area: string | null; origin_verified_at: Date | null; destination_zone_id: string | null; destination_verified_at: Date | null;
  declared_value_kobo: string | null; declared_value_confirmed_at: Date | null; liability_terms_version: number | null;
  weight_grams: number | null; length_mm: number | null; width_mm: number | null; height_mm: number | null; categories: string[];
  risk_class: 'standard' | 'review' | 'blocked'; risk_reasons: string[]; high_value: boolean; risk_approved_at: Date | null; risk_note: string | null;
  provider_approval_reference: string | null; insurance_note: string | null;
  accepted_quote_id: string | null; provider_accepted_at: Date | null; provider_acceptance_reference: string | null;
  booking_reference: string | null; private_rider: string | null; booked_at: Date | null;
  collected_at: Date | null; delivered_at: Date | null; verified_at: Date | null; created_at: Date; updated_at: Date;
  delivery_code: string | null; delivery_code_issued_at: Date | null; delivery_code_attempts: number; delivery_code_verified_at: Date | null;
  evidence_purged_at?: Date | null;
  provider_status?: string | null; provider_status_at?: Date | null; provider_pin_sealed?: string | null;
};
const DELIVERY_CODE_ATTEMPTS = 5;
const CODE_VISIBLE_STATES: ReadonlySet<ShipmentState> = new Set(['rider_assigned', 'collected', 'in_transit', 'delivered_pending_verification']);
type RecipientPlan = { recipientName?: string; phone?: string; address?: string; landmark?: string; instructions?: string; city?: string; state?: string; deliveryMode?: string; preferredTime?: string; contactBeforeArrival?: string; senderPhone?: string; photoConsent?: boolean; mapLocation?: string; pointFrom?: string };
type QuoteRow = { id: string; shipment_id: string; provider_id: string; rate_card_id: string | null; terms_version: number; zone_code: string | null; origin_area: string; destination_zone_id: string; breakdown: Record<string, unknown>; total_kobo: string; provider_cost_kobo: string; expires_at: Date; amends_quote_id: string | null; amendment_reason: string | null; created_at: Date };

const CUSTODIAN: Partial<Record<ShipmentState, 'vendor' | 'provider' | 'recipient' | 'fendora'>> = {
  preparing_parcel: 'vendor', ready_for_pickup: 'vendor', rider_assigned: 'vendor', collected: 'provider', in_transit: 'provider',
  delivered_pending_verification: 'recipient', delivery_verified: 'recipient', delivery_failed: 'provider', return_requested: 'provider', returned: 'vendor',
};
const BAD_INPUT = new Set(['INVALID_INPUT', 'INVALID_TERMS', 'INVALID_RATE_CARD', 'INVALID_AMOUNT', 'REASON_REQUIRED', 'ZONE_REQUIRED']);

function int(value: unknown, name: string, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) fail(400, 'INVALID_INPUT', `Check ${name}.`);
  return value;
}
function optionalText(value: unknown, name: string, min: number, max: number) { return value === undefined || value === null || value === '' ? null : text(value, name, min, max); }
function date(value: unknown, name: string): Date {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) fail(400, 'INVALID_INPUT', `Check ${name}.`);
  return new Date(value);
}

type OrderFacts = { id: string; state: string; payment_verified: boolean; customer_id: string; vendor_id: string };
/**
 * Creates the one shipment for an order (caller holds the order row lock and has checked access).
 * Declared value defaults to the gift's price at order time, origin to the vendor's pickup area and
 * delivery mode to the customer's delivery plan; admins may change each.
 */
export async function createShipment(t: Sql, o: OrderFacts, providerId: string, by: string | null, role: 'admin' | 'system', note: string, key: string) {
  const termsRow = (await t.query<{ terms: unknown }>('SELECT terms FROM logistics_provider_terms WHERE provider_id=$1 ORDER BY version DESC LIMIT 1', [providerId])).rows[0];
  if (!termsRow) fail(409, 'TERMS_REQUIRED', 'Publish terms for this provider first.');
  const terms = parseTerms(termsRow.terms);
  const delivery = (await t.query<{ zone_id: string; private_details: string }>('SELECT zone_id,private_details FROM order_deliveries WHERE order_id=$1', [o.id])).rows[0];
  const plan = delivery ? unseal(delivery.private_details, key) as { deliveryMode?: string } : {};
  const mode = ['scheduled', 'surprise'].includes(plan.deliveryMode ?? '') ? plan.deliveryMode : 'standard';
  const state: ShipmentState = o.payment_verified ? 'paid' : ['reserved', 'awaiting_payment'].includes(o.state) ? 'awaiting_logistics_quotation' : 'awaiting_vendor_confirmation';
  const snapshot = (await t.query<{ product_snapshot: { unitPriceKobo?: number }; quantity: number }>('SELECT product_snapshot,quantity FROM order_requests WHERE id=$1', [o.id])).rows[0];
  const declared = typeof snapshot.product_snapshot?.unitPriceKobo === 'number' && snapshot.product_snapshot.unitPriceKobo > 0 ? snapshot.product_snapshot.unitPriceKobo * snapshot.quantity : null;
  const origin = (await t.query<{ area: string }>('SELECT area FROM vendor_pickup_areas WHERE vendor_user_id=$1', [o.vendor_id])).rows[0]?.area ?? null;
  const risk = classifyParcel({ declaredValueKobo: declared, categories: [] }, terms);
  const id = randomUUID(), reference = `FSH-${randomBytes(4).toString('hex').toUpperCase()}`;
  await t.query('INSERT INTO shipments(id,order_id,provider_id,reference,state,destination_zone_id,risk_class,risk_reasons,high_value,declared_value_kobo,origin_area,delivery_mode,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',
    [id, o.id, providerId, reference, state, delivery?.zone_id ?? null, risk.riskClass, JSON.stringify(risk.reasons), risk.highValue, declared, origin, mode, by]);
  await t.query('INSERT INTO shipment_events(id,shipment_id,shipment_version,actor_id,actor_role,event_type,from_state,to_state,note) VALUES($1,$2,0,$3,$4,$5,$6,$7,$8)',
    [randomUUID(), id, by, role, 'shipment_opened', 'new', state, o.payment_verified ? 'Opened after payment (checkout gate off).' : note]);
  return id;
}

export function logistics(db: Database, key: string, now: () => number = Date.now) {
  /** Runs fn in a transaction and turns pure-rule failures into API errors (rolling back). */
  async function tx<T>(fn: (tx: Sql) => Promise<T>): Promise<T> {
    try { return await db.transaction(fn); }
    catch (error) {
      if (error instanceof LogisticsRuleError) fail(error.code === 'FORBIDDEN' ? 403 : BAD_INPUT.has(error.code) ? 400 : 409, error.code, error.message);
      throw error;
    }
  }
  async function currentTerms(t: Sql, providerId: string) {
    const row = (await t.query<{ version: number; terms: unknown }>('SELECT version,terms FROM logistics_provider_terms WHERE provider_id=$1 ORDER BY version DESC LIMIT 1', [providerId])).rows[0];
    if (!row) fail(409, 'TERMS_REQUIRED', 'Publish terms for this provider first.');
    return { version: row.version, terms: parseTerms(row.terms) };
  }
  async function provider(t: Sql, id: string, mustBeActive = true) {
    const row = (await t.query<{ id: string; name: string; booking_mode: BookingMode; active: boolean; version: number }>('SELECT id,name,booking_mode,active,version FROM logistics_providers WHERE id=$1', [id])).rows[0];
    if (!row) fail(404, 'NOT_FOUND', 'Logistics provider not found.');
    if (mustBeActive && !row.active) fail(409, 'PROVIDER_INACTIVE', 'This logistics provider is not active.');
    return row;
  }
  /** Providers whose price comes from their own estimate (GoCaby) have no Fendora rate card. */
  async function livePriced(t: Sql, providerId: string) {
    const row = (await t.query<{ adapter: string; environment: string }>('SELECT adapter,environment FROM logistics_provider_api WHERE provider_id=$1', [providerId])).rows[0];
    return row && isApiAdapter(row.adapter) && PROVIDER_ADAPTERS[row.adapter].pricing === 'live' ? { environment: row.environment } : null;
  }
  /** The one booking a courier may already be acting on. Unknown outcomes count: a rider may be coming. */
  async function openApiBooking(t: Sql, shipmentId: string) {
    return (await t.query<{ status: string; provider_order_id: string | null; tracking_number: string | null }>("SELECT status,provider_order_id,tracking_number FROM shipment_api_bookings WHERE shipment_id=$1 AND status IN ('pending','uncertain','confirmed')", [shipmentId])).rows[0];
  }
  async function lockShipment(t: Sql, id: string, version?: unknown) {
    const row = (await t.query<ShipmentRow>('SELECT * FROM shipments WHERE id=$1 FOR UPDATE', [uuid(id)])).rows[0];
    if (!row) fail(404, 'NOT_FOUND', 'Shipment not found.');
    if (version !== undefined && row.version !== int(version, 'version')) fail(409, 'STALE_VERSION', 'Shipment changed. Reload before continuing.');
    return row;
  }
  async function order(t: Sql, id: string) {
    const row = (await t.query<{ id: string; state: string; payment_verified: boolean; customer_id: string; vendor_id: string }>('SELECT id,state,payment_verified,customer_id,vendor_id FROM order_requests WHERE id=$1', [id])).rows[0];
    if (!row) fail(404, 'NOT_FOUND', 'Order not found.');
    return row;
  }
  async function latestQuote(t: Sql, shipmentId: string) {
    return (await t.query<QuoteRow>('SELECT * FROM shipment_quotes WHERE shipment_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1', [shipmentId])).rows[0] ?? null;
  }
  async function quoteById(t: Sql, id: string | null) {
    return id ? (await t.query<QuoteRow>('SELECT * FROM shipment_quotes WHERE id=$1', [id])).rows[0] ?? null : null;
  }
  async function event(t: Sql, s: ShipmentRow, by: string | null, role: 'admin' | 'vendor' | 'system', type: string, to: ShipmentState, note = '', evidence: string[] = [], occurredAt?: Date) {
    await t.query('UPDATE shipments SET state=$2,version=version+1,updated_at=now() WHERE id=$1', [s.id, to]);
    await t.query('INSERT INTO shipment_events(id,shipment_id,shipment_version,actor_id,actor_role,event_type,from_state,to_state,custodian,note,evidence_upload_ids,occurred_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
      [randomUUID(), s.id, s.version + 1, by, role, type, s.state, to, CUSTODIAN[to] ?? null, note, evidence, occurredAt ?? new Date(now())]);
    return { shipmentId: s.id, state: to, version: s.version + 1 };
  }
  async function evidence(t: Sql, ids: unknown): Promise<string[]> {
    if (ids === undefined) return [];
    if (!Array.isArray(ids) || ids.length > 20) fail(400, 'INVALID_INPUT', 'Check evidence uploads.');
    const list = [...new Set(ids.map(uuid))];
    if (list.length) {
      const found = (await t.query<{ id: string }>("SELECT id FROM uploads WHERE id=ANY($1::uuid[]) AND purpose IN ('proof','parcel') AND status<>'rejected'", [list])).rows.length;
      if (found !== list.length) fail(400, 'EVIDENCE_NOT_FOUND', 'Upload each evidence photo before attaching it.');
    }
    return list;
  }
  function parcelRisk(s: Pick<ShipmentRow, 'declared_value_kobo' | 'weight_grams' | 'length_mm' | 'width_mm' | 'height_mm' | 'categories'>, terms: ProviderTerms) {
    return classifyParcel({
      declaredValueKobo: s.declared_value_kobo === null ? null : Number(s.declared_value_kobo), weightGrams: s.weight_grams,
      dimensionsMm: s.length_mm && s.width_mm && s.height_mm ? [s.length_mm, s.width_mm, s.height_mm] : null, categories: s.categories,
    }, terms);
  }
  /** Before payment the parcel is not measured yet, so only value and category risks count; dispatch needs everything. */
  function riskCleared(s: ShipmentRow, stage: 'acceptance' | 'dispatch' = 'dispatch') {
    if (s.risk_class === 'blocked') return false;
    if (s.high_value && (!s.provider_approval_reference || !s.insurance_note)) return false;
    if (s.risk_class === 'standard' || s.risk_approved_at !== null) return true;
    return stage === 'acceptance' && s.risk_reasons.every(r => MEASUREMENT_PENDING_REASONS.includes(r));
  }
  async function recipientPlan(t: Sql, orderId: string): Promise<RecipientPlan> {
    const row = (await t.query<{ private_details: string }>('SELECT private_details FROM order_deliveries WHERE order_id=$1', [orderId])).rows[0];
    return row ? unseal(row.private_details, key) as RecipientPlan : {};
  }
  function codeStatus(s: ShipmentRow) {
    return { issued: !!s.delivery_code, verified: !!s.delivery_code_verified_at, attemptsLeft: Math.max(0, DELIVERY_CODE_ATTEMPTS - s.delivery_code_attempts) };
  }
  async function preparationEntries(t: Sql, shipmentId: string): Promise<PreparationEntry[]> {
    return (await t.query<{ task: PreparationEntry['task']; data: PreparationEntry['data']; upload_ids: string[]; created_at: Date; actor_role: 'vendor' | 'admin' }>(
      'SELECT task,data,upload_ids,created_at,actor_role FROM shipment_preparation_entries WHERE shipment_id=$1 ORDER BY created_at,id', [shipmentId])).rows
      .map(r => ({ task: r.task, data: r.data, uploadIds: r.upload_ids, createdAt: r.created_at, actorRole: r.actor_role }));
  }
  /** Mandatory vendor checklist complete, plus the parcel facts dispatch relies on. */
  async function preparationComplete(t: Sql, s: ShipmentRow) {
    return s.declared_value_kobo !== null && s.weight_grams !== null && s.length_mm !== null && checklist(await preparationEntries(t, s.id)).complete;
  }
  async function quoteCurrent(t: Sql, s: ShipmentRow, requireAccepted: boolean) {
    const q = requireAccepted ? await quoteById(t, s.accepted_quote_id) : await latestQuote(t, s.id);
    if (!q || q.provider_id !== s.provider_id) return false;
    // After payment the accepted price stands; before payment it must not have expired.
    return PRE_PAYMENT_STATES.has(s.state) ? new Date(q.expires_at).getTime() > now() : true;
  }
  /** The courier's own price from a recent comparison of this exact route. Indicative (area-centre) prices never reach a customer. */
  async function liveEstimate(t: Sql, s: ShipmentRow, comparisonId: unknown) {
    const again = 'Compare couriers again, then quote from the new price.';
    if (typeof comparisonId !== 'string') fail(409, 'LIVE_ESTIMATE_REQUIRED', `This courier has no fixed rates. ${again}`);
    const c = (await t.query<{ offers: { providerId: string; costKobo: number | null; costSource: string; approximate: boolean; durationMinutes: number | null; routeKey?: string | null }[]; created_at: Date }>('SELECT offers,created_at FROM shipment_provider_comparisons WHERE id=$1 AND shipment_id=$2', [uuid(comparisonId), s.id])).rows[0];
    const o = c?.offers.find(x => x.providerId === s.provider_id);
    if (!c || !o || o.costKobo === null || o.costSource !== 'live_estimate' || new Date(c.created_at).getTime() + 30 * 60000 < now()) fail(409, 'LIVE_ESTIMATE_REQUIRED', `No current price from this courier. ${again}`);
    const points = (await t.query<{ pickup_point: { lat: number; lng: number } | null; delivery_point: { lat: number; lng: number } | null }>('SELECT pickup_point,delivery_point FROM shipments WHERE id=$1', [s.id])).rows[0];
    if (o.approximate || !points.pickup_point || !points.delivery_point) fail(409, 'ROUTE_POINTS_REQUIRED', `That price is only indicative. Record the pickup and delivery points. ${again}`);
    if (o.routeKey !== routeKey(points.pickup_point, points.delivery_point)) fail(409, 'LIVE_ESTIMATE_REQUIRED', `The route changed since that price. ${again}`);
    return { comparisonId, costKobo: o.costKobo, durationMinutes: o.durationMinutes };
  }
  // Shipments opened after payment (checkout gate off) or reassigned after payment are quoted
  // and accepted before dispatch without changing state; the customer's price is not touched.
  const LATE_QUOTE_STATES: ReadonlySet<ShipmentState> = new Set(['paid', 'preparing_parcel', 'ready_for_pickup']);
  async function lateQuoteAllowed(t: Sql, s: ShipmentRow) {
    if (!LATE_QUOTE_STATES.has(s.state)) return false;
    const accepted = await quoteById(t, s.accepted_quote_id);
    return !accepted || accepted.provider_id !== s.provider_id;
  }
  function presentAdmin(s: ShipmentRow) {
    return {
      id: s.id, orderId: s.order_id, providerId: s.provider_id, reference: s.reference, state: s.state, version: s.version,
      deliveryMode: s.delivery_mode, windowStart: s.window_start, windowEnd: s.window_end,
      originArea: s.origin_area, originVerified: !!s.origin_verified_at, destinationZoneId: s.destination_zone_id, destinationVerified: !!s.destination_verified_at,
      declaredValueKobo: s.declared_value_kobo === null ? null : Number(s.declared_value_kobo), declaredValueConfirmed: !!s.declared_value_confirmed_at, liabilityTermsVersion: s.liability_terms_version,
      weightGrams: s.weight_grams, dimensionsMm: s.length_mm ? [s.length_mm, s.width_mm, s.height_mm] : null, categories: s.categories,
      riskClass: s.risk_class, riskReasons: s.risk_reasons, highValue: s.high_value, riskApproved: !!s.risk_approved_at, riskNote: s.risk_note,
      providerApprovalReference: s.provider_approval_reference, insuranceNote: s.insurance_note,
      evidencePurgedAt: s.evidence_purged_at ?? null, acceptedQuoteId: s.accepted_quote_id, providerAcceptedAt: s.provider_accepted_at, providerAcceptanceReference: s.provider_acceptance_reference,
      bookingReference: s.booking_reference, rider: s.private_rider ? unseal(s.private_rider, key) : null, bookedAt: s.booked_at,
      collectedAt: s.collected_at, deliveredAt: s.delivered_at, verifiedAt: s.verified_at, createdAt: s.created_at, updatedAt: s.updated_at,
    };
  }
  function presentQuote(q: QuoteRow) {
    return { id: q.id, providerId: q.provider_id, rateCardId: q.rate_card_id, termsVersion: q.terms_version, zoneCode: q.zone_code, originArea: q.origin_area, destinationZoneId: q.destination_zone_id, breakdown: q.breakdown, totalKobo: Number(q.total_kobo), providerCostKobo: Number(q.provider_cost_kobo), expiresAt: q.expires_at, amendsQuoteId: q.amends_quote_id, amendmentReason: q.amendment_reason, createdAt: q.created_at };
  }

  return {
    // ---------- providers, terms, rate cards ----------
    async providers(secret: string | undefined) {
      return tx(async t => {
        await actor(t, secret, 'admin');
        const rows = (await t.query<{ id: string; name: string; kind: string; booking_mode: string; active: boolean; version: number; terms_version: number | null; terms: unknown; rate_card_id: string | null; rate_card_version: number | null; zones: unknown; contract_status: string | null }>(
          `SELECT p.*,t.version AS terms_version,t.terms,r.id AS rate_card_id,r.version AS rate_card_version,r.zones,r.contract_status FROM logistics_providers p
           LEFT JOIN LATERAL (SELECT version,terms FROM logistics_provider_terms WHERE provider_id=p.id ORDER BY version DESC LIMIT 1) t ON true
           LEFT JOIN logistics_rate_cards r ON r.provider_id=p.id AND r.status='active' ORDER BY p.name`)).rows;
        return rows.map(r => {
          const terms = r.terms ? parseTerms(r.terms) : null;
          return { id: r.id, name: r.name, kind: r.kind, bookingMode: r.booking_mode, active: r.active, version: r.version, termsVersion: r.terms_version, terms, unconfirmedTerms: terms ? unconfirmedTerms(terms) : [], activeRateCard: r.rate_card_id ? { id: r.rate_card_id, version: r.rate_card_version, zones: r.zones, contractStatus: r.contract_status } : null };
        });
      });
    },
    async createProvider(secret: string | undefined, input: Record<string, unknown>) {
      const id = text(input.id, 'provider id', 2, 40).toLowerCase(), name = text(input.name, 'provider name', 2, 120);
      if (!/^[a-z0-9-]{2,40}$/.test(id)) fail(400, 'INVALID_INPUT', 'Provider id may use lowercase letters, digits and hyphens.');
      if (input.kind !== 'external' && input.kind !== 'internal') fail(400, 'INVALID_INPUT', 'Choose external or internal.');
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const inserted = (await t.query("INSERT INTO logistics_providers(id,name,kind,booking_mode) VALUES($1,$2,$3,'manual') ON CONFLICT(id) DO NOTHING RETURNING id", [id, name, input.kind])).rows;
        if (!inserted.length) fail(409, 'PROVIDER_EXISTS', 'A provider with this id already exists.');
        await t.query('INSERT INTO operation_audit(id,actor_id,subject_id,action,note) VALUES($1,$2,NULL,$3,$4)', [randomUUID(), by, 'logistics_provider_created', `${id}: ${name}`]);
        return { id, version: 0, active: false };
      });
    },
    async setProviderActive(secret: string | undefined, id: string, input: Record<string, unknown>) {
      if (typeof input.active !== 'boolean') fail(400, 'INVALID_INPUT', 'Active flag required.');
      const reason = text(input.reason, 'reason', 5, 500);
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const p = await provider(t, id, false);
        if (p.version !== int(input.version, 'version')) fail(409, 'STALE_VERSION', 'Provider changed. Reload before continuing.');
        const live = input.active ? await livePriced(t, id) : null;
        // A sandbox courier never sends a rider, so it must not serve real customers.
        if (live?.environment === 'sandbox' && process.env.PUBLIC_CHECKOUT_ENABLED === 'true') fail(409, 'SANDBOX_PROVIDER', 'This courier is still connected to its test system. Switch it to live before activating it while checkout is open.');
        if (input.active) { await currentTerms(t, id); if (!live && !(await t.query("SELECT 1 FROM logistics_rate_cards WHERE provider_id=$1 AND status='active'", [id])).rows.length) fail(409, 'RATE_CARD_REQUIRED', 'Activate a rate card before activating the provider.'); }
        await t.query('UPDATE logistics_providers SET active=$2,version=version+1,updated_at=now() WHERE id=$1', [id, input.active]);
        await t.query('INSERT INTO operation_audit(id,actor_id,subject_id,action,note) VALUES($1,$2,NULL,$3,$4)', [randomUUID(), by, input.active ? 'logistics_provider_activated' : 'logistics_provider_deactivated', `${id}: ${reason}`]);
        return { id, active: input.active, version: p.version + 1 };
      });
    },
    async publishTerms(secret: string | undefined, providerId: string, input: Record<string, unknown>) {
      const note = text(input.note, 'note', 5, 500), baseVersion = int(input.baseVersion, 'base version');
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        await t.query('SELECT id FROM logistics_providers WHERE id=$1 FOR UPDATE', [providerId]);
        await provider(t, providerId, false);
        const terms = parseTerms(input.terms);
        const latest = (await t.query<{ version: number }>('SELECT coalesce(max(version),0) AS version FROM logistics_provider_terms WHERE provider_id=$1', [providerId])).rows[0].version;
        if (latest !== baseVersion) fail(409, 'STALE_VERSION', 'Terms changed. Reload before publishing.');
        await t.query('INSERT INTO logistics_provider_terms(id,provider_id,version,terms,note,created_by) VALUES($1,$2,$3,$4,$5,$6)', [randomUUID(), providerId, latest + 1, JSON.stringify(terms), note, by]);
        return { providerId, termsVersion: latest + 1, unconfirmedTerms: unconfirmedTerms(terms) };
      });
    },
    async createRateCard(secret: string | undefined, providerId: string, input: Record<string, unknown>) {
      const note = text(input.note, 'note', 5, 500);
      if (!['proposed', 'confirmed', 'fendora_policy'].includes(input.contractStatus as string)) fail(400, 'INVALID_INPUT', 'Choose the contract status of these rates.');
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        await t.query('SELECT id FROM logistics_providers WHERE id=$1 FOR UPDATE', [providerId]);
        await provider(t, providerId, false);
        const zones = parseZones(input.zones);
        const version = (await t.query<{ v: number }>('SELECT coalesce(max(version),0)+1 AS v FROM logistics_rate_cards WHERE provider_id=$1', [providerId])).rows[0].v;
        const id = randomUUID();
        await t.query('INSERT INTO logistics_rate_cards(id,provider_id,version,status,contract_status,zones,note,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [id, providerId, version, 'draft', input.contractStatus, JSON.stringify(zones), note, by]);
        return { id, providerId, version, status: 'draft' };
      });
    },
    async activateRateCard(secret: string | undefined, rateCardId: string) {
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const card = (await t.query<{ id: string; provider_id: string; status: string; version: number }>('SELECT id,provider_id,status,version FROM logistics_rate_cards WHERE id=$1', [uuid(rateCardId)])).rows[0];
        if (!card) fail(404, 'NOT_FOUND', 'Rate card not found.');
        await t.query('SELECT id FROM logistics_providers WHERE id=$1 FOR UPDATE', [card.provider_id]);
        if (card.status !== 'draft') fail(409, 'INVALID_STATE', 'Only a draft rate card can be activated; create a new version instead.');
        await t.query("UPDATE logistics_rate_cards SET status='retired',retired_at=now() WHERE provider_id=$1 AND status='active'", [card.provider_id]);
        await t.query("UPDATE logistics_rate_cards SET status='active',activated_by=$2,activated_at=now() WHERE id=$1", [card.id, by]);
        await t.query('INSERT INTO operation_audit(id,actor_id,subject_id,action,note) VALUES($1,$2,$3,$4,$5)', [randomUUID(), by, card.id, 'logistics_rate_card_activated', `${card.provider_id} v${card.version}`]);
        return { id: card.id, providerId: card.provider_id, version: card.version, status: 'active' };
      });
    },
    async rateCards(secret: string | undefined, providerId: string) {
      return tx(async t => {
        await actor(t, secret, 'admin');
        const cards = (await t.query<{ id: string }>('SELECT id,version,status,contract_status AS "contractStatus",zones,note,created_at AS "createdAt",activated_at AS "activatedAt",retired_at AS "retiredAt" FROM logistics_rate_cards WHERE provider_id=$1 ORDER BY version DESC LIMIT 50', [providerId])).rows;
        const overrides = (await t.query<{ rateCardId: string }>('SELECT o.id,o.rate_card_id AS "rateCardId",o.origin_area AS "originArea",o.destination_zone_id AS "destinationZoneId",z.name AS "destinationName",o.fee_kobo::int AS "feeKobo",o.reason,o.created_at AS "createdAt" FROM logistics_route_overrides o JOIN delivery_zones z ON z.id=o.destination_zone_id JOIN logistics_rate_cards r ON r.id=o.rate_card_id WHERE r.provider_id=$1 AND o.active ORDER BY o.origin_area,z.name', [providerId])).rows;
        return cards.map(c => ({ ...c, overrides: overrides.filter(o => o.rateCardId === c.id) }));
      });
    },
    async zoneAreas(secret: string | undefined, providerId: string) {
      return tx(async t => {
        await actor(t, secret, 'admin');
        return (await t.query('SELECT delivery_zone_id AS "deliveryZoneId",zone_code AS "zoneCode" FROM logistics_zone_areas WHERE provider_id=$1', [providerId])).rows;
      });
    },
    async mapZoneArea(secret: string | undefined, providerId: string, input: Record<string, unknown>) {
      const zoneId = uuid(input.deliveryZoneId), code = text(input.zoneCode, 'zone code', 1, 12).toUpperCase();
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        await provider(t, providerId, false);
        if (!(await t.query('SELECT id FROM delivery_zones WHERE id=$1', [zoneId])).rows.length) fail(404, 'NOT_FOUND', 'Delivery area not found.');
        await t.query('INSERT INTO logistics_zone_areas(provider_id,delivery_zone_id,zone_code,updated_by) VALUES($1,$2,$3,$4) ON CONFLICT(provider_id,delivery_zone_id) DO UPDATE SET zone_code=$3,updated_by=$4,updated_at=now()', [providerId, zoneId, code, by]);
        return { providerId, deliveryZoneId: zoneId, zoneCode: code };
      });
    },
    async addRouteOverride(secret: string | undefined, rateCardId: string, input: Record<string, unknown>) {
      const origin = text(input.originArea, 'pickup area', 2, 120), destination = uuid(input.destinationZoneId), fee = int(input.feeKobo, 'fee', 0), reason = text(input.reason, 'reason', 5, 500);
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const card = (await t.query<{ status: string }>('SELECT status FROM logistics_rate_cards WHERE id=$1 FOR SHARE', [uuid(rateCardId)])).rows[0];
        if (!card) fail(404, 'NOT_FOUND', 'Rate card not found.');
        if (card.status === 'retired') fail(409, 'INVALID_STATE', 'This rate card is retired.');
        if (!(await t.query('SELECT id FROM delivery_zones WHERE id=$1', [destination])).rows.length) fail(404, 'NOT_FOUND', 'Delivery area not found.');
        const id = randomUUID();
        const inserted = (await t.query('INSERT INTO logistics_route_overrides(id,rate_card_id,origin_area,destination_zone_id,fee_kobo,reason,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING id', [id, rateCardId, origin, destination, fee, reason, by])).rows;
        if (!inserted.length) fail(409, 'OVERRIDE_EXISTS', 'An active override already exists for this route. Deactivate it first.');
        return { id };
      });
    },
    async deactivateRouteOverride(secret: string | undefined, overrideId: string) {
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const changed = (await t.query('UPDATE logistics_route_overrides SET active=false,deactivated_by=$2,deactivated_at=now() WHERE id=$1 AND active RETURNING id', [uuid(overrideId), by])).rows;
        if (!changed.length) fail(404, 'NOT_FOUND', 'Active override not found.');
        return { id: overrideId, active: false };
      });
    },

    // ---------- shipments ----------
    async openShipment(secret: string | undefined, orderId: string, input: Record<string, unknown>) {
      const providerId = text(input.providerId, 'provider', 2, 40);
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        await t.query('SELECT id FROM order_requests WHERE id=$1 FOR UPDATE', [uuid(orderId)]);
        const o = await order(t, orderId);
        const existing = (await t.query<ShipmentRow>('SELECT * FROM shipments WHERE order_id=$1', [orderId])).rows[0];
        if (existing) return presentAdmin(existing); // idempotent: one shipment per order
        if (['unavailable', 'cancelled', 'refunded', 'returned', 'draft'].includes(o.state)) fail(409, 'ORDER_NOT_SHIPPABLE', 'This order cannot be shipped.');
        if (by === o.customer_id || by === o.vendor_id) fail(403, 'SELF_REVIEW', 'Another operator must handle this order.');
        await provider(t, providerId);
        const id = await createShipment(t, o, providerId, by, 'admin', '', key);
        return presentAdmin((await t.query<ShipmentRow>('SELECT * FROM shipments WHERE id=$1', [id])).rows[0]);
      });
    },
    /**
     * Checkout gate: when the customer asks for a total, make sure the order has a shipment so Fendora
     * can quote it. Uses LOGISTICS_DEFAULT_PROVIDER, or the only active provider, or the only one with a rate card. Committed on its own
     * so the shipment survives the "price not confirmed yet" answer that follows.
     */
    async ensureCheckoutShipment(secret: string | undefined, orderId: string) {
      return tx(async t => {
        const by = await actor(t, secret, 'customer');
        await t.query('SELECT id FROM order_requests WHERE id=$1 FOR UPDATE', [uuid(orderId)]);
        const o = await order(t, orderId);
        if (o.customer_id !== by) fail(404, 'NOT_FOUND', 'Order not found.');
        const existing = (await t.query<{ id: string }>('SELECT id FROM shipments WHERE order_id=$1', [orderId])).rows[0];
        if (existing || o.state !== 'reserved' || o.payment_verified) return { opened: false };
        if (!(await t.query('SELECT 1 FROM order_deliveries WHERE order_id=$1', [orderId])).rows.length) return { opened: false };
        const preferred = process.env.LOGISTICS_DEFAULT_PROVIDER?.trim();
        const providers = (await t.query<{ id: string; carded: boolean }>("SELECT p.id,EXISTS(SELECT 1 FROM logistics_rate_cards r WHERE r.provider_id=p.id AND r.status='active') AS carded FROM logistics_providers p WHERE p.active ORDER BY p.id")).rows;
        const active = providers.map(r => r.id), carded = providers.filter(r => r.carded);
        // Only a starting point: an admin compares couriers and can change it before dispatch.
        const providerId = preferred && active.includes(preferred) ? preferred : active.length === 1 ? active[0] : carded.length === 1 ? carded[0].id : null;
        if (!providerId) fail(503, 'LOGISTICS_UNAVAILABLE', 'Delivery booking is not available right now. Contact Fendora support.');
        await createShipment(t, o, providerId, null, 'system', 'Opened at checkout; awaiting a provider-confirmed delivery price.', key);
        // The customer cannot pay, and the vendor's stock hold keeps running, until Fendora quotes delivery.
        // Without this alert nobody at Fendora was told a quote was waiting.
        const origin = process.env.APP_ORIGIN;
        if (origin && /^[a-f0-9]{64}$/i.test(key)) await notifyAdmins(t, `shipment-quote:${orderId}`, 'Delivery price needed', `Order ${orderId}: the vendor confirmed stock and the customer is waiting to pay. Quote delivery in Logistics now, before the stock hold runs out.`, key, origin, '/admin/logistics');
        return { opened: true };
      });
    },
    async updateParcel(secret: string | undefined, id: string, input: Record<string, unknown>) {
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const s = await lockShipment(t, id, input.version);
        if (RIDER_ENGAGED_STATES.has(s.state) || ['delivery_verified', 'returned', 'cancelled', 'return_requested', 'delivery_failed', 'incident_under_investigation'].includes(s.state)) fail(409, 'PARCEL_LOCKED', 'Parcel details are locked once a rider is assigned.');
        const { terms } = await currentTerms(t, s.provider_id);
        const next = { ...s };
        const sets: string[] = [], values: unknown[] = [s.id];
        const set = (column: string, value: unknown) => { values.push(value); sets.push(`${column}=$${values.length}`); };
        let pricingChanged = false, declaredChanged = false;
        if (input.declaredValueKobo !== undefined) {
          const v = int(input.declaredValueKobo, 'declared value', 1);
          if (s.declared_value_kobo === null || Number(s.declared_value_kobo) !== v) { declaredChanged = true; next.declared_value_kobo = String(v); set('declared_value_kobo', v); }
        }
        if (input.weightGrams !== undefined) { next.weight_grams = int(input.weightGrams, 'weight', 1, 1_000_000); set('weight_grams', next.weight_grams); }
        if (input.dimensionsMm !== undefined) {
          const d = input.dimensionsMm;
          if (!Array.isArray(d) || d.length !== 3) fail(400, 'INVALID_INPUT', 'Give length, width and height in millimetres.');
          [next.length_mm, next.width_mm, next.height_mm] = d.map(v => int(v, 'dimension', 1, 10_000));
          set('length_mm', next.length_mm); set('width_mm', next.width_mm); set('height_mm', next.height_mm);
        }
        if (input.categories !== undefined) {
          const c = input.categories;
          if (!Array.isArray(c) || c.length > 10 || !c.every(v => typeof v === 'string' && /^[a-z_]{2,40}$/.test(v))) fail(400, 'INVALID_INPUT', 'Check parcel categories.');
          next.categories = [...new Set(c as string[])]; set('categories', next.categories);
        }
        if (input.originArea !== undefined) {
          const origin = text(input.originArea, 'pickup area', 2, 120);
          if (origin !== s.origin_area) { pricingChanged = true; set('origin_area', origin); set('origin_verified_at', null); set('origin_verified_by', null); }
        }
        if (input.deliveryMode !== undefined) {
          if (!['standard', 'scheduled', 'surprise'].includes(input.deliveryMode as string)) fail(400, 'INVALID_INPUT', 'Choose a delivery mode.');
          set('delivery_mode', input.deliveryMode);
        }
        if (!sets.length) fail(400, 'INVALID_INPUT', 'Nothing to update.');
        const risk = parcelRisk(next, terms);
        const riskInputsChanged = declaredChanged || input.weightGrams !== undefined || input.dimensionsMm !== undefined || input.categories !== undefined;
        set('risk_class', risk.riskClass); set('risk_reasons', JSON.stringify(risk.reasons)); set('high_value', risk.highValue);
        if (riskInputsChanged) { set('risk_approved_at', null); set('risk_approved_by', null); set('risk_note', null); }
        if (declaredChanged) { set('declared_value_confirmed_at', null); set('declared_value_confirmed_by', null); set('liability_terms_version', null); }
        await t.query(`UPDATE shipments SET ${sets.join(',')},updated_at=now() WHERE id=$1`, values);
        // A change that affects price or the provider's acceptance sends a pre-payment shipment back for a fresh quote.
        const backToQuote = (pricingChanged || declaredChanged) && ['awaiting_logistics_acceptance', 'ready_for_payment'].includes(s.state);
        if (backToQuote) await t.query('UPDATE shipments SET accepted_quote_id=NULL,provider_accepted_at=NULL,provider_accepted_by=NULL,provider_acceptance_reference=NULL WHERE id=$1', [s.id]);
        const to = backToQuote ? 'awaiting_logistics_quotation' : s.state;
        if (backToQuote) assertTransition(s.state, to, 'admin', { reason: 'Parcel or route changed; a new quote is required.' });
        return event(t, s, by, 'admin', 'parcel_updated', to, backToQuote ? 'Parcel or route changed; a new quote is required.' : (declaredChanged && !PRE_PAYMENT_STATES.has(s.state) ? 'Declared value changed; reconfirm with the provider before dispatch.' : ''));
      });
    },
    async verifyRoute(secret: Operator, id: string, input: Record<string, unknown>) {
      if (input.originChecked !== true && input.destinationChecked !== true) fail(400, 'INVALID_INPUT', 'Confirm the pickup origin, the destination, or both.');
      return tx(async t => {
        const by = await operator(t, secret);
        const s = await lockShipment(t, id, input.version);
        if (!PRE_PAYMENT_STATES.has(s.state) && !['paid', 'preparing_parcel', 'ready_for_pickup'].includes(s.state)) fail(409, 'INVALID_STATE', 'Route can no longer be verified.');
        if (input.originChecked === true) { if (!s.origin_area) fail(409, 'ORIGIN_REQUIRED', 'Record the vendor pickup area first.'); await t.query('UPDATE shipments SET origin_verified_at=now(),origin_verified_by=$2 WHERE id=$1', [s.id, by]); }
        if (input.destinationChecked === true) {
          const zone = (await t.query<{ zone_id: string }>('SELECT zone_id FROM order_deliveries WHERE order_id=$1', [s.order_id])).rows[0];
          if (!zone) fail(409, 'DELIVERY_REQUIRED', 'The customer has not saved a delivery address.');
          await t.query('UPDATE shipments SET destination_zone_id=$2,destination_verified_at=now(),destination_verified_by=$3 WHERE id=$1', [s.id, zone.zone_id, by]);
        }
        return event(t, s, by, by ? 'admin' : 'system', 'route_verified', s.state, text(input.note ?? 'Route checked.', 'note', 3, 500));
      });
    },
    async issueQuote(secret: Operator, id: string, input: Record<string, unknown>) {
      return tx(async t => {
        const by = await operator(t, secret);
        const s = await lockShipment(t, id, input.version);
        const late = await lateQuoteAllowed(t, s);
        if (!late && !['awaiting_logistics_quotation', 'awaiting_logistics_acceptance'].includes(s.state)) fail(409, 'INVALID_STATE', 'A quote can only be issued while awaiting logistics quotation or acceptance, or before dispatch when none is accepted.');
        if (!s.origin_verified_at || !s.origin_area) fail(409, 'ORIGIN_UNVERIFIED', 'Verify the vendor pickup origin first.');
        if (!s.destination_verified_at || !s.destination_zone_id) fail(409, 'DESTINATION_UNVERIFIED', 'Verify the recipient delivery address first.');
        await provider(t, s.provider_id);
        const { version: termsVersion, terms } = await currentTerms(t, s.provider_id);
        const card = (await t.query<{ id: string; zones: unknown; contract_status: string }>("SELECT id,zones,contract_status FROM logistics_rate_cards WHERE provider_id=$1 AND status='active'", [s.provider_id])).rows[0];
        const live = await livePriced(t, s.provider_id), estimate = live ? await liveEstimate(t, s, input.comparisonId) : null;
        if (!live && !card) fail(409, 'RATE_CARD_REQUIRED', 'This provider has no active rate card.');
        const zones: RateZone[] = card && !live ? parseZones(card.zones) : [];
        const override = live ? undefined : (await t.query<{ id: string; fee_kobo: string }>('SELECT id,fee_kobo FROM logistics_route_overrides WHERE rate_card_id=$1 AND lower(origin_area)=lower($2) AND destination_zone_id=$3 AND active', [card!.id, s.origin_area, s.destination_zone_id])).rows[0];
        const mapped = (await t.query<{ zone_code: string }>('SELECT zone_code FROM logistics_zone_areas WHERE provider_id=$1 AND delivery_zone_id=$2', [s.provider_id, s.destination_zone_id])).rows[0];
        const area = (await t.query<{ name: string }>('SELECT name FROM delivery_zones WHERE id=$1', [s.destination_zone_id])).rows[0];
        const chosen = live ? null : optionalText(input.zoneCode, 'zone code', 1, 12)?.toUpperCase() ?? null, byArea = zoneForArea(zones, area?.name);
        const zoneCode = live ? null : chosen ?? mapped?.zone_code ?? byArea;
        const zoneSource = live ? 'live_estimate' : chosen ? 'admin' : mapped ? 'zone_map' : byArea ? 'area_name' : null;
        const o = (await t.query<{ product_snapshot: { unitPriceKobo?: number }; quantity: number }>('SELECT product_snapshot,quantity FROM order_requests WHERE id=$1', [s.order_id])).rows[0];
        const giftValueKobo = typeof o?.product_snapshot?.unitPriceKobo === 'number' ? o.product_snapshot.unitPriceKobo * o.quantity : null;
        const unconfirmed = [...unconfirmedTerms(terms), ...(!live && card?.contract_status === 'proposed' ? ['rateCard'] : []), ...(live?.environment === 'sandbox' ? ['sandboxPrice'] : [])];
        const breakdown = { ...computeQuote({ zones, zoneCode, overrideFeeKobo: estimate ? estimate.costKobo : override ? Number(override.fee_kobo) : null, terms, giftValueKobo,
          adjustmentKobo: input.adjustmentKobo === undefined ? 0 : int(input.adjustmentKobo, 'adjustment', -1e10, 1e10), adjustmentReason: optionalText(input.adjustmentReason, 'adjustment reason', 5, 500), unconfirmedTerms: unconfirmed }), zoneSource, ...(estimate ? { source: 'live_estimate', comparisonId: estimate.comparisonId, durationMinutes: estimate.durationMinutes } : {}) };
        const quoteId = randomUUID(), expiresAt = new Date(now() + terms.quoteValidityMinutes.value * 60000);
        await t.query('INSERT INTO shipment_quotes(id,shipment_id,provider_id,rate_card_id,terms_version,route_override_id,zone_code,origin_area,destination_zone_id,breakdown,total_kobo,provider_cost_kobo,expires_at,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',
          [quoteId, s.id, s.provider_id, live ? null : card!.id, termsVersion, override?.id ?? null, breakdown.zoneCode, s.origin_area, s.destination_zone_id, JSON.stringify(breakdown), breakdown.totalKobo, breakdown.providerCostKobo, expiresAt, by]);
        await t.query('UPDATE shipments SET accepted_quote_id=NULL,provider_accepted_at=NULL,provider_accepted_by=NULL,provider_acceptance_reference=NULL WHERE id=$1', [s.id]);
        if (late) return { ...(await event(t, s, by, by ? 'admin' : 'system', 'quote_issued', s.state, `Post-payment provider quote ${breakdown.totalKobo / 100} NGN; customer price unchanged.`)), quote: { id: quoteId, totalKobo: breakdown.totalKobo, expiresAt, breakdown } };
        assertTransition(s.state === 'awaiting_logistics_acceptance' ? 'awaiting_logistics_quotation' : s.state, 'awaiting_logistics_acceptance', 'admin', { quoteIssued: true });
        const result = await event(t, s, by, by ? 'admin' : 'system', 'quote_issued', 'awaiting_logistics_acceptance', `Quote ${breakdown.totalKobo / 100} NGN${unconfirmed.length ? ' (based on unconfirmed terms)' : ''}.`);
        return { ...result, quote: { id: quoteId, totalKobo: breakdown.totalKobo, expiresAt, breakdown } };
      });
    },
    async approveRisk(secret: string | undefined, id: string, input: Record<string, unknown>) {
      const note = text(input.note, 'risk review note', 10, 1000);
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const s = await lockShipment(t, id, input.version);
        if (s.risk_class === 'blocked') fail(409, 'PARCEL_BLOCKED', 'Restricted parcels cannot be shipped.');
        if (s.declared_value_kobo === null) fail(409, 'DECLARED_VALUE_REQUIRED', 'Every parcel needs a declared value.');
        const approval = optionalText(input.providerApprovalReference, 'provider approval reference', 3, 200), insurance = optionalText(input.insuranceNote, 'risk or insurance arrangement', 10, 1000);
        if (s.high_value && (!approval || !insurance)) fail(400, 'PROVIDER_APPROVAL_REQUIRED', 'High-value parcels need the provider’s documented approval and the risk or insurance arrangement.');
        await t.query('UPDATE shipments SET risk_approved_at=now(),risk_approved_by=$2,risk_note=$3,provider_approval_reference=coalesce($4,provider_approval_reference),insurance_note=coalesce($5,insurance_note) WHERE id=$1', [s.id, by, note, approval, insurance]);
        return event(t, s, by, 'admin', 'risk_approved', s.state, note);
      });
    },
    async recordProviderAcceptance(secret: Operator, id: string, input: Record<string, unknown>) {
      const reference = text(input.providerReference, 'provider acceptance reference', 3, 200);
      if (input.declaredValueAccepted !== true) fail(400, 'DECLARED_VALUE_UNCONFIRMED', 'The provider must accept the declared value.');
      const windowStart = date(input.windowStart, 'delivery window start'), windowEnd = date(input.windowEnd, 'delivery window end');
      if (windowEnd <= windowStart) fail(400, 'INVALID_INPUT', 'Delivery window must end after it starts.');
      return tx(async t => {
        const by = await operator(t, secret);
        const s = await lockShipment(t, id, input.version);
        const late = LATE_QUOTE_STATES.has(s.state) && !s.accepted_quote_id;
        if (s.state !== 'awaiting_logistics_acceptance' && !late) fail(409, 'INVALID_STATE', 'This shipment is not awaiting provider acceptance.');
        const q = await latestQuote(t, s.id);
        if (!q || q.id !== uuid(input.quoteId)) fail(409, 'QUOTE_CHANGED', 'Accept the latest quote.');
        if (new Date(q.expires_at).getTime() <= now()) fail(409, 'QUOTE_EXPIRED', 'This quote expired. Issue a new one.');
        if (s.declared_value_kobo === null) fail(409, 'DECLARED_VALUE_REQUIRED', 'Every parcel needs a declared value.');
        const { version: termsVersion, terms } = await currentTerms(t, s.provider_id);
        // Liability terms must be contractually settled, or an explicit admin override is recorded.
        const override = optionalText(input.termsOverrideReason, 'override reason', 10, 500) ?? undefined;
        termValue(terms, 'declaredValueLimitKobo', { requireSettled: true, overrideReason: override });
        termValue(terms, 'fallbackCompensationKobo', { requireSettled: true, overrideReason: override });
        await t.query('UPDATE shipments SET accepted_quote_id=$2,provider_accepted_at=now(),provider_accepted_by=$3,provider_acceptance_reference=$4,declared_value_confirmed_at=now(),declared_value_confirmed_by=$3,liability_terms_version=$5,window_start=$6,window_end=$7 WHERE id=$1',
          [s.id, q.id, by, reference, termsVersion, windowStart, windowEnd]);
        const fresh = await lockShipment(t, s.id);
        if (late) return event(t, s, by, by ? 'admin' : 'system', 'provider_accepted', s.state, `Provider ref ${reference}${override ? `; unconfirmed terms override: ${override}` : ''}`);
        assertTransition(s.state, 'ready_for_payment', 'admin', { quoteIssued: true, providerAccepted: true, declaredValueConfirmed: true, riskCleared: riskCleared(fresh, 'acceptance') });
        return event(t, s, by, by ? 'admin' : 'system', 'provider_accepted', 'ready_for_payment', `Provider ref ${reference}${override ? `; unconfirmed terms override: ${override}` : ''}`);
      });
    },
    async amendQuote(secret: string | undefined, id: string, input: Record<string, unknown>) {
      const reason = text(input.reason, 'amendment reason', 10, 500);
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const s = await lockShipment(t, id, input.version);
        const accepted = await quoteById(t, s.accepted_quote_id);
        if (!accepted) fail(409, 'QUOTE_NOT_ACCEPTED', 'Only an accepted quote can be amended.');
        if (['delivery_verified', 'returned', 'cancelled'].includes(s.state)) fail(409, 'INVALID_STATE', 'This shipment is closed.');
        const quoteId = randomUUID();
        if (s.state === 'ready_for_payment') {
          // Before payment: a new customer price; the provider must accept again (and, with the checkout gate, the customer).
          const total = int(input.totalKobo, 'new delivery total', 0), cost = input.providerCostKobo === undefined ? Number(accepted.provider_cost_kobo) : int(input.providerCostKobo, 'provider cost', 0);
          const breakdown = { ...accepted.breakdown, amendedFromTotalKobo: Number(accepted.total_kobo), totalKobo: total, providerCostKobo: cost, amendment: reason };
          const { terms } = await currentTerms(t, s.provider_id);
          await t.query('INSERT INTO shipment_quotes(id,shipment_id,provider_id,rate_card_id,terms_version,route_override_id,zone_code,origin_area,destination_zone_id,breakdown,total_kobo,provider_cost_kobo,expires_at,amends_quote_id,amendment_reason,created_by) SELECT $1,shipment_id,$2,rate_card_id,terms_version,route_override_id,zone_code,origin_area,destination_zone_id,$3,$4,$5,$6,id,$7,$8 FROM shipment_quotes WHERE id=$9',
            [quoteId, s.provider_id, JSON.stringify(breakdown), total, cost, new Date(now() + terms.quoteValidityMinutes.value * 60000), reason, by, accepted.id]);
          await t.query('UPDATE shipments SET accepted_quote_id=NULL,provider_accepted_at=NULL,provider_accepted_by=NULL,provider_acceptance_reference=NULL WHERE id=$1', [s.id]);
          // Re-acceptance happens on the new quote: back through quotation to acceptance.
          assertTransition(s.state, 'awaiting_logistics_quotation', 'admin', { reason });
          await event(t, s, by, 'admin', 'quote_amended', 'awaiting_logistics_quotation', reason);
          const mid = await lockShipment(t, s.id);
          return event(t, mid, by, 'admin', 'quote_issued', 'awaiting_logistics_acceptance', `Amended quote ${total / 100} NGN.`).then(r => ({ ...r, quoteId }));
        }
        if (PRE_PAYMENT_STATES.has(s.state)) fail(409, 'INVALID_STATE', 'Issue a new quote instead.');
        // After payment the customer's price is fixed; only Fendora's provider cost may be amended
        // (extra customer charges go through the additional-charge approval workflow).
        const cost = int(input.providerCostKobo, 'provider cost', 0);
        const breakdown = { ...accepted.breakdown, amendedFromProviderCostKobo: Number(accepted.provider_cost_kobo), providerCostKobo: cost, amendment: reason };
        await t.query('INSERT INTO shipment_quotes(id,shipment_id,provider_id,rate_card_id,terms_version,route_override_id,zone_code,origin_area,destination_zone_id,breakdown,total_kobo,provider_cost_kobo,expires_at,amends_quote_id,amendment_reason,created_by) SELECT $1,shipment_id,$2,rate_card_id,terms_version,route_override_id,zone_code,origin_area,destination_zone_id,$3,total_kobo,$4,expires_at,id,$5,$6 FROM shipment_quotes WHERE id=$7',
          [quoteId, s.provider_id, JSON.stringify(breakdown), cost, reason, by, accepted.id]);
        await t.query('UPDATE shipments SET accepted_quote_id=$2 WHERE id=$1', [s.id, quoteId]);
        return event(t, s, by, 'admin', 'provider_cost_amended', s.state, reason).then(r => ({ ...r, quoteId }));
      });
    },
    async reassignProvider(secret: Operator, id: string, input: Record<string, unknown>) {
      const reason = text(input.reason, 'reason', 10, 500), providerId = text(input.providerId, 'provider', 2, 40);
      return tx(async t => {
        const by = await operator(t, secret);
        const s = await lockShipment(t, id, input.version);
        if (s.provider_id === providerId) fail(409, 'SAME_PROVIDER', 'The shipment already uses this provider.');
        if (RIDER_ENGAGED_STATES.has(s.state) || ['delivery_verified', 'returned', 'cancelled'].includes(s.state)) fail(409, 'INVALID_STATE', 'Cancel the provider booking or open an incident before reassigning.');
        // One courier at a time: an open or unexplained booking must be cancelled or resolved first.
        const open = await openApiBooking(t, s.id);
        if (open) fail(409, open.status === 'confirmed' ? 'BOOKING_OPEN' : 'BOOKING_UNRESOLVED', open.status === 'confirmed' ? 'Cancel the current courier booking before choosing another courier.' : 'A booking attempt has an unknown outcome. Resolve it before choosing another courier.');
        if (s.booking_reference) fail(409, 'BOOKING_OPEN', 'This shipment has a booking reference. Cancel that booking first.');
        if (s.bundle_id) fail(409, 'IN_BUNDLE', 'This parcel is part of a combined delivery. Split the combined delivery before changing its courier.');
        await provider(t, providerId);
        const { terms } = await currentTerms(t, providerId);
        const risk = parcelRisk(s, terms);
        const prePayment = PRE_PAYMENT_STATES.has(s.state);
        await t.query(`UPDATE shipments SET provider_id=$2,booking_reference=NULL,private_rider=NULL,booked_at=NULL,provider_approval_reference=NULL,insurance_note=NULL,risk_approved_at=NULL,risk_approved_by=NULL,risk_note=NULL,risk_class=$3,risk_reasons=$4,high_value=$5,declared_value_confirmed_at=NULL,declared_value_confirmed_by=NULL,liability_terms_version=NULL${prePayment ? ',accepted_quote_id=NULL,provider_accepted_at=NULL,provider_accepted_by=NULL,provider_acceptance_reference=NULL' : ''} WHERE id=$1`,
          [s.id, providerId, risk.riskClass, JSON.stringify(risk.reasons), risk.highValue]);
        const to: ShipmentState = prePayment && s.state !== 'awaiting_vendor_confirmation' ? 'awaiting_logistics_quotation' : s.state;
        if (to !== s.state) assertTransition(s.state, to, 'admin', { reason });
        // After payment the customer price stands; record the new provider's cost with amendQuote before dispatch.
        return event(t, s, by, by ? 'admin' : 'system', 'provider_reassigned', to, `${s.provider_id} → ${providerId}: ${reason}`);
      });
    },
    async transition(secret: string | undefined, id: string, input: Record<string, unknown>, role: 'admin' | 'vendor' = 'admin') {
      if (!isShipmentState(input.to)) fail(400, 'INVALID_INPUT', 'Choose the next shipment state.');
      const to = input.to, reason = optionalText(input.reason, 'reason', 5, 1000) ?? undefined;
      return tx(async t => {
        const by = await actor(t, secret, role);
        const s = await lockShipment(t, id, input.version);
        const o = await order(t, s.order_id);
        if (role === 'vendor' && o.vendor_id !== by) fail(404, 'NOT_FOUND', 'Shipment not found.');
        if (role === 'admin' && (by === o.customer_id || by === o.vendor_id)) fail(403, 'SELF_REVIEW', 'Another operator must handle this order.');
        const files = await evidence(t, input.evidenceUploadIds);
        const occurredAt = input.occurredAt === undefined ? undefined : date(input.occurredAt, 'time');
        if (occurredAt && occurredAt.getTime() > now() + 5 * 60000) fail(400, 'INVALID_INPUT', 'The time cannot be in the future.');
        let bookingRecorded = !!(s.booking_reference && s.private_rider);
        if (to === 'rider_assigned' && role === 'admin' && input.bookingReference !== undefined) {
          const p = await provider(t, s.provider_id);
          const booked = await adapterFor(p.booking_mode).book({ shipmentReference: s.reference, bookingReference: input.bookingReference as string, riderName: input.riderName as string, riderPhone: input.riderPhone as string, riderIdReference: input.riderIdReference as string });
          if (!booked.rider) fail(400, 'RIDER_REQUIRED', 'Record the rider’s name, phone and ID reference.');
          // A rider can only be recorded against the API booking already made, never a second one.
          const open = await openApiBooking(t, s.id);
          if (open && open.status !== 'confirmed') fail(409, 'BOOKING_UNRESOLVED', 'An API booking attempt has an unknown outcome. Resolve it before recording a rider.');
          if (open && ![open.provider_order_id, open.tracking_number, s.booking_reference].includes(booked.bookingReference)) fail(409, 'DUPLICATE_BOOKING', `This shipment is already booked as ${open.tracking_number ?? open.provider_order_id}. Use that reference, or cancel the booking first.`);
          const clash = (await t.query<{ id: string; bundle_id: string | null }>('SELECT id,bundle_id FROM shipments WHERE provider_id=$1 AND (booking_reference=$2 OR booking_reference LIKE $4) AND id<>$3', [s.provider_id, booked.bookingReference, s.id, `${booked.bookingReference.replace(/[%_\\]/g, '')}+%`])).rows;
          // Parcels of one combined delivery share the courier's trip reference: each keeps it with its own suffix.
          const sameTrip = clash.length > 0 && !!s.bundle_id && clash.every(c => c.bundle_id === s.bundle_id);
          if (clash.length && !sameTrip) fail(409, 'DUPLICATE_BOOKING', 'This provider booking reference is already used by another shipment.');
          const ref = sameTrip && s.booking_reference !== booked.bookingReference ? (s.booking_reference?.startsWith(`${booked.bookingReference}+`) ? s.booking_reference : `${booked.bookingReference}+${s.reference}`) : booked.bookingReference;
          await t.query('UPDATE shipments SET booking_reference=$2,private_rider=$3,booked_at=now() WHERE id=$1', [s.id, ref, seal(booked.rider, key)]);
          bookingRecorded = true;
        }
        // A photo of the recipient is only ever recorded when the sender said the recipient agreed.
        if (input.includesRecipientPhoto === true && !(await recipientPlan(t, s.order_id)).photoConsent) fail(409, 'PHOTO_CONSENT_REQUIRED', 'The sender did not give consent for a photo of the recipient. Use a photo of the parcel at the door instead.');
        const exceptionApproved = to === 'delivery_verified' && input.exceptionApproved === true && files.length > 0 && !!reason;
        const recipientConfirmation = to === 'delivery_verified' && ((input.recipientConfirmation === 'signature' && files.length > 0) || (input.recipientConfirmation === 'code' && !!s.delivery_code_verified_at));
        const facts: TransitionFacts = {
          orderReserved: ['reserved', 'awaiting_payment', 'confirmed', 'preparing', 'ready_for_dispatch', 'out_for_delivery', 'delivered'].includes(o.state),
          quoteIssued: await quoteCurrent(t, s, !PRE_PAYMENT_STATES.has(s.state) || to === 'paid'),
          providerAccepted: !!s.provider_accepted_at, declaredValueConfirmed: !!s.declared_value_confirmed_at, riskCleared: riskCleared(s),
          paymentVerified: o.payment_verified, preparationComplete: await preparationComplete(t, s), bookingRecorded,
          pickupEvidence: to === 'collected' && files.length > 0, deliveryEvidence: to === 'delivered_pending_verification' && files.length > 0,
          recipientConfirmation, exceptionApproved, returnEvidence: to === 'returned' && files.length > 0, reason,
        };
        assertTransition(s.state, to, role, facts);
        if (to === 'ready_for_pickup' && s.state === 'rider_assigned') await t.query('UPDATE shipments SET booking_reference=NULL,private_rider=NULL,booked_at=NULL WHERE id=$1', [s.id]);
        // The customer gets a 6-digit delivery code once a rider is booked; the recipient (or, for a surprise, the sender) gives it at handover.
        if (to === 'rider_assigned' && !s.delivery_code) await t.query('UPDATE shipments SET delivery_code=$2,delivery_code_issued_at=now(),delivery_code_attempts=0,delivery_code_verified_at=NULL WHERE id=$1', [s.id, seal({ code: String(randomInt(0, 1_000_000)).padStart(6, '0') }, key)]);
        const at = occurredAt ?? new Date(now());
        if (to === 'collected') await t.query('UPDATE shipments SET collected_at=$2 WHERE id=$1', [s.id, at]);
        if (to === 'delivered_pending_verification') await t.query('UPDATE shipments SET delivered_at=$2 WHERE id=$1', [s.id, at]);
        if (to === 'delivery_verified') await t.query('UPDATE shipments SET verified_at=now(),verified_by=$2 WHERE id=$1', [s.id, by]);
        const type = to === 'delivery_verified' ? (exceptionApproved && !recipientConfirmation ? 'delivery_exception_approved' : 'delivery_verified') : `moved_to_${to}`;
        const how = to === 'delivery_verified' && recipientConfirmation ? (input.recipientConfirmation === 'code' ? 'Recipient gave the delivery code.' : 'Recipient signature recorded.') : '';
        const photo = input.includesRecipientPhoto === true ? 'Includes a consented photo of the recipient.' : '';
        const recorded = await event(t, s, by, role, type, to, [reason, how, photo].filter(Boolean).join(' '), files, occurredAt);
        // Only an independently verified delivery (recipient code, signature or approved exception) can make vendor earnings payable.
        if (['delivery_verified', 'delivery_failed', 'returned', 'cancelled', 'incident_under_investigation'].includes(to)) await payoutHook(t, s.order_id, by, `Shipment ${to.replaceAll('_', ' ')}.`);
        return recorded;
      });
    },

    /** Admin types the code the rider reports. Each wrong try is counted and kept, even though the answer is "no". */
    async checkDeliveryCode(secret: string | undefined, id: string, input: Record<string, unknown>) {
      const code = typeof input.code === 'string' ? input.code.replace(/\s/g, '') : '';
      if (!/^\d{6}$/.test(code)) fail(400, 'INVALID_INPUT', 'Enter the 6-digit delivery code.');
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const s = await lockShipment(t, id, input.version);
        const o = await order(t, s.order_id);
        if (by === o.customer_id || by === o.vendor_id) fail(403, 'SELF_REVIEW', 'Another operator must handle this order.');
        if (!['delivered_pending_verification', 'incident_under_investigation'].includes(s.state)) fail(409, 'INVALID_STATE', 'Record the rider’s delivery report first.');
        if (!s.delivery_code) fail(409, 'CODE_NOT_ISSUED', 'No delivery code was issued for this shipment. Use a signature or an approved exception.');
        if (s.delivery_code_verified_at) return { ...(await event(t, s, by, 'admin', 'delivery_code_checked', s.state, 'Code already confirmed.')), matched: true, attemptsLeft: codeStatus(s).attemptsLeft };
        if (s.delivery_code_attempts >= DELIVERY_CODE_ATTEMPTS) fail(409, 'CODE_LOCKED', 'Too many wrong codes. Use a signature or an approved documented exception.');
        const matched = (unseal(s.delivery_code, key) as { code: string }).code === code;
        await t.query(`UPDATE shipments SET delivery_code_attempts=delivery_code_attempts+1${matched ? ',delivery_code_verified_at=now()' : ''} WHERE id=$1`, [s.id]);
        const attemptsLeft = Math.max(0, DELIVERY_CODE_ATTEMPTS - s.delivery_code_attempts - 1);
        const result = await event(t, s, by, 'admin', matched ? 'delivery_code_confirmed' : 'delivery_code_wrong', s.state, matched ? 'Delivery code matched.' : `Wrong delivery code (${attemptsLeft} tries left).`);
        return { ...result, matched, attemptsLeft };
      });
    },
    /** The customer's own view: progress and, once a rider is booked, the delivery code. Never rider phone or provider cost. */
    async customerView(secret: string | undefined, orderId: string) {
      return tx(async t => {
        const by = await actor(t, secret, 'customer');
        const s = (await t.query<ShipmentRow & { customer_id: string; provider_name: string }>('SELECT s.*,o.customer_id,p.name AS provider_name FROM shipments s JOIN order_requests o ON o.id=s.order_id JOIN logistics_providers p ON p.id=s.provider_id WHERE s.order_id=$1', [uuid(orderId)])).rows[0];
        if (!s || s.customer_id !== by) return { shipment: null };
        const showCode = !!s.delivery_code && !s.delivery_code_verified_at && CODE_VISIBLE_STATES.has(s.state);
        // The courier's own handover PIN goes to the paying customer only, while it is still needed.
        const showPin = !!s.provider_pin_sealed && CODE_VISIBLE_STATES.has(s.state) && s.provider_status !== 'DELIVERED' && s.provider_status !== 'CANCELLED';
        return { shipment: { courier: s.booking_reference || s.private_rider ? { name: s.provider_name, status: courierStatusText(s.provider_status, 'customer') } : null, courierPin: showPin ? (unseal(s.provider_pin_sealed!, key) as { pin: string }).pin : null,
          reference: s.reference, state: s.state, deliveryMode: s.delivery_mode, windowStart: s.window_start, windowEnd: s.window_end,
          deliveryCode: showCode ? (unseal(s.delivery_code!, key) as { code: string }).code : null, codeConfirmed: !!s.delivery_code_verified_at,
          collectedAt: s.collected_at, deliveredAt: s.delivered_at, verifiedAt: s.verified_at } };
      });
    },

    // ---------- reads ----------
    async list(secret: string | undefined, query: URLSearchParams) {
      const buckets: Record<string, string> = {
        active: "state NOT IN ('delivery_verified','returned','cancelled')",
        pending_quotes: "state IN ('awaiting_logistics_quotation','awaiting_logistics_acceptance')",
        awaiting_pickup: "state IN ('ready_for_pickup','rider_assigned')",
        in_delivery: "state IN ('collected','in_transit','delivered_pending_verification')",
        verified: "state='delivery_verified'",
        exceptions: "state IN ('delivery_failed','return_requested','incident_under_investigation')",
        high_value: "high_value AND state NOT IN ('delivery_verified','returned','cancelled')",
        all: 'true',
      };
      const bucket = query.get('bucket') ?? 'active';
      if (!buckets[bucket]) fail(400, 'INVALID_INPUT', 'Unknown shipment list.');
      const after = query.get('after'); if (after) uuid(after);
      const limit = Math.min(50, Math.max(1, Number(query.get('limit') ?? '25') || 25));
      return tx(async t => {
        await actor(t, secret, 'admin');
        const rows = (await t.query<ShipmentRow>(`SELECT * FROM shipments WHERE ${buckets[bucket]} AND ($1::uuid IS NULL OR id>$1) ORDER BY id LIMIT $2`, [after, limit + 1])).rows;
        const counts = (await t.query<{ bucket: string; n: string }>(`SELECT b.bucket,count(s.id) AS n FROM (VALUES ${Object.keys(buckets).filter(b => b !== 'all').map(b => `('${b}')`).join(',')}) b(bucket) LEFT JOIN shipments s ON CASE b.bucket ${Object.entries(buckets).filter(([b]) => b !== 'all').map(([b, sql]) => `WHEN '${b}' THEN ${sql.replaceAll('state', 's.state').replaceAll('high_value', 's.high_value')}`).join(' ')} END GROUP BY b.bucket`)).rows;
        return { shipments: rows.slice(0, limit).map(presentAdmin), nextCursor: rows.length > limit ? rows[limit - 1].id : null, counts: Object.fromEntries(counts.map(c => [c.bucket, Number(c.n)])) };
      });
    },
    /** Provider performance and delivery margin from shipments (one grouped query). */
    async summary(secret: string | undefined) {
      return tx(async t => {
        await actor(t, secret, 'admin');
        const rows = (await t.query<{ provider_id: string; total: string; verified: string; failed: string; incidents: string; active: string; avg_minutes: string | null; customer_kobo: string | null; provider_kobo: string | null }>(
          `SELECT s.provider_id,count(*) AS total,
             count(*) FILTER (WHERE s.state='delivery_verified') AS verified,
             count(*) FILTER (WHERE EXISTS(SELECT 1 FROM shipment_events e WHERE e.shipment_id=s.id AND e.to_state='delivery_failed')) AS failed,
             count(*) FILTER (WHERE EXISTS(SELECT 1 FROM shipment_events e WHERE e.shipment_id=s.id AND e.to_state='incident_under_investigation') OR EXISTS(SELECT 1 FROM logistics_incidents i WHERE i.shipment_id=s.id)) AS incidents,
             count(*) FILTER (WHERE s.state NOT IN ('delivery_verified','returned','cancelled')) AS active,
             avg(extract(epoch FROM (s.delivered_at-s.collected_at))/60) FILTER (WHERE s.delivered_at IS NOT NULL AND s.collected_at IS NOT NULL) AS avg_minutes,
             sum(q.total_kobo) FILTER (WHERE s.state='delivery_verified') AS customer_kobo,
             sum(q.provider_cost_kobo) FILTER (WHERE s.state='delivery_verified') AS provider_kobo
           FROM shipments s LEFT JOIN shipment_quotes q ON q.id=s.accepted_quote_id GROUP BY s.provider_id ORDER BY s.provider_id`)).rows;
        return { providers: rows.map(r => ({ providerId: r.provider_id, total: Number(r.total), verified: Number(r.verified), failed: Number(r.failed), incidents: Number(r.incidents), active: Number(r.active),
          averageTransitMinutes: r.avg_minutes === null ? null : Math.round(Number(r.avg_minutes)),
          deliveryRevenueKobo: Number(r.customer_kobo ?? 0), providerCostKobo: Number(r.provider_kobo ?? 0), deliveryMarginKobo: Number(r.customer_kobo ?? 0) - Number(r.provider_kobo ?? 0) })) };
      });
    },
    async detail(secret: string | undefined, id: string) {
      return tx(async t => {
        await actor(t, secret, 'admin');
        const s = (await t.query<ShipmentRow>('SELECT * FROM shipments WHERE id=$1', [uuid(id)])).rows[0];
        if (!s) fail(404, 'NOT_FOUND', 'Shipment not found.');
        const quotes = (await t.query<QuoteRow>('SELECT * FROM shipment_quotes WHERE shipment_id=$1 ORDER BY created_at DESC,id DESC LIMIT 50', [s.id])).rows.map(presentQuote);
        const events = (await t.query('SELECT id,shipment_version AS version,actor_id AS "actorId",actor_role AS "actorRole",event_type AS type,from_state AS "from",to_state AS "to",custodian,note,evidence_upload_ids AS "evidenceUploadIds",occurred_at AS "occurredAt",created_at AS "createdAt" FROM shipment_events WHERE shipment_id=$1 ORDER BY shipment_version', [s.id])).rows;
        const prep = checklist(await preparationEntries(t, s.id));
        const plan = await recipientPlan(t, s.order_id);
        const recipient = { name: plan.recipientName ?? null, phone: plan.phone ?? null, address: plan.address ?? null, landmark: plan.landmark || null, mapLocation: plan.mapLocation || null, mapFromRecipient: plan.pointFrom === 'recipient', instructions: plan.instructions || null, area: plan.city ?? null,
          deliveryMode: plan.deliveryMode ?? 'standard', preferredTime: plan.preferredTime || null, contactBeforeArrival: plan.contactBeforeArrival ?? 'recipient', senderPhone: plan.senderPhone || null, photoConsent: plan.photoConsent === true };
        return { shipment: presentAdmin(s), quotes, events, preparation: prep.tasks, preparationComplete: await preparationComplete(t, s), riskCleared: riskCleared(s), recipient, deliveryCode: codeStatus(s) };
      });
    },
    async pickupArea(secret: string | undefined) {
      return tx(async t => {
        const by = await actor(t, secret, 'vendor');
        const row = (await t.query<{ area: string; version: number; private_point: string | null }>('SELECT area,version,private_point FROM vendor_pickup_areas WHERE vendor_user_id=$1', [by])).rows[0];
        return { area: row?.area ?? null, version: row?.version ?? null, hasPoint: !!row?.private_point };
      });
    },
    /** mapLocation is optional: a pasted map link or "lat, lng". Left out, a saved pin is kept while it still fits the area. */
    async savePickupArea(secret: string | undefined, input: Record<string, unknown>) {
      const area = text(input.area, 'pickup area', 2, 120), given = optionalText(input.mapLocation, 'map location', 5, 2000), pin = given ? parseMapPoint(given) : null;
      if (given && !pin) fail(400, 'INVALID_MAP_LOCATION', 'That location could not be read. Use the button at your shop, or paste a location shared from WhatsApp or Google Maps.');
      if (pin && !fitsArea(pin, area)) fail(400, 'MAP_LOCATION_TOO_FAR', `That location is far from ${area}. Check the area and the location.`);
      return tx(async t => {
        const by = await actor(t, secret, 'vendor');
        const row = (await t.query<{ version: number; private_point: string | null }>('SELECT version,private_point FROM vendor_pickup_areas WHERE vendor_user_id=$1 FOR UPDATE', [by])).rows[0];
        const kept = row?.private_point && fitsArea(unseal(row.private_point, key) as LatLng, area) ? row.private_point : null, sealed = pin ? seal(pin, key) : kept;
        if (row) {
          if (row.version !== int(input.version, 'version')) fail(409, 'STALE_VERSION', 'Reload before saving.');
          await t.query('UPDATE vendor_pickup_areas SET area=$2,private_point=$3,version=version+1,updated_at=now() WHERE vendor_user_id=$1', [by, area, sealed]);
        } else await t.query('INSERT INTO vendor_pickup_areas(vendor_user_id,area,private_point) VALUES($1,$2,$3)', [by, area, sealed]);
        // Shipments not yet quoted pick up the new area; quoted ones keep the verified origin.
        await t.query("UPDATE shipments s SET origin_area=$2,origin_verified_at=NULL,origin_verified_by=NULL,updated_at=now() FROM order_requests o WHERE o.id=s.order_id AND o.vendor_id=$1 AND s.state IN ('awaiting_vendor_confirmation','awaiting_logistics_quotation') AND s.origin_area IS DISTINCT FROM $2", [by, area]);
        return { area, version: row ? row.version + 1 : 0, hasPoint: !!sealed };
      });
    },
    /** Records one preparation task (vendor for own shipments, or an admin on their behalf). */
    async recordPreparation(secret: string | undefined, id: string, input: Record<string, unknown>, role: 'vendor' | 'admin') {
      return tx(async t => {
        const by = await actor(t, secret, role);
        const s = await lockShipment(t, id, input.version);
        const o = await order(t, s.order_id);
        if (role === 'vendor' && o.vendor_id !== by) fail(404, 'NOT_FOUND', 'Shipment not found.');
        if (s.state !== 'preparing_parcel') fail(409, 'INVALID_STATE', 'Start preparation before recording the checklist.');
        const raw = input.uploadIds === undefined ? [] : input.uploadIds;
        if (!Array.isArray(raw) || raw.length > 10) fail(400, 'INVALID_INPUT', 'Attach up to 10 photos.');
        const uploadIds = [...new Set(raw.map(uuid))];
        if (uploadIds.length) {
          // Vendors attach only their own private parcel photos; admins may attach parcel or proof photos.
          const ok = (await t.query<{ id: string }>(role === 'vendor'
            ? "SELECT id FROM uploads WHERE id=ANY($1::uuid[]) AND purpose='parcel' AND owner_id=$2 AND status<>'rejected'"
            : "SELECT id FROM uploads WHERE id=ANY($1::uuid[]) AND purpose IN ('parcel','proof') AND status<>'rejected' AND $2::uuid IS NOT NULL", [uploadIds, by])).rows.length;
          if (ok !== uploadIds.length) fail(400, 'EVIDENCE_NOT_FOUND', 'Upload each photo before attaching it.');
        }
        const { task, data } = preparationData(input.task, input, uploadIds, { shipmentReference: s.reference });
        if (task === 'readiness_confirmation') canConfirmReadiness(await preparationEntries(t, s.id));
        // Keep the clock strictly increasing per shipment so "latest entry" ordering is unambiguous.
        const last = (await t.query<{ at: Date | null }>('SELECT max(created_at) AS at FROM shipment_preparation_entries WHERE shipment_id=$1', [s.id])).rows[0].at;
        const at = new Date(Math.max(now(), last ? new Date(last).getTime() + 1 : 0));
        await t.query('INSERT INTO shipment_preparation_entries(id,shipment_id,task,data,upload_ids,actor_id,actor_role,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [randomUUID(), s.id, task, JSON.stringify(data), uploadIds, by, role, at]);
        if (task === 'weight_dimensions') {
          const { terms } = await currentTerms(t, s.provider_id);
          const [l, w, h] = data.dimensionsMm!;
          const risk = parcelRisk({ ...s, weight_grams: data.weightGrams!, length_mm: l, width_mm: w, height_mm: h }, terms);
          const changed = s.weight_grams !== data.weightGrams || s.length_mm !== l || s.width_mm !== w || s.height_mm !== h;
          await t.query(`UPDATE shipments SET weight_grams=$2,length_mm=$3,width_mm=$4,height_mm=$5,risk_class=$6,risk_reasons=$7,high_value=$8${changed ? ',risk_approved_at=NULL,risk_approved_by=NULL,risk_note=NULL' : ''} WHERE id=$1`,
            [s.id, data.weightGrams, l, w, h, risk.riskClass, JSON.stringify(risk.reasons), risk.highValue]);
        }
        const result = await event(t, s, by, role, `preparation_${task}`, s.state, '', uploadIds);
        return { ...result, task, complete: checklist(await preparationEntries(t, s.id)).complete };
      });
    },
    /** Vendors see only what they need to hand the parcel over: no recipient, price or rider phone. */
    async vendorView(secret: string | undefined, orderId: string) {
      return tx(async t => {
        const by = await actor(t, secret, 'vendor');
        const s = (await t.query<ShipmentRow & { vendor_id: string; provider_name: string }>('SELECT s.*,o.vendor_id,p.name AS provider_name FROM shipments s JOIN order_requests o ON o.id=s.order_id JOIN logistics_providers p ON p.id=s.provider_id WHERE s.order_id=$1', [uuid(orderId)])).rows[0];
        if (!s || s.vendor_id !== by) fail(404, 'NOT_FOUND', 'Shipment not found.');
        const rider = s.private_rider ? unseal(s.private_rider, key) as { name: string; idReference: string } : null;
        const prep = checklist(await preparationEntries(t, s.id));
        return { preparation: prep.tasks.map(task => ({ code: task.code, label: task.label, help: task.help, done: task.done, entry: task.entry ? { data: task.entry.data, uploadIds: task.entry.uploadIds, createdAt: task.entry.createdAt } : null })), preparationComplete: prep.complete,
          id: s.id, reference: s.reference, state: s.state, version: s.version, windowStart: s.window_start, windowEnd: s.window_end,
          weightGrams: s.weight_grams, dimensionsMm: s.length_mm ? [s.length_mm, s.width_mm, s.height_mm] : null,
          courier: s.booking_reference ? { name: s.provider_name, status: courierStatusText(s.provider_status, 'vendor') } : null,
          bookingReference: s.booking_reference, rider: rider ? { name: rider.name, idReference: rider.idReference } : null,
          // Surprise gifts: nothing on or in the parcel may reveal the sender, the price or Fendora's invoice.
          deliveryMode: s.delivery_mode, discreet: s.delivery_mode === 'surprise' };
      });
    },
  };
}
