// Provider API bookings, account checks and signed webhooks (JAM-Forte first).
// Off unless LOGISTICS_ENABLED=true (routes) AND, for bookings, LOGISTICS_API_BOOKINGS=true and the
// provider's API row is unpaused. Webhooks are stored and applied whenever LOGISTICS_ENABLED=true so
// existing shipments keep being monitored when new bookings are paused (kill switch).
//
// Booking safety: an attempt row is committed BEFORE the provider is called, and a unique index
// allows one pending/uncertain/confirmed attempt per shipment. A timeout, network error, 5xx or an
// unreadable reply leaves the attempt "uncertain": nothing retries it, and a new attempt is refused
// until an admin checks JAM-Forte's dashboard and records what happened.
import { createHash, randomUUID } from 'node:crypto';
import type { Database, Sql } from './database.ts';
import { actor } from './catalogue.ts';
import { fail, text } from './identity.ts';
import { seal, unseal } from './security.ts';
import { jamForteClient, jamForteConfigFromEnv, parseWebhook, ProviderCallError, redact, verifyJamForteSignature, type JamForteClient, type OrderRequest } from '../logistics/jamforte.ts';
import { PROVIDER_ADAPTERS, isApiAdapter, type ApiAdapter } from '../logistics/providers.ts';

export const apiBookingsEnabled = () => process.env.LOGISTICS_API_BOOKINGS === 'true';
type ApiRow = { provider_id: string; adapter: ApiAdapter; environment: 'sandbox' | 'live'; bookings_paused: boolean; paused_reason: string | null; checked_at: Date | null; billing_mode: string | null; dispatch_suspended: boolean | null; receiver_notifications: { sendEmailToReceiver: boolean | null; sendSmsToReceiver: boolean | null } | null; account_snapshot: unknown; version: number };
type Point = { lat: number; lng: number; address?: string; city?: string; state?: string; contactName?: string; contactPhone?: string };
export type ClientFactory = (adapter: ApiAdapter, environment: 'sandbox' | 'live') => JamForteClient | null;
/** Real clients from Worker secrets. The configured environment must match the provider row (no accidental live calls). */
export const envClients: ClientFactory = (adapter, environment) => {
  if (adapter !== 'jamforte') return null;
  const cfg = jamForteConfigFromEnv();
  return cfg && cfg.environment === environment ? jamForteClient(cfg) : null;
};
const point = (v: unknown, name: string, withAddress: boolean): Point => {
  const p = v && typeof v === 'object' ? v as Record<string, unknown> : {};
  const lat = Number(p.lat), lng = Number(p.lng);
  // Nigeria's bounding box: catches swapped or mistyped coordinates.
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 4 || lat > 14 || lng < 2.5 || lng > 15) fail(400, 'INVALID_INPUT', `Check the ${name} coordinates (Nigeria, decimal degrees).`);
  const out: Point = { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
  if (withAddress) { out.address = text(p.address, `${name} address`, 5, 200); out.city = text(p.city ?? 'Abuja', `${name} city`, 2, 60); out.state = text(p.state ?? 'FCT', `${name} state`, 2, 60);
    // The courier needs a pickup contact (JAM-Forte merchantName/merchantPhone).
    out.contactName = text(p.contactName, `${name} contact name`, 2, 80);
    const phone = String(p.contactPhone ?? '').replace(/[\s-]/g, '');
    if (!/^\+?\d{10,15}$/.test(phone)) fail(400, 'INVALID_INPUT', `Check the ${name} contact phone.`);
    out.contactPhone = phone; }
  return out;
};

export function logisticsApi(db: Database, key: string, clients: ClientFactory = envClients, now: () => number = Date.now) {
  async function apiRow(t: Sql, providerId: string, lock = false) {
    const row = (await t.query<ApiRow>(`SELECT * FROM logistics_provider_api WHERE provider_id=$1${lock ? ' FOR UPDATE' : ''}`, [providerId])).rows[0];
    if (!row || !isApiAdapter(row.adapter)) fail(404, 'PROVIDER_API_NOT_CONFIGURED', 'This provider has no API integration.');
    return row;
  }
  function client(row: ApiRow) {
    const c = clients(row.adapter, row.environment);
    if (!c) fail(503, 'PROVIDER_CREDENTIALS_MISSING', `No ${row.environment} credentials are configured for this provider.`);
    return c;
  }
  async function audit(t: Sql, shipmentId: string, by: string | null, type: string, note: string) {
    const s = (await t.query<{ state: string; version: number }>('SELECT state,version FROM shipments WHERE id=$1 FOR UPDATE', [shipmentId])).rows[0];
    await t.query('UPDATE shipments SET version=version+1,updated_at=now() WHERE id=$1', [shipmentId]);
    await t.query("INSERT INTO shipment_events(id,shipment_id,shipment_version,actor_id,actor_role,event_type,from_state,to_state,note) VALUES($1,$2,$3,$4,$5,$6,$7,$7,$8)",
      [randomUUID(), shipmentId, s.version + 1, by, by ? 'admin' : 'system', type, s.state, note.slice(0, 1000)]);
  }
  const providerFail = (e: unknown): never => {
    if (e instanceof ProviderCallError) fail(e.code === 'PROVIDER_AUTH_FAILED' ? 502 : e.status === 403 || e.code === 'PROVIDER_INSUFFICIENT_BALANCE' ? 409 : 502, e.code, e.message);
    throw e;
  };
  /** Reads pricing model, billing plan and receiver-notification settings; stores a redacted snapshot. */
  async function checkAccount(row: ApiRow) {
    const c = client(row), errors: Record<string, string> = {};
    const pricing = await c.pricing().catch(e => { errors.pricing = e instanceof ProviderCallError ? e.code : 'ERROR'; return null; });
    const notifications = await c.notifications().catch(e => { errors.notifications = e instanceof ProviderCallError ? e.code : 'ERROR'; return null; });
    const billing = await c.billing().catch(e => { errors.billing = e instanceof ProviderCallError ? e.code : 'ERROR'; return null; });
    const mode = pricing?.parsed.billingMode ?? null;
    const wallet = mode === 'PREPAID' ? await c.wallet().catch(e => { errors.wallet = e instanceof ProviderCallError ? e.code : 'ERROR'; return null; }) : null;
    const snapshot = { pricing: pricing?.raw ?? null, billing, wallet: wallet?.raw ?? null, walletBalanceKobo: wallet?.balanceKobo ?? null, errors, environment: row.environment };
    await db.query('UPDATE logistics_provider_api SET checked_at=$2,billing_mode=$3,dispatch_suspended=$4,receiver_notifications=$5,account_snapshot=$6 WHERE provider_id=$1',
      [row.provider_id, new Date(now()), mode, pricing?.parsed.dispatchSuspended ?? null, notifications ? JSON.stringify(notifications.parsed) : null, JSON.stringify(snapshot)]);
    return { pricing: pricing?.parsed ?? null, notifications: notifications?.parsed ?? null, walletBalanceKobo: wallet?.balanceKobo ?? null, errors };
  }

  return {
    /** Admin: integration status, capabilities and last account check. Never returns credentials. */
    async status(secret: string | undefined, providerId: string) {
      await db.transaction(t => actor(t, secret, 'admin'));
      const row = await db.transaction(t => apiRow(t, providerId));
      const open = (await db.query<{ status: string; n: string }>("SELECT status,count(*)::text AS n FROM shipment_api_bookings WHERE provider_id=$1 AND status IN ('pending','uncertain') GROUP BY status", [providerId])).rows;
      const hooks = (await db.query<{ outcome: string; n: string }>("SELECT outcome,count(*)::text AS n FROM logistics_webhook_events WHERE provider_id=$1 AND received_at>now()-interval '7 days' GROUP BY outcome", [providerId])).rows;
      return {
        providerId, adapter: row.adapter, capabilities: PROVIDER_ADAPTERS[row.adapter], environment: row.environment,
        credentialsConfigured: clients(row.adapter, row.environment) !== null, bookingsFlag: apiBookingsEnabled(),
        bookingsPaused: row.bookings_paused, pausedReason: row.paused_reason, version: row.version,
        lastCheck: row.checked_at ? { at: row.checked_at, billingMode: row.billing_mode, dispatchSuspended: row.dispatch_suspended, receiverNotifications: row.receiver_notifications, snapshot: row.account_snapshot } : null,
        openBookings: Object.fromEntries(open.map(r => [r.status, Number(r.n)])), webhooks7d: Object.fromEntries(hooks.map(r => [r.outcome, Number(r.n)])),
      };
    },
    async checkAccount(secret: string | undefined, providerId: string) {
      await db.transaction(t => actor(t, secret, 'admin'));
      return checkAccount(await db.transaction(t => apiRow(t, providerId)));
    },
    /** Kill switch. Pausing never touches existing bookings or webhook processing. */
    async setPaused(secret: string | undefined, providerId: string, input: Record<string, unknown>) {
      return db.transaction(async t => {
        const by = await actor(t, secret, 'admin'), row = await apiRow(t, providerId, true);
        if (input.version !== row.version) fail(409, 'STALE_VERSION', 'Reload and try again.');
        const paused = input.paused === true, reason = paused ? text(input.reason, 'reason', 5, 300) : null;
        if (!paused && input.environment !== row.environment) fail(400, 'ENVIRONMENT_CONFIRMATION', `Type the environment (${row.environment}) to resume bookings.`);
        await t.query('UPDATE logistics_provider_api SET bookings_paused=$2,paused_reason=$3,version=version+1,updated_by=$4,updated_at=now() WHERE provider_id=$1', [providerId, paused, reason, by]);
        return { bookingsPaused: paused, version: row.version + 1 };
      });
    },
    /** Admin records pickup (with address) and delivery coordinates checked on a map. */
    async setPoints(secret: string | undefined, shipmentId: string, input: Record<string, unknown>) {
      return db.transaction(async t => {
        const by = await actor(t, secret, 'admin');
        const s = (await t.query<{ version: number }>('SELECT version FROM shipments WHERE id=$1 FOR UPDATE', [shipmentId])).rows[0];
        if (!s) fail(404, 'NOT_FOUND', 'Shipment not found.');
        if (input.version !== s.version) fail(409, 'STALE_VERSION', 'Reload and try again.');
        const pickup = point(input.pickup, 'pickup', true), delivery = point(input.delivery, 'delivery', false);
        await t.query('UPDATE shipments SET pickup_point=$2,delivery_point=$3 WHERE id=$1', [shipmentId, JSON.stringify(pickup), JSON.stringify(delivery)]);
        await audit(t, shipmentId, by, 'route_points_recorded', `Pickup ${pickup.lat},${pickup.lng}; delivery ${delivery.lat},${delivery.lng}`);
        return { ok: true };
      });
    },
    /** Live provider quote for comparison. Read-only at the provider; records nothing as a price. */
    async providerQuote(secret: string | undefined, shipmentId: string) {
      const s = await db.transaction(async t => { await actor(t, secret, 'admin'); return (await t.query<{ provider_id: string; pickup_point: Point | null; delivery_point: Point | null; weight_grams: number | null; reference: string; provider_cost: string | null }>('SELECT s.provider_id,s.pickup_point,s.delivery_point,s.weight_grams,s.reference,q.provider_cost_kobo AS provider_cost FROM shipments s LEFT JOIN shipment_quotes q ON q.id=s.accepted_quote_id WHERE s.id=$1', [shipmentId])).rows[0]; });
      if (!s) fail(404, 'NOT_FOUND', 'Shipment not found.');
      if (!s.pickup_point || !s.delivery_point || !s.weight_grams) fail(409, 'ROUTE_POINTS_REQUIRED', 'Record pickup and delivery coordinates and the parcel weight first.');
      const row = await db.transaction(t => apiRow(t, s.provider_id));
      const q = await client(row).quote({ pickupLat: s.pickup_point.lat, pickupLng: s.pickup_point.lng, deliveryLat: s.delivery_point.lat, deliveryLng: s.delivery_point.lng, quantity: 1, weightKg: s.weight_grams / 1000, itemName: `Fendora parcel ${s.reference}`, pickupState: s.pickup_point.state ?? 'FCT', deliveryState: 'FCT' }).catch(providerFail);
      return { feeKobo: q.feeKobo, recognised: q.feeKobo !== null, reply: q.feeKobo === null ? q.raw : undefined, acceptedProviderCostKobo: s.provider_cost === null ? null : Number(s.provider_cost) };
    },
    /**
     * Books the shipment with the provider's API. Requires: flags, unpaused provider, shipment
     * ready_for_pickup (stock confirmed, paid, vendor checklist done), accepted quote, cleared risk,
     * confirmed declared value, coordinates, recipient details, provider billing ready, a fresh
     * provider fee not above the accepted provider cost, and, for surprises, receiver SMS/email off.
     */
    async book(secret: string | undefined, shipmentId: string, input: Record<string, unknown>) {
      if (!apiBookingsEnabled()) fail(409, 'API_BOOKINGS_DISABLED', 'API bookings are switched off (LOGISTICS_API_BOOKINGS).');
      const prep = await db.transaction(async t => {
        const by = await actor(t, secret, 'admin');
        const s = (await t.query<{ id: string; order_id: string; provider_id: string; reference: string; state: string; version: number; delivery_mode: string; weight_grams: number | null; accepted_quote_id: string | null; declared_value_confirmed_at: Date | null; risk_class: string; risk_approved_at: Date | null; pickup_point: Point | null; delivery_point: Point | null; payment_verified: boolean; quote_provider: string | null; provider_cost: string | null; booking_reference: string | null }>(
          `SELECT s.*,o.payment_verified,q.provider_id AS quote_provider,q.provider_cost_kobo AS provider_cost FROM shipments s JOIN order_requests o ON o.id=s.order_id
           LEFT JOIN shipment_quotes q ON q.id=s.accepted_quote_id WHERE s.id=$1 FOR UPDATE OF s`, [shipmentId])).rows[0];
        if (!s) fail(404, 'NOT_FOUND', 'Shipment not found.');
        if (input.version !== s.version) fail(409, 'STALE_VERSION', 'Reload and try again.');
        const row = await apiRow(t, s.provider_id, true);
        if (row.bookings_paused) fail(409, 'PROVIDER_BOOKINGS_PAUSED', `New bookings with this provider are paused${row.paused_reason ? `: ${row.paused_reason}` : ''}.`);
        if (!PROVIDER_ADAPTERS[row.adapter].apiBooking) fail(409, 'PROVIDER_API_UNAVAILABLE', 'This provider has no booking API.');
        if (s.state !== 'ready_for_pickup') fail(409, 'NOT_READY_FOR_PICKUP', 'Book only when the vendor has marked the parcel ready for pickup after payment.');
        if (!s.payment_verified) fail(409, 'PAYMENT_REQUIRED', 'Payment must be verified before booking.');
        if (!s.accepted_quote_id || s.quote_provider !== s.provider_id) fail(409, 'QUOTE_REQUIRED', 'Record a provider-accepted quote for this provider first.');
        if (!s.declared_value_confirmed_at) fail(409, 'DECLARED_VALUE_UNCONFIRMED', 'Confirm the declared value first.');
        if (s.risk_class === 'blocked' || (s.risk_class === 'review' && !s.risk_approved_at)) fail(409, 'RISK_REVIEW_REQUIRED', 'This parcel needs an approved risk review first.');
        if (s.booking_reference) fail(409, 'ALREADY_BOOKED', 'This shipment already has a provider booking.');
        if (!s.pickup_point?.address || !s.pickup_point.contactName || !s.pickup_point.contactPhone || !s.delivery_point || !s.weight_grams) fail(409, 'ROUTE_POINTS_REQUIRED', 'Record the pickup address and contact, both sets of coordinates and the parcel weight first.');
        const open = (await t.query<{ status: string }>("SELECT status FROM shipment_api_bookings WHERE shipment_id=$1 AND status IN ('pending','uncertain','confirmed')", [s.id])).rows[0];
        if (open) fail(409, open.status === 'confirmed' ? 'ALREADY_BOOKED' : 'BOOKING_UNRESOLVED', open.status === 'confirmed' ? 'This shipment is already booked.' : 'A previous booking attempt has an unknown outcome. Check the provider dashboard and resolve it first.');
        const delivery = (await t.query<{ private_details: string }>('SELECT private_details FROM order_deliveries WHERE order_id=$1', [s.order_id])).rows[0];
        const plan = (delivery ? unseal(delivery.private_details, key) : {}) as { recipientName?: string; phone?: string; address?: string; city?: string; state?: string; contactBeforeArrival?: string; senderPhone?: string };
        if (!plan.recipientName || !plan.address || !(plan.phone || plan.senderPhone)) fail(409, 'RECIPIENT_DETAILS_REQUIRED', 'The recipient name, address and a phone number are required.');
        // The rider calls whoever the customer chose (a surprise always calls the sender).
        const callPhone = plan.contactBeforeArrival === 'sender' && plan.senderPhone ? plan.senderPhone : (plan.phone ?? plan.senderPhone)!;
        const id = randomUUID();
        await t.query("INSERT INTO shipment_api_bookings(id,shipment_id,provider_id,environment,status,request_digest,requested_by) VALUES($1,$2,$3,$4,'pending','',$5)", [id, s.id, s.provider_id, row.environment, by]);
        await audit(t, s.id, by, 'api_booking_started', `${row.environment} booking attempt ${id}`);
        return { id, by, s, row, plan, callPhone };
      });
      const { id, s, row, plan, callPhone } = prep;
      const finish = async (status: 'failed' | 'uncertain' | 'confirmed', patch: { code?: string; http?: number | null; excerpt?: unknown; fee?: number; providerOrderId?: string | null; tracking?: string | null; payment?: string | null }) => {
        await db.transaction(async t => {
          await t.query('UPDATE shipment_api_bookings SET status=$2,error_code=$3,http_status=$4,response_excerpt=$5,quoted_fee_kobo=coalesce($6,quoted_fee_kobo),provider_order_id=$7,tracking_number=$8,payment_status=$9,resolved_at=CASE WHEN $2 IN (\'failed\',\'confirmed\') THEN now() END WHERE id=$1',
            [id, status, patch.code ?? null, patch.http ?? null, patch.excerpt === undefined ? null : JSON.stringify(patch.excerpt), patch.fee ?? null, patch.providerOrderId ?? null, patch.tracking ?? null, patch.payment ?? null]);
          if (status === 'confirmed') await t.query('UPDATE shipments SET provider_order_id=$2,tracking_number=$3,provider_payment_status=$4,booking_reference=coalesce($2,$3),booked_at=now() WHERE id=$1', [s.id, patch.providerOrderId ?? null, patch.tracking ?? null, patch.payment ?? null]);
          await audit(t, s.id, prep.by, `api_booking_${status}`, status === 'confirmed' ? `Provider order ${patch.providerOrderId ?? '-'}, tracking ${patch.tracking ?? '-'}` : `${patch.code ?? ''}`);
        });
      };
      const refuse = async (code: string, message: string, status = 409): Promise<never> => { await finish('failed', { code }); fail(status, code, message); };
      // 1. Billing readiness and receiver notifications (fresh, not cached).
      let account: Awaited<ReturnType<typeof checkAccount>>;
      try { account = await checkAccount(row); } catch (e) { return refuse('PROVIDER_CHECK_FAILED', e instanceof Error ? e.message : 'Account check failed.', 502); }
      if (!account.pricing) return refuse('BILLING_UNVERIFIED', 'Could not read the provider account billing plan.');
      if (account.pricing.dispatchSuspended) return refuse('PROVIDER_DISPATCH_SUSPENDED', 'The provider has suspended dispatch (overdue invoice).');
      if (!account.pricing.billingMode) return refuse('BILLING_UNVERIFIED', 'The provider account has no billing mode.');
      // Receiver email can't reach anyone (Fendora never sends customerEmail); receiver SMS would go to the phone we give.
      if (s.delivery_mode === 'surprise' && account.notifications?.sendSmsToReceiver !== false)
        return refuse('RECEIVER_NOTIFICATIONS_ON', 'Turn off receiver SMS in the provider settings before booking a surprise delivery.');
      // 2. Fresh provider fee; never above what the provider accepted for this shipment.
      const quoteInput = { pickupLat: s.pickup_point!.lat, pickupLng: s.pickup_point!.lng, deliveryLat: s.delivery_point!.lat, deliveryLng: s.delivery_point!.lng, quantity: 1, weightKg: s.weight_grams! / 1000, itemName: `Fendora parcel ${s.reference}`, pickupState: s.pickup_point!.state ?? 'FCT', deliveryState: plan.state ?? 'FCT' };
      let fee: number | null;
      try { fee = (await client(row).quote(quoteInput)).feeKobo; } catch (e) { return refuse(e instanceof ProviderCallError ? e.code : 'PROVIDER_ERROR', 'The provider quote could not be fetched.', 502); }
      if (fee === null) return refuse('PROVIDER_RESPONSE_UNRECOGNISED', 'The provider quote reply was not recognised.', 502);
      if (fee > Number(s.provider_cost)) return refuse('QUOTE_CHANGED', `The provider now quotes ₦${(fee / 100).toLocaleString('en-NG')}, above the accepted cost. Amend the quote first.`);
      if (account.pricing.billingMode === 'PREPAID' && (account.walletBalanceKobo === null || account.walletBalanceKobo < fee))
        return refuse('PROVIDER_INSUFFICIENT_BALANCE', 'The provider wallet balance is too low or unknown. Delivery would be held after pickup; top up first (by hand).');
      // 3. Create the order once. No retry.
      const request: OrderRequest = {
        recipientName: plan.recipientName!, recipientPhone: callPhone,
        pickupAddress: s.pickup_point!.address!, pickupCity: s.pickup_point!.city ?? 'Abuja', pickupState: s.pickup_point!.state ?? 'FCT', pickupLat: s.pickup_point!.lat, pickupLng: s.pickup_point!.lng,
        deliveryAddress: plan.address!, deliveryCity: plan.city ?? 'Abuja', deliveryState: plan.state ?? 'FCT', deliveryLat: s.delivery_point!.lat, deliveryLng: s.delivery_point!.lng,
        pickupContactName: s.pickup_point!.contactName!, pickupContactPhone: s.pickup_point!.contactPhone!, deliveryFeeKobo: fee, itemName: `Fendora parcel ${s.reference}`, quantity: 1, weightKg: s.weight_grams! / 1000,
      };
      await db.query('UPDATE shipment_api_bookings SET request_digest=$2,quoted_fee_kobo=$3 WHERE id=$1', [id, createHash('sha256').update(JSON.stringify(redact(request))).digest('hex'), fee]);
      try {
        const created = await client(row).createOrder(request);
        const { providerOrderId, trackingNumber, paymentStatus } = created.order;
        if (!providerOrderId && !trackingNumber) {
          await finish('uncertain', { code: 'PROVIDER_RESPONSE_UNRECOGNISED', excerpt: created.raw, fee });
          return { bookingId: id, status: 'uncertain' as const, message: 'The provider replied but no order id or tracking number was recognised. Check the provider dashboard and resolve this attempt.' };
        }
        await finish('confirmed', { fee, providerOrderId, tracking: trackingNumber, payment: paymentStatus, excerpt: created.raw });
        return { bookingId: id, status: 'confirmed' as const, providerOrderId, trackingNumber, paymentStatus };
      } catch (e) {
        if (e instanceof ProviderCallError && !e.uncertain) { await finish('failed', { code: e.code, http: e.status, excerpt: e.excerpt, fee }); providerFail(e); }
        await finish('uncertain', { code: e instanceof ProviderCallError ? e.code : 'PROVIDER_ERROR', http: e instanceof ProviderCallError ? e.status : null, fee });
        return { bookingId: id, status: 'uncertain' as const, message: 'The booking request may have reached the provider. Do not book again: check the provider dashboard and resolve this attempt.' };
      }
    },
    /** Admin records the real outcome of an uncertain attempt after checking the provider's dashboard. */
    async resolveBooking(secret: string | undefined, bookingId: string, input: Record<string, unknown>) {
      return db.transaction(async t => {
        const by = await actor(t, secret, 'admin');
        const b = (await t.query<{ id: string; shipment_id: string; status: string }>('SELECT id,shipment_id,status FROM shipment_api_bookings WHERE id=$1 FOR UPDATE', [bookingId])).rows[0];
        if (!b) fail(404, 'NOT_FOUND', 'Booking attempt not found.');
        if (b.status !== 'uncertain' && b.status !== 'pending') fail(409, 'ALREADY_RESOLVED', 'This attempt is already resolved.');
        const note = text(input.note, 'note', 5, 500);
        if (input.outcome === 'not_created') {
          await t.query("UPDATE shipment_api_bookings SET status='not_created',resolved_by=$2,resolution_note=$3,resolved_at=now() WHERE id=$1", [b.id, by, note]);
          await audit(t, b.shipment_id, by, 'api_booking_not_created', note);
          return { status: 'not_created' };
        }
        if (input.outcome !== 'confirmed') fail(400, 'INVALID_INPUT', 'Choose confirmed or not_created.');
        const orderId = input.providerOrderId ? text(input.providerOrderId, 'provider order id', 2, 100) : null, tracking = input.trackingNumber ? text(input.trackingNumber, 'tracking number', 2, 100) : null;
        if (!orderId && !tracking) fail(400, 'INVALID_INPUT', 'Give the provider order id or tracking number.');
        const clash = (await t.query('SELECT 1 FROM shipments WHERE id<>$1 AND (provider_order_id=$2 OR tracking_number=$3)', [b.shipment_id, orderId, tracking])).rows.length;
        if (clash) fail(409, 'DUPLICATE_BOOKING', 'That provider order is already linked to another shipment.');
        await t.query("UPDATE shipment_api_bookings SET status='confirmed',provider_order_id=$2,tracking_number=$3,resolved_by=$4,resolution_note=$5,resolved_at=now() WHERE id=$1", [b.id, orderId, tracking, by, note]);
        await t.query('UPDATE shipments SET provider_order_id=$2,tracking_number=$3,booking_reference=coalesce(booking_reference,$2,$3),booked_at=coalesce(booked_at,now()) WHERE id=$1', [b.shipment_id, orderId, tracking]);
        await audit(t, b.shipment_id, by, 'api_booking_confirmed_by_admin', note);
        return { status: 'confirmed' };
      });
    },
    /** Admin: API bookings and provider webhooks for one shipment. */
    async shipmentApi(secret: string | undefined, shipmentId: string) {
      await db.transaction(t => actor(t, secret, 'admin'));
      const s = (await db.query<{ provider_id: string; provider_order_id: string | null; tracking_number: string | null; provider_status: string | null; provider_payment_status: string | null; provider_status_at: Date | null; provider_delivered_at: Date | null; pickup_point: unknown; delivery_point: unknown }>('SELECT provider_id,provider_order_id,tracking_number,provider_status,provider_payment_status,provider_status_at,provider_delivered_at,pickup_point,delivery_point FROM shipments WHERE id=$1', [shipmentId])).rows[0];
      if (!s) fail(404, 'NOT_FOUND', 'Shipment not found.');
      const api = (await db.query<{ adapter: ApiAdapter }>('SELECT adapter FROM logistics_provider_api WHERE provider_id=$1', [s.provider_id])).rows[0];
      const bookings = (await db.query('SELECT id,environment,status,quoted_fee_kobo,provider_order_id,tracking_number,payment_status,http_status,error_code,response_excerpt,resolution_note,created_at,resolved_at FROM shipment_api_bookings WHERE shipment_id=$1 ORDER BY created_at DESC', [shipmentId])).rows;
      const webhooks = (await db.query('SELECT id,event_type,outcome,detail,event_at,received_at FROM logistics_webhook_events WHERE shipment_id=$1 ORDER BY received_at DESC LIMIT 50', [shipmentId])).rows;
      return { apiAvailable: !!api && PROVIDER_ADAPTERS[api.adapter].apiBooking, bookingsFlag: apiBookingsEnabled(), provider: { orderId: s.provider_order_id, trackingNumber: s.tracking_number, status: s.provider_status, paymentStatus: s.provider_payment_status, statusAt: s.provider_status_at, deliveredAt: s.provider_delivered_at }, pickupPoint: s.pickup_point, deliveryPoint: s.delivery_point, bookings, webhooks };
    },
    /** Admin: exceptions queue: unresolved bookings and webhooks that need a look. */
    async exceptions(secret: string | undefined) {
      await db.transaction(t => actor(t, secret, 'admin'));
      const bookings = (await db.query("SELECT b.id,b.shipment_id,s.reference,b.provider_id,b.status,b.error_code,b.created_at FROM shipment_api_bookings b JOIN shipments s ON s.id=b.shipment_id WHERE b.status IN ('pending','uncertain') ORDER BY b.created_at LIMIT 100")).rows;
      const webhooks = (await db.query("SELECT id,provider_id,event_type,outcome,detail,shipment_id,received_at FROM logistics_webhook_events WHERE outcome IN ('unmatched','failed','received') ORDER BY received_at DESC LIMIT 100")).rows;
      return { bookings, webhooks };
    },

    /** Stores a signed webhook once. Returns the event id to process, or null for a duplicate. Throws on a bad signature. */
    async acceptWebhook(providerId: string, rawBody: string, headers: Headers) {
      const row = (await db.query<{ adapter: string }>('SELECT adapter FROM logistics_provider_api WHERE provider_id=$1', [providerId])).rows[0];
      if (!row || row.adapter !== 'jamforte') fail(404, 'NOT_FOUND', 'Unknown provider.');
      if (rawBody.length > 256 * 1024) fail(413, 'TOO_LARGE', 'Payload too large.');
      if (!verifyJamForteSignature(rawBody, headers.get('x-jamforte-signature'), process.env.JAMFORTE_WEBHOOK_SECRET)) fail(401, 'INVALID_SIGNATURE', 'Webhook could not be verified.');
      let parsed;
      try { parsed = parseWebhook(rawBody); } catch { fail(400, 'INVALID_JSON', 'Body is not JSON.'); }
      const dedupe = parsed.eventId ? `id:${parsed.eventId}` : `sha256:${createHash('sha256').update(rawBody).digest('hex')}`;
      const id = randomUUID();
      const inserted = (await db.query<{ id: string }>('INSERT INTO logistics_webhook_events(id,provider_id,dedupe_key,event_type,provider_order_id,tracking_number,event_at,sealed_body) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(provider_id,dedupe_key) DO NOTHING RETURNING id',
        [id, providerId, dedupe, parsed.eventType.slice(0, 60), parsed.providerOrderId, parsed.trackingNumber, parsed.occurredAt, seal(rawBody, key)])).rows[0];
      return inserted?.id ?? null;
    },
    /**
     * Applies a stored webhook. Records the provider's status on the shipment; never moves Fendora's
     * custody state (that needs evidence and an admin), never notifies customers or recipients, and
     * ignores events older than the last applied one. A delivered shipment never goes back.
     */
    async processWebhook(eventId: string) {
      return db.transaction(async t => {
        const e = (await t.query<{ id: string; provider_id: string; event_type: string; provider_order_id: string | null; tracking_number: string | null; event_at: Date | null; sealed_body: string; outcome: string; received_at: Date }>('SELECT * FROM logistics_webhook_events WHERE id=$1 FOR UPDATE', [eventId])).rows[0];
        if (!e || e.outcome !== 'received') return { outcome: e?.outcome ?? 'missing' };
        const done = async (outcome: string, detail: string, shipmentId: string | null = null) => {
          await t.query('UPDATE logistics_webhook_events SET outcome=$2,detail=$3,shipment_id=coalesce($4,shipment_id),processed_at=now(),attempts=attempts+1 WHERE id=$1', [e.id, outcome, detail.slice(0, 500), shipmentId]);
          return { outcome, detail };
        };
        const parsed = parseWebhook(unseal(e.sealed_body, key) as string);
        if (e.event_type.startsWith('billing.')) {
          if (e.event_type === 'billing.invoice_overdue') await t.query('UPDATE logistics_provider_api SET dispatch_suspended=true WHERE provider_id=$1', [e.provider_id]);
          return done('billing_recorded', e.event_type === 'billing.invoice_overdue' ? 'Dispatch suspended by provider (overdue invoice).' : 'Invoice due: record it under Invoices.');
        }
        if (!e.event_type.startsWith('order.')) return done('unmatched', `Unknown event type ${e.event_type}.`);
        const s = (await t.query<{ id: string; reference: string; provider_status_at: Date | null; provider_delivered_at: Date | null; provider_status: string | null }>(
          'SELECT id,reference,provider_status_at,provider_delivered_at,provider_status FROM shipments WHERE provider_id=$1 AND ((provider_order_id IS NOT NULL AND provider_order_id=$2) OR (tracking_number IS NOT NULL AND tracking_number=$3)) FOR UPDATE',
          [e.provider_id, e.provider_order_id, e.tracking_number])).rows[0];
        if (!s) {
          // Possible match for an uncertain booking: the item name carries our reference.
          const ref = /FSH-[0-9A-F]{8}/.exec(unseal(e.sealed_body, key) as string)?.[0];
          const hint = ref ? (await t.query<{ id: string }>("SELECT s.id FROM shipments s JOIN shipment_api_bookings b ON b.shipment_id=s.id AND b.status IN ('pending','uncertain') WHERE s.reference=$1", [ref])).rows[0] : undefined;
          return done('unmatched', hint ? `Possible match for uncertain booking on ${ref}: confirm it in the shipment panel.` : 'No shipment has this provider order.', hint?.id ?? null);
        }
        const at = e.event_at ?? e.received_at, delivered = e.event_type === 'order.delivered';
        if (!delivered && s.provider_status_at && at < s.provider_status_at) return done('ignored_stale', 'Older than the last applied provider update.', s.id);
        if (delivered && s.provider_delivered_at) return done('ignored_duplicate_state', 'Delivery already recorded.', s.id);
        if (s.provider_delivered_at && !delivered) return done('ignored_stale', 'Provider already reported delivery; later non-delivery updates are kept for the record only.', s.id);
        const status = delivered ? (parsed.status ?? 'DELIVERED') : parsed.status ?? (e.event_type === 'order.payment_settled' ? s.provider_status : e.event_type === 'order.created' ? (s.provider_status ?? 'CREATED') : s.provider_status);
        const payment = parsed.paymentStatus ?? (e.event_type === 'order.payment_required' ? 'AWAITING_PAYMENT' : e.event_type === 'order.payment_settled' ? 'PAID' : null);
        if (status === s.provider_status && !payment && !delivered) return done('ignored_duplicate_state', 'No change.', s.id);
        await t.query('UPDATE shipments SET provider_status=$2,provider_payment_status=coalesce($3,provider_payment_status),provider_status_at=GREATEST(provider_status_at,$4),provider_delivered_at=CASE WHEN $5 THEN coalesce(provider_delivered_at,$4) ELSE provider_delivered_at END WHERE id=$1',
          [s.id, status, payment, at, delivered]);
        return done('applied', `${e.event_type}${status ? ` → ${status}` : ''}`, s.id);
      });
    },
  };
}
