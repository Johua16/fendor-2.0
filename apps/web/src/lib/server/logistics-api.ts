// Provider API bookings, account checks, status sync and webhooks (JAM-Forte and GoCaby).
// Off unless LOGISTICS_ENABLED=true (routes) AND, for bookings, LOGISTICS_API_BOOKINGS=true and the
// provider's API row is unpaused. Webhooks are stored and applied whenever LOGISTICS_ENABLED=true so
// existing shipments keep being monitored when new bookings are paused (kill switch).
//
// Booking safety: an attempt row is committed BEFORE the provider is called, and a unique index
// allows one pending/uncertain/confirmed attempt per shipment. A timeout, network error, 5xx or an
// unreadable reply leaves the attempt "uncertain": nothing retries it, and a new attempt is refused
// until an admin checks with the provider and records what happened.
//
// GoCaby does not sign webhooks, so its webhooks are hints: they only trigger a status read from
// GoCaby, and that reply is what gets recorded. A background sync covers webhooks that never arrive.
import { operator, SYSTEM, type Operator } from './logistics.ts';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Database, Sql } from './database.ts';
import { actor } from './catalogue.ts';
import { fail, text } from './identity.ts';
import { seal, unseal } from './security.ts';
import { isDeliveredEvent, jamForteClient, jamForteConfigFromEnv, JAMFORTE_CANCELLABLE, JAMFORTE_EXCEPTION_STATUSES, parseProviderOrder, parseWebhook, ProviderCallError, redact, verifyJamForteSignature, type JamForteClient, type OrderRequest } from '../logistics/jamforte.ts';
import { CANCELLABLE_STATUSES, goCabyClient, goCabyConfigFromEnv, nigerianPhone, parseGoCabyWebhook, statusMove, verifyGoCabySignature, type GoCabyClient, type GoCabyShipment } from '../logistics/gocaby.ts';
import { PROVIDER_ADAPTERS, READINESS_ITEMS, isApiAdapter, isReadinessItem, readinessMissing, readinessUnconfirmed, type ApiAdapter, type Readiness } from '../logistics/providers.ts';
import { notifyAdmins } from './notifications.ts';
import { bundlesEnabled } from '../logistics/bundles.ts';

/** GoCaby has its own switch because LOGISTICS_API_BOOKINGS may already be on for JAM-Forte. */
export const apiBookingsEnabled = (adapter: ApiAdapter = 'jamforte') => process.env.LOGISTICS_API_BOOKINGS === 'true' && (adapter !== 'gocaby' || process.env.GOCABY_BOOKINGS === 'true');
const WEBHOOK_ATTEMPTS = 5, SYNC_EVERY_MINUTES = 10, STUCK_BOOKING_MINUTES = 5;
type ApiRow = { provider_id: string; adapter: ApiAdapter; environment: 'sandbox' | 'live'; bookings_paused: boolean; paused_reason: string | null; checked_at: Date | null; billing_mode: string | null; dispatch_suspended: boolean | null; receiver_notifications: { sendEmailToReceiver: boolean | null; sendSmsToReceiver: boolean | null } | null; account_snapshot: unknown; webhook_url: string | null; webhook_secret_sealed: string | null; webhook_registered_at: Date | null; version: number; readiness?: Readiness };
type BundleStop = { shipmentId: string; reference: string; name: string; lat: number; lng: number; note: string; tellNumber: string };
type Point = { lat: number; lng: number; address?: string; city?: string; state?: string; contactName?: string; contactPhone?: string;
  /** The middle of the area, used because the customer gave no exact place (automatic booking only). */
  approximate?: boolean };
export type ClientFactory = (adapter: ApiAdapter, environment: 'sandbox' | 'live') => JamForteClient | GoCabyClient | null;
/** Real clients from Worker secrets. The configured environment must match the provider row (no accidental live calls). */
export const envClients: ClientFactory = (adapter, environment) => {
  if (adapter === 'gocaby') { const g = goCabyConfigFromEnv(); return g && g.environment === environment ? goCabyClient(g) : null; }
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
  function jamforte(row: ApiRow) {
    if (row.adapter !== 'jamforte') fail(409, 'PROVIDER_API_UNAVAILABLE', 'This provider’s API does not offer that.');
    return client(row) as JamForteClient;
  }
  function gocaby(row: ApiRow) {
    if (row.adapter !== 'gocaby') fail(409, 'PROVIDER_API_UNAVAILABLE', 'This provider’s API does not offer that.');
    return client(row) as GoCabyClient;
  }
  async function providerAudit(t: Sql, by: string, action: string, note: string) {
    await t.query('INSERT INTO operation_audit(id,actor_id,subject_id,action,note) VALUES($1,$2,NULL,$3,$4)', [randomUUID(), by, action, note.slice(0, 1000)]);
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
  type ShipmentStatusRow = { id: string; provider_status_at: Date | null; provider_delivered_at: Date | null; provider_status: string | null };
  /**
   * Records the provider's view on the shipment (webhook or manual refresh). Never moves Fendora's
   * custody state and never notifies anyone. Older updates are ignored; a delivery is never undone.
   */
  async function applyProviderUpdate(t: Sql, s: ShipmentStatusRow, u: { status: string | null; payment: string | null; at: Date; delivered: boolean; label: string }) {
    if (!u.delivered && s.provider_status_at && u.at < s.provider_status_at) return { outcome: 'ignored_stale', detail: 'Older than the last applied provider update.' };
    if (u.delivered && s.provider_delivered_at) return { outcome: 'ignored_duplicate_state', detail: 'Delivery already recorded.' };
    if (s.provider_delivered_at && !u.delivered) return { outcome: 'ignored_stale', detail: 'Provider already reported delivery; later non-delivery updates are kept for the record only.' };
    const status = u.delivered ? 'DELIVERED' : u.status ?? s.provider_status;
    if (status === s.provider_status && !u.payment && !u.delivered) return { outcome: 'ignored_duplicate_state', detail: 'No change.' };
    await t.query('UPDATE shipments SET provider_status=$2,provider_payment_status=coalesce($3,provider_payment_status),provider_status_at=GREATEST(provider_status_at,$4),provider_delivered_at=CASE WHEN $5 THEN coalesce(provider_delivered_at,$4) ELSE provider_delivered_at END WHERE id=$1',
      [s.id, status, u.payment, u.at, u.delivered]);
    // Parcels collected on the same combined trip show the same courier status (custody still moves per parcel).
    await t.query("UPDATE shipments m SET provider_status=$2,provider_status_at=GREATEST(m.provider_status_at,$3),provider_delivered_at=CASE WHEN $4 THEN coalesce(m.provider_delivered_at,$3) ELSE m.provider_delivered_at END FROM delivery_bundles b WHERE b.lead_shipment_id=$1 AND b.state='booked' AND m.bundle_id=b.id AND m.id<>$1",
      [s.id, status, u.at, u.delivered]);
    const attention = status && (JAMFORTE_EXCEPTION_STATUSES as readonly string[]).includes(status) ? ' Needs admin attention.' : '';
    return { outcome: 'applied', detail: `${u.label}${status ? ` → ${status}` : ''}.${attention}` };
  }
  type VerifiedRow = ShipmentStatusRow & { reference: string; provider_pin_sealed: string | null };
  const VERIFIED_COLUMNS = 'id,reference,provider_status_at,provider_delivered_at,provider_status,provider_pin_sealed';
  /**
   * Records a status read directly from GoCaby (never one taken from a webhook body), after checking
   * the change is plausible. Custody still moves only with evidence and an admin.
   */
  async function applyVerified(t: Sql, s: VerifiedRow, o: GoCabyShipment, label: string) {
    await t.query('UPDATE shipments SET provider_checked_at=$2 WHERE id=$1', [s.id, new Date(now())]);
    if (o.completionPin && !s.provider_pin_sealed) await t.query('UPDATE shipments SET provider_pin_sealed=$2 WHERE id=$1', [s.id, seal({ pin: o.completionPin }, key)]);
    if (!o.status) return { outcome: 'failed', detail: `GoCaby reports a status Fendora does not know (${o.rawStatus ?? 'none'}). Check with GoCaby.` };
    const move = statusMove(s.provider_status, o.status);
    if (move === 'refused') return { outcome: 'failed', detail: `GoCaby went from ${s.provider_status} to ${o.status}, which should not happen. Kept ${s.provider_status}; check with GoCaby.` };
    if (move === 'same') return { outcome: 'ignored_duplicate_state', detail: 'No change.' };
    const at = new Date(Math.max((o.updatedAt ?? new Date(now())).getTime(), s.provider_status_at ? new Date(s.provider_status_at).getTime() : 0));
    const r = await applyProviderUpdate(t, s, { status: o.status, payment: null, at, delivered: o.status === 'DELIVERED', label });
    const origin = process.env.APP_ORIGIN;
    if (r.outcome === 'applied' && origin) {
      if (o.status === 'CANCELLED') await notifyAdmins(t, `courier-cancelled:${s.id}:${o.trackingNumber}`, 'Courier cancelled a booking', `GoCaby cancelled ${s.reference}. Release the booking in Logistics and choose a courier again.`, key, origin, '/admin/logistics');
      else if (o.status === 'ASSIGNED' || o.status === 'ACCEPTED') await notifyAdmins(t, `courier-rider:${s.id}:${o.trackingNumber}`, 'Courier assigned a rider', `GoCaby has a rider for ${s.reference}. Record the rider in Logistics so the customer gets the delivery code.`, key, origin, '/admin/logistics', false);
    }
    return r;
  }
  /** GOCABY_WEBHOOK_SECRET (copied from GoApp) wins over the secret Fendora stored after a rotation. */
  function goCabySigningSecret(row: Pick<ApiRow, 'webhook_secret_sealed'>) {
    return process.env.GOCABY_WEBHOOK_SECRET?.trim() || (row.webhook_secret_sealed ? String(unseal(row.webhook_secret_sealed, key)) : undefined);
  }
  function webhookSecret(row: Pick<ApiRow, 'webhook_secret_sealed'>) {
    return process.env.JAMFORTE_WEBHOOK_SECRET || (row.webhook_secret_sealed ? String(unseal(row.webhook_secret_sealed, key)) : undefined);
  }
  /** Reads pricing model, billing plan and receiver-notification settings; stores a redacted snapshot. */
  async function checkAccount(row: ApiRow) {
    if (row.adapter === 'gocaby') {
      // GoCaby has no account or billing endpoint: this only proves the Vendor ID works. The estimate is
      // the proof, because it is the call that validates the ID.
      const errors: Record<string, string> = {}, code = (e: unknown) => e instanceof ProviderCallError ? e.code : 'ERROR', c = gocaby(row);
      const known = await c.estimate({ name: 'Kubwa, Abuja', lat: 9.15, lng: 7.33 }, { name: 'Dutse, Abuja', lat: 9.16, lng: 7.38 }).then(() => true, e => { errors.credentials = code(e); return false; });
      const list = known ? await c.list({ size: 1 }).catch(e => { errors.shipments = code(e); return null; }) : null;
      await db.query('UPDATE logistics_provider_api SET checked_at=$2,billing_mode=NULL,dispatch_suspended=NULL,receiver_notifications=NULL,account_snapshot=$3 WHERE provider_id=$1',
        [row.provider_id, new Date(now()), JSON.stringify({ environment: row.environment, credentialsAccepted: known, shipmentsAtProvider: list?.total ?? null, errors })]);
      return { pricing: null, notifications: null, walletBalanceKobo: null, errors };
    }
    const c = jamforte(row), errors: Record<string, string> = {};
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

  /** A GoCaby webhook: read the real status from GoCaby and record that. */
  async function processHint(eventId: string): Promise<{ outcome: string; detail?: string }> {
    const e = (await db.query<{ id: string; provider_id: string; provider_order_id: string | null; tracking_number: string | null; outcome: string; attempts: number }>('SELECT id,provider_id,provider_order_id,tracking_number,outcome,attempts FROM logistics_webhook_events WHERE id=$1', [eventId])).rows[0];
    if (!e || e.outcome !== 'received') return { outcome: e?.outcome ?? 'missing' };
    const done = async (t: Sql, outcome: string, detail: string, shipmentId: string | null = null) => {
      await t.query("UPDATE logistics_webhook_events SET outcome=$2,detail=$3,shipment_id=coalesce($4,shipment_id),processed_at=now(),attempts=attempts+1 WHERE id=$1 AND outcome='received'", [e.id, outcome, detail.slice(0, 500), shipmentId]);
      return { outcome, detail };
    };
    const known = (await db.query<{ id: string; tracking_number: string | null }>('SELECT id,tracking_number FROM shipments WHERE provider_id=$1 AND ((provider_order_id IS NOT NULL AND provider_order_id=$2) OR (tracking_number IS NOT NULL AND tracking_number=$3))', [e.provider_id, e.provider_order_id, e.tracking_number])).rows[0];
    const tracking = known?.tracking_number ?? e.tracking_number;
    if (!tracking) return done(db, 'unmatched', 'No shipment has this GoCaby booking.');
    let o: GoCabyShipment;
    try { o = await gocaby(await apiRow(db, e.provider_id)).track(tracking); }
    catch (error) {
      if (!known && error instanceof ProviderCallError && (error.code === 'PROVIDER_NOT_FOUND' || error.code === 'PROVIDER_REJECTED')) return done(db, 'unmatched', 'GoCaby does not know this shipment.');
      // Left as "received": the background sync tries again, then hands it to an admin.
      const outcome = e.attempts + 1 >= WEBHOOK_ATTEMPTS ? 'failed' : 'received';
      return done(db, outcome, `Status not confirmed with GoCaby yet (${error instanceof ProviderCallError ? error.code : 'ERROR'}).`, known?.id ?? null);
    }
    return db.transaction(async t => {
      if (!known) {
        const match = o.reference ? (await t.query<{ id: string }>("SELECT s.id FROM shipments s JOIN shipment_api_bookings b ON b.shipment_id=s.id AND b.provider_id=$2 AND b.status IN ('pending','uncertain') WHERE s.reference=$1", [o.reference, e.provider_id])).rows[0] : undefined;
        return done(t, 'unmatched', match ? `Possible match for the unknown booking on ${o.reference} (tracking ${o.trackingNumber}): confirm it in the shipment panel.` : 'No shipment has this GoCaby booking.', match?.id ?? null);
      }
      const s = (await t.query<VerifiedRow & { tracking_number: string | null }>(`SELECT ${VERIFIED_COLUMNS},tracking_number FROM shipments WHERE id=$1 FOR UPDATE`, [known.id])).rows[0];
      if (s.tracking_number !== tracking) return done(t, 'ignored_stale', 'That booking is no longer on this shipment.', s.id);
      const r = await applyVerified(t, s, o, 'Confirmed with GoCaby');
      return done(t, r.outcome, r.detail, s.id);
    });
  }

  /**
   * The other parcels of a combined trip, in route order, each checked exactly like a single booking.
   * Contact phones must be Nigerian (GoCaby's tellNumber).
   */
  async function bundleStops(t: Sql, bundleId: string, ids: string[]): Promise<BundleStop[]> {
    const out: BundleStop[] = [];
    for (const sid of ids) {
      const m = (await t.query<{ id: string; reference: string; state: string; bundle_id: string | null; booking_reference: string | null; declared_value_confirmed_at: Date | null; risk_class: string; risk_approved_at: Date | null; pickup_point: Point | null; payment_verified: boolean }>(
        'SELECT s.id,s.reference,s.state,s.bundle_id,s.booking_reference,s.declared_value_confirmed_at,s.risk_class,s.risk_approved_at,s.pickup_point,o.payment_verified FROM shipments s JOIN order_requests o ON o.id=s.order_id WHERE s.id=$1 FOR UPDATE OF s', [sid])).rows[0];
      const label = m?.reference ?? 'a parcel';
      if (!m || m.bundle_id !== bundleId) fail(409, 'BUNDLE_CHANGED', 'The combined delivery changed. Reload it.');
      if (!m.payment_verified) fail(409, 'BUNDLE_NOT_PAID', `${label} is not paid yet. The combined trip is booked once every gift is paid.`);
      if (m.state !== 'ready_for_pickup') fail(409, 'BUNDLE_NOT_READY', `${label} is not ready for pickup yet.`);
      if (m.booking_reference || (await t.query("SELECT 1 FROM shipment_api_bookings WHERE shipment_id=$1 AND status IN ('pending','uncertain','confirmed')", [m.id])).rows.length) fail(409, 'ALREADY_BOOKED', `${label} already has a booking.`);
      if (!m.declared_value_confirmed_at) fail(409, 'DECLARED_VALUE_UNCONFIRMED', `Confirm the declared value of ${label} first.`);
      if (m.risk_class === 'blocked' || (m.risk_class === 'review' && !m.risk_approved_at)) fail(409, 'RISK_REVIEW_REQUIRED', `${label} needs an approved risk review first.`);
      const p = m.pickup_point, phone = nigerianPhone(p?.contactPhone);
      if (!p?.address || !p.contactName || !phone) fail(409, 'ROUTE_POINTS_REQUIRED', `Record the pickup address and a Nigerian contact phone on ${label} first.`);
      out.push({ shipmentId: m.id, reference: m.reference, name: `${p.address}, ${p.city ?? 'Abuja'}`, lat: p.lat, lng: p.lng, note: `Collect Fendora parcel ${m.reference} from ${p.contactName}.`, tellNumber: phone });
    }
    return out;
  }
  /**
   * GoCaby: PUT /webhooks {url}, then rotate the signing secret and keep it sealed. If GoCaby's reply does
   * not carry the secret, Fendora says so and the admin sets GOCABY_WEBHOOK_SECRET from GoApp instead.
   */
  async function registerGoCabyWebhook(by: string, row: ApiRow, input: Record<string, unknown>) {
    const url = text(input.url, 'webhook URL', 10, 300);
    if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\/api\/logistics\/webhooks\/gocaby$/i.test(url) || /localhost|127\.0\.0\.1/i.test(url)) fail(400, 'INVALID_INPUT', 'Use the public https address ending in /api/logistics/webhooks/gocaby.');
    const c = gocaby(row);
    await c.setWebhook(url).catch(providerFail);
    let stored = false;
    if (input.rotateSecret === true) {
      if (process.env.GOCABY_WEBHOOK_SECRET) fail(409, 'WEBHOOK_SECRET_PINNED', 'A GOCABY_WEBHOOK_SECRET Worker secret is set; remove it before rotating from admin.');
      const fresh = await c.rotateWebhookSecret().catch(providerFail);
      if (fresh) { await db.query('UPDATE logistics_provider_api SET webhook_secret_sealed=$2 WHERE provider_id=$1', [row.provider_id, seal(fresh, key)]); stored = true; }
    }
    await db.query('UPDATE logistics_provider_api SET webhook_url=$2,webhook_registered_at=$3,updated_by=$4,updated_at=now(),version=version+1 WHERE provider_id=$1', [row.provider_id, url, new Date(now()), by]);
    await db.transaction(t => providerAudit(t, by, 'logistics_webhook_registered', `${row.provider_id} ${url}${stored ? ' (signing secret rotated and stored)' : ''}`));
    return { url, registeredAt: new Date(now()), signingSecretStored: stored, signed: stored || !!goCabySigningSecret(row),
      note: input.rotateSecret === true && !stored ? 'GoCaby rotated the secret but did not return it. Copy it from GoApp into the GOCABY_WEBHOOK_SECRET Worker secret.' : null };
  }
  const service = {
    /** Admin: integration status, capabilities and last account check. Never returns credentials. */
    async status(secret: string | undefined, providerId: string) {
      await db.transaction(t => actor(t, secret, 'admin'));
      const row = await db.transaction(t => apiRow(t, providerId));
      const open = (await db.query<{ status: string; n: string }>("SELECT status,count(*)::text AS n FROM shipment_api_bookings WHERE provider_id=$1 AND status IN ('pending','uncertain') GROUP BY status", [providerId])).rows;
      const hooks = (await db.query<{ outcome: string; n: string }>("SELECT outcome,count(*)::text AS n FROM logistics_webhook_events WHERE provider_id=$1 AND received_at>now()-interval '7 days' GROUP BY outcome", [providerId])).rows;
      return {
        providerId, adapter: row.adapter, capabilities: PROVIDER_ADAPTERS[row.adapter], environment: row.environment,
        credentialsConfigured: clients(row.adapter, row.environment) !== null, bookingsFlag: apiBookingsEnabled(row.adapter),
        apiKeyConfigured: row.adapter === 'gocaby' ? !!goCabyConfigFromEnv()?.apiKey : null,
        apiTokenConfigured: row.adapter === 'gocaby' ? !!goCabyConfigFromEnv()?.apiToken : null,
        readiness: row.adapter === 'gocaby' ? Object.entries(READINESS_ITEMS).map(([item, label]) => ({ item, label, at: row.readiness?.[item as keyof Readiness]?.at ?? null, note: row.readiness?.[item as keyof Readiness]?.note ?? null, riskAccepted: row.readiness?.[item as keyof Readiness]?.riskAccepted === true })) : [],
        bookingsPaused: row.bookings_paused, pausedReason: row.paused_reason, version: row.version,
        lastCheck: row.checked_at ? { at: row.checked_at, billingMode: row.billing_mode, dispatchSuspended: row.dispatch_suspended, receiverNotifications: row.receiver_notifications, snapshot: row.account_snapshot } : null,
        webhook: { url: row.webhook_url, registeredAt: row.webhook_registered_at, secret: row.adapter === 'gocaby' ? (process.env.GOCABY_WEBHOOK_SECRET ? 'worker_secret' : row.webhook_secret_sealed ? 'stored' : webhookTokenReady() ? 'url_token' : null) : process.env.JAMFORTE_WEBHOOK_SECRET ? 'worker_secret' : row.webhook_secret_sealed ? 'stored' : null },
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
        await providerAudit(t, by, paused ? 'logistics_api_bookings_paused' : 'logistics_api_bookings_allowed', `${providerId} (${row.environment})${reason ? `: ${reason}` : ''}`);
        return { bookingsPaused: paused, version: row.version + 1 };
      });
    },
    /** Admin records (or withdraws) something GoCaby confirmed outside its API, or accepts going live without it. Live bookings need every item. */
    async setReadiness(secret: string | undefined, providerId: string, input: Record<string, unknown>) {
      return db.transaction(async t => {
        const by = await actor(t, secret, 'admin'), row = await apiRow(t, providerId, true);
        if (input.version !== row.version) fail(409, 'STALE_VERSION', 'Reload and try again.');
        if (row.adapter !== 'gocaby' || !isReadinessItem(input.item)) fail(400, 'INVALID_INPUT', 'Choose a readiness item.');
        const item = input.item, note = text(input.note, 'evidence note', 10, 500), next: Readiness = { ...row.readiness };
        const accepted = input.riskAccepted === true;
        if (accepted && input.confirmed === true) fail(400, 'INVALID_INPUT', 'An item is either confirmed or accepted as a risk, not both.');
        if (accepted) next[item] = { at: new Date(now()).toISOString(), by, note, riskAccepted: true };
        else if (input.confirmed === true) next[item] = { at: new Date(now()).toISOString(), by, note };
        else delete next[item];
        await t.query('UPDATE logistics_provider_api SET readiness=$2,version=version+1,updated_by=$3,updated_at=now() WHERE provider_id=$1', [providerId, JSON.stringify(next), by]);
        await providerAudit(t, by, accepted ? 'logistics_readiness_risk_accepted' : input.confirmed === true ? 'logistics_readiness_confirmed' : 'logistics_readiness_withdrawn', `${providerId} ${item}: ${note}`);
        return { missing: readinessMissing(next), version: row.version + 1 };
      });
    },
    /** Admin records pickup (with address) and delivery coordinates checked on a map. */
    async setPoints(secret: Operator, shipmentId: string, input: Record<string, unknown>) {
      return db.transaction(async t => {
        const by = await operator(t, secret);
        const s = (await t.query<{ version: number }>('SELECT version FROM shipments WHERE id=$1 FOR UPDATE', [shipmentId])).rows[0];
        if (!s) fail(404, 'NOT_FOUND', 'Shipment not found.');
        if (input.version !== s.version) fail(409, 'STALE_VERSION', 'Reload and try again.');
        const pickup = point(input.pickup, 'pickup', true), delivery = point(input.delivery, 'delivery', false);
        if (secret === SYSTEM && (input.delivery as Point).approximate === true) delivery.approximate = true;
        await t.query('UPDATE shipments SET pickup_point=$2,delivery_point=$3 WHERE id=$1', [shipmentId, JSON.stringify(pickup), JSON.stringify(delivery)]);
        await audit(t, shipmentId, by, 'route_points_recorded', `Pickup ${pickup.lat},${pickup.lng}; delivery ${delivery.lat},${delivery.lng}${delivery.approximate ? ' (middle of the area; no exact place given)' : ''}`);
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
    async book(secret: Operator, shipmentId: string, input: Record<string, unknown>) {
      if (!apiBookingsEnabled()) fail(409, 'API_BOOKINGS_DISABLED', 'API bookings are switched off (LOGISTICS_API_BOOKINGS).');
      const prep = await db.transaction(async t => {
        const by = await operator(t, secret);
        const s = (await t.query<{ id: string; order_id: string; provider_id: string; reference: string; state: string; version: number; delivery_mode: string; bundle_id: string | null; weight_grams: number | null; accepted_quote_id: string | null; declared_value_confirmed_at: Date | null; risk_class: string; risk_approved_at: Date | null; pickup_point: Point | null; delivery_point: Point | null; payment_verified: boolean; quote_provider: string | null; provider_cost: string | null; booking_reference: string | null; categories: string[]; provider_active: boolean }>(
          `SELECT s.*,o.payment_verified,q.provider_id AS quote_provider,q.provider_cost_kobo AS provider_cost,p.active AS provider_active FROM shipments s JOIN order_requests o ON o.id=s.order_id JOIN logistics_providers p ON p.id=s.provider_id
           LEFT JOIN shipment_quotes q ON q.id=s.accepted_quote_id WHERE s.id=$1 FOR UPDATE OF s`, [shipmentId])).rows[0];
        if (!s) fail(404, 'NOT_FOUND', 'Shipment not found.');
        if (input.version !== s.version) fail(409, 'STALE_VERSION', 'Reload and try again.');
        const row = await apiRow(t, s.provider_id, true);
        if (row.bookings_paused) fail(409, 'PROVIDER_BOOKINGS_PAUSED', `New bookings with this provider are paused${row.paused_reason ? `: ${row.paused_reason}` : ''}.`);
        if (!s.provider_active) fail(409, 'PROVIDER_INACTIVE', 'This logistics provider is not active.');
        if (!apiBookingsEnabled(row.adapter)) fail(409, 'API_BOOKINGS_DISABLED', 'GoCaby bookings are switched off (GOCABY_BOOKINGS).');
        if (!PROVIDER_ADAPTERS[row.adapter].apiBooking) fail(409, 'PROVIDER_API_UNAVAILABLE', 'This provider has no booking API.');
        // A gift in a combined delivery is booked once, from the bundle's first pickup, for the whole trip.
        const bundle = s.bundle_id && bundlesEnabled() ? (await t.query<{ id: string; reference: string; state: string; lead_shipment_id: string | null; provider_cost_kobo: string | null; pickup_order: string[] }>("SELECT id,reference,state,lead_shipment_id,provider_cost_kobo,pickup_order FROM delivery_bundles WHERE id=$1 AND state IN ('quoted','booked') FOR UPDATE", [s.bundle_id])).rows[0] : undefined;
        let extras: BundleStop[] = [];
        if (bundle) {
          if (bundle.state === 'booked') fail(409, 'ALREADY_BOOKED', `The combined trip ${bundle.reference} is already booked.`);
          if (bundle.lead_shipment_id !== s.id) fail(409, 'BOOK_THE_BUNDLE', `This gift travels in combined delivery ${bundle.reference}. Book it from that delivery's first parcel.`);
          if (!PROVIDER_ADAPTERS[row.adapter].multiStopBooking) fail(409, 'BUNDLE_MANUAL_BOOKING', `This courier's API cannot book a multi-stop trip. Book ${bundle.reference} with them by hand and record the rider on each parcel.`);
          extras = await bundleStops(t, bundle.id, bundle.pickup_order.filter(x => x !== s.id));
        }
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
        const plan = (delivery ? unseal(delivery.private_details, key) : {}) as { recipientName?: string; phone?: string; address?: string; city?: string; state?: string; contactBeforeArrival?: string; senderPhone?: string; landmark?: string; instructions?: string };
        if (!plan.recipientName || !plan.address || !(plan.phone || plan.senderPhone)) fail(409, 'RECIPIENT_DETAILS_REQUIRED', 'The recipient name, address and a phone number are required.');
        // The rider calls whoever the customer chose (a surprise always calls the sender).
        let callPhone = plan.contactBeforeArrival === 'sender' && plan.senderPhone ? plan.senderPhone : (plan.phone ?? plan.senderPhone)!;
        if (row.adapter === 'gocaby') {
          const missing = readinessMissing(row.readiness ?? {});
          if (row.environment === 'live' && missing.length) fail(409, 'PROVIDER_NOT_READY', `Record these before live GoCaby bookings: ${missing.map(m => READINESS_ITEMS[m]).join('; ')}.`);
          if (s.delivery_mode === 'surprise') {
            if (readinessUnconfirmed(row.readiness ?? {}).includes('recipient_messages')) fail(409, 'RECEIVER_NOTIFICATIONS_ON', 'GoCaby has not confirmed what it sends to the receiver. Use another courier for a surprise.');
            // Falling back to the recipient's number would give the surprise away.
            if (!plan.senderPhone || callPhone !== plan.senderPhone) fail(409, 'SENDER_PHONE_REQUIRED', 'A surprise needs the sender’s number for the rider.');
          }
          const local = nigerianPhone(callPhone);
          if (!local) fail(409, 'NIGERIAN_PHONE_REQUIRED', 'GoCaby only accepts a Nigerian number for the rider to call, and this order’s contact number is not one. Use another courier.');
          callPhone = local;
        }
        const id = randomUUID();
        await t.query("INSERT INTO shipment_api_bookings(id,shipment_id,provider_id,environment,status,request_digest,requested_by) VALUES($1,$2,$3,$4,'pending','',$5)", [id, s.id, s.provider_id, row.environment, by]);
        await audit(t, s.id, by, 'api_booking_started', `${row.environment} booking attempt ${id}`);
        return { id, by, s, row, plan, callPhone, bundle, extras };
      });
      const { id, s, row, plan, callPhone, bundle, extras } = prep;
      const finish = async (status: 'failed' | 'uncertain' | 'confirmed', patch: { code?: string; http?: number | null; excerpt?: unknown; fee?: number; providerOrderId?: string | null; tracking?: string | null; payment?: string | null }) => {
        await db.transaction(async t => {
          await t.query('UPDATE shipment_api_bookings SET status=$2,error_code=$3,http_status=$4,response_excerpt=$5,quoted_fee_kobo=coalesce($6,quoted_fee_kobo),provider_order_id=$7,tracking_number=$8,payment_status=$9,resolved_at=CASE WHEN $2 IN (\'failed\',\'confirmed\') THEN now() END WHERE id=$1',
            [id, status, patch.code ?? null, patch.http ?? null, patch.excerpt === undefined ? null : JSON.stringify(patch.excerpt), patch.fee ?? null, patch.providerOrderId ?? null, patch.tracking ?? null, patch.payment ?? null]);
          if (status === 'confirmed') await t.query('UPDATE shipments SET provider_order_id=$2,tracking_number=$3,provider_payment_status=$4,booking_reference=coalesce($2,$3),booked_at=now() WHERE id=$1', [s.id, patch.providerOrderId ?? null, patch.tracking ?? null, patch.payment ?? null]);
          if (status === 'confirmed' && bundle) {
            for (const x of extras) {
              await t.query('UPDATE shipments SET booking_reference=$2,booked_at=now() WHERE id=$1', [x.shipmentId, `${patch.tracking ?? patch.providerOrderId}+${x.reference}`]);
              await audit(t, x.shipmentId, prep.by, 'api_booking_confirmed', `Collected on combined trip ${bundle.reference} (tracking ${patch.tracking ?? '-'}, booked from ${s.reference}).`);
            }
            await t.query("UPDATE delivery_bundles SET state='booked',version=version+1,updated_at=now() WHERE id=$1", [bundle.id]);
          }
          await audit(t, s.id, prep.by, `api_booking_${status}`, status === 'confirmed' ? `Provider order ${patch.providerOrderId ?? '-'}, tracking ${patch.tracking ?? '-'}` : `${patch.code ?? ''}`);
        });
      };
      const refuse = async (code: string, message: string, status = 409): Promise<never> => { await finish('failed', { code }); fail(status, code, message); };
      // The provider fee now, and never above what was accepted for this shipment.
      const freshFee = async (): Promise<number> => {
        const quoteInput = { pickupLat: s.pickup_point!.lat, pickupLng: s.pickup_point!.lng, deliveryLat: s.delivery_point!.lat, deliveryLng: s.delivery_point!.lng, quantity: 1, weightKg: s.weight_grams! / 1000, itemName: `Fendora parcel ${s.reference}`, pickupState: s.pickup_point!.state ?? 'FCT', deliveryState: plan.state ?? 'FCT' };
        let fee: number | null;
        try {
          fee = bundle && row.adapter === 'gocaby'
            ? (await (client(row) as GoCabyClient).estimate({ name: 'Pickup, Abuja', lat: s.pickup_point!.lat, lng: s.pickup_point!.lng }, { name: 'Delivery, Abuja', lat: s.delivery_point!.lat, lng: s.delivery_point!.lng }, extras.map(x => ({ name: x.name, lat: x.lat, lng: x.lng })))).feeKobo
            : (await client(row).quote(quoteInput)).feeKobo;
        } catch (e) { return refuse(e instanceof ProviderCallError ? e.code : 'PROVIDER_ERROR', 'The provider quote could not be fetched.', 502); }
        if (fee === null) return refuse('PROVIDER_RESPONSE_UNRECOGNISED', 'The provider quote reply was not recognised.', 502);
        const accepted = bundle ? Number(bundle.provider_cost_kobo) : Number(s.provider_cost);
        if (fee > accepted) return refuse('QUOTE_CHANGED', `The provider now quotes ₦${(fee / 100).toLocaleString('en-NG')}, above the accepted cost. ${bundle ? 'Price the combined delivery again' : 'Amend the quote first'}.`);
        return fee;
      };
      const requestFor = (fee: number): OrderRequest => ({
        recipientName: plan.recipientName!, recipientPhone: callPhone,
        pickupAddress: s.pickup_point!.address!, pickupCity: s.pickup_point!.city ?? 'Abuja', pickupState: s.pickup_point!.state ?? 'FCT', pickupLat: s.pickup_point!.lat, pickupLng: s.pickup_point!.lng,
        deliveryAddress: plan.address!, deliveryCity: plan.city ?? 'Abuja', deliveryState: plan.state ?? 'FCT', deliveryLat: s.delivery_point!.lat, deliveryLng: s.delivery_point!.lng,
        pickupContactName: s.pickup_point!.contactName!, pickupContactPhone: s.pickup_point!.contactPhone!, deliveryFeeKobo: fee, itemName: `Fendora parcel ${s.reference}`, quantity: 1, weightKg: s.weight_grams! / 1000,
      });
      const recordRequest = (request: OrderRequest, fee: number) => db.query('UPDATE shipment_api_bookings SET request_digest=$2,quoted_fee_kobo=$3 WHERE id=$1', [id, createHash('sha256').update(JSON.stringify(redact(request))).digest('hex'), fee]);
      const uncertain = async (e: unknown, fee: number) => {
        if (e instanceof ProviderCallError && !e.uncertain) { await finish('failed', { code: e.code, http: e.status, excerpt: e.excerpt, fee }); providerFail(e); }
        await finish('uncertain', { code: e instanceof ProviderCallError ? e.code : 'PROVIDER_ERROR', http: e instanceof ProviderCallError ? e.status : null, fee });
        return { bookingId: id, status: 'uncertain' as const, message: 'The booking request may have reached the provider. Do not book again: check the provider dashboard and resolve this attempt.' };
      };
      if (row.adapter === 'gocaby') {
        let c: GoCabyClient;
        try { c = gocaby(row); } catch { return refuse('PROVIDER_CREDENTIALS_MISSING', `No ${row.environment} credentials are configured for this provider.`, 503); }
        const fee = await freshFee(), request = { ...requestFor(fee), reference: s.reference, landmark: plan.landmark, instructions: plan.instructions, surprise: s.delivery_mode === 'surprise', approximateDelivery: s.delivery_point!.approximate === true, categories: s.categories,
          ...(extras.length ? { extraPickups: extras.map(x => ({ name: x.name, lat: x.lat, lng: x.lng, note: x.note, tellNumber: x.tellNumber })), extraReferences: extras.map(x => x.reference) } : {}) };
        await recordRequest(request, fee);
        let created: Awaited<ReturnType<GoCabyClient['createShipment']>>;
        try { created = await c.createShipment(request); } catch (e) { return uncertain(e, fee); }
        const o = created.shipment;
        // Both are needed: the id cancels, the tracking number tracks.
        if (!o.providerOrderId || !o.trackingNumber) {
          await finish('uncertain', { code: 'PROVIDER_RESPONSE_UNRECOGNISED', excerpt: created.raw, fee });
          return { bookingId: id, status: 'uncertain' as const, message: 'GoCaby replied without a shipment id and tracking number. Search their shipments and resolve this attempt.' };
        }
        await finish('confirmed', { fee, providerOrderId: o.providerOrderId, tracking: o.trackingNumber, payment: o.paymentMethod, excerpt: created.raw });
        // The booking is already saved: a failure below must not make it look unbooked.
        try {
          await db.transaction(async t => {
            const locked = (await t.query<VerifiedRow>(`SELECT ${VERIFIED_COLUMNS} FROM shipments WHERE id=$1 FOR UPDATE`, [s.id])).rows[0];
            await applyVerified(t, locked, o, 'Booked with GoCaby');
            if (o.feeKobo !== null && o.feeKobo > fee) await audit(t, s.id, prep.by, 'courier_fee_above_quote', `GoCaby charged ₦${o.feeKobo / 100}, estimate was ₦${fee / 100}. Query it with GoCaby.`);
          });
        } catch { console.error(JSON.stringify({ event: 'gocaby_post_booking_update_failed', shipmentId: s.id })); }
        await service.replayUnmatched(s.provider_id, o.providerOrderId, o.trackingNumber);
        return { bookingId: id, status: 'confirmed' as const, providerOrderId: o.providerOrderId, trackingNumber: o.trackingNumber, paymentStatus: o.paymentMethod };
      }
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
      const fee = await freshFee();
      if (account.pricing.billingMode === 'PREPAID' && (account.walletBalanceKobo === null || account.walletBalanceKobo < fee))
        return refuse('PROVIDER_INSUFFICIENT_BALANCE', 'The provider wallet balance is too low or unknown. Delivery would be held after pickup; top up first (by hand).');
      // 3. Create the order once. No retry.
      const request = requestFor(fee);
      await recordRequest(request, fee);
      try {
        const created = await jamforte(row).createOrder(request);
        const { providerOrderId, trackingNumber, paymentStatus } = created.order;
        if (!providerOrderId && !trackingNumber) {
          await finish('uncertain', { code: 'PROVIDER_RESPONSE_UNRECOGNISED', excerpt: created.raw, fee });
          return { bookingId: id, status: 'uncertain' as const, message: 'The provider replied but no order id or tracking number was recognised. Check the provider dashboard and resolve this attempt.' };
        }
        await finish('confirmed', { fee, providerOrderId, tracking: trackingNumber, payment: paymentStatus, excerpt: created.raw });
        await service.replayUnmatched(s.provider_id, providerOrderId, trackingNumber);
        return { bookingId: id, status: 'confirmed' as const, providerOrderId, trackingNumber, paymentStatus };
      } catch (e) {
        return uncertain(e, fee);
      }
    },
    /** Admin records the real outcome of an uncertain attempt after checking the provider's dashboard. */
    async resolveBooking(secret: string | undefined, bookingId: string, input: Record<string, unknown>) {
      const r = await db.transaction(async t => {
        const by = await actor(t, secret, 'admin');
        const b = (await t.query<{ id: string; shipment_id: string; provider_id: string; status: string }>('SELECT id,shipment_id,provider_id,status FROM shipment_api_bookings WHERE id=$1 FOR UPDATE', [bookingId])).rows[0];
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
        return { status: 'confirmed', link: { providerId: b.provider_id, orderId, tracking } };
      });
      if (r.status === 'confirmed' && 'link' in r && r.link) { await service.replayUnmatched(r.link.providerId, r.link.orderId, r.link.tracking); return { status: 'confirmed' }; }
      return r;
    },
    /**
     * Cancels a confirmed booking and frees the shipment for one new booking. GoCaby: only before a
     * rider is assigned, and only believed once GoCaby itself reports the shipment cancelled (its
     * cancel reply is empty). Safe to repeat. Providers with no cancel API: the admin
     * records what the provider agreed.
     */
    async cancelBooking(secret: string | undefined, bookingId: string, input: Record<string, unknown>) {
      const note = text(input.note, 'reason', 10, 500);
      const load = (t: Sql, lock: boolean) => t.query<{ id: string; shipment_id: string; provider_id: string; status: string; provider_order_id: string | null; tracking_number: string | null; state: string }>(
        `SELECT b.id,b.shipment_id,b.provider_id,b.status,b.provider_order_id,b.tracking_number,s.state FROM shipment_api_bookings b JOIN shipments s ON s.id=b.shipment_id WHERE b.id=$1${lock ? ' FOR UPDATE' : ''}`, [bookingId]);
      const check = (b: { status: string; state: string } | undefined) => {
        if (!b) fail(404, 'NOT_FOUND', 'Booking attempt not found.');
        if (b.status !== 'confirmed') fail(409, 'NOT_BOOKED', 'Only a confirmed booking can be cancelled.');
        if (!['ready_for_pickup', 'preparing_parcel', 'cancelled', 'incident_under_investigation'].includes(b.state)) fail(409, 'INVALID_STATE', 'A rider is recorded on this shipment. Move it back to “Ready for pickup” first, or open an incident.');
      };
      const { by, b, row } = await db.transaction(async t => {
        const by = await actor(t, secret, 'admin'), b = (await load(t, false)).rows[0];
        check(b);
        return { by, b, row: await apiRow(t, b.provider_id) };
      });
      if (row.adapter === 'gocaby') {
        if (!b.tracking_number || !b.provider_order_id) fail(409, 'NOT_BOOKED', 'This booking has no provider id and tracking number.');
        const c = gocaby(row), before = await c.track(b.tracking_number).catch(providerFail);
        if (before.status !== 'CANCELLED') {
          if (before.riderAssigned || !before.status || !CANCELLABLE_STATUSES.includes(before.status)) {
            await db.transaction(async t => { const s = (await t.query<VerifiedRow>(`SELECT ${VERIFIED_COLUMNS} FROM shipments WHERE id=$1 FOR UPDATE`, [b.shipment_id])).rows[0]; await applyVerified(t, s, before, 'Checked before cancelling'); });
            fail(409, 'RIDER_ALREADY_ASSIGNED', `GoCaby already has a rider on this (${before.status ?? before.rawStatus ?? 'unknown status'}). Their API cannot cancel now; call GoCaby, then try again.`);
          }
          await db.transaction(t => audit(t, b.shipment_id, by, 'api_cancel_requested', note));
          await c.cancel(b.provider_order_id).catch(e => { if (e instanceof ProviderCallError && !e.uncertain) providerFail(e); });
          const after = await c.track(b.tracking_number).catch(() => null);
          if (after?.status !== 'CANCELLED') {
            await db.transaction(t => audit(t, b.shipment_id, by, 'api_cancel_unconfirmed', `GoCaby still reports ${after?.status ?? 'no answer'}. The booking stands.`));
            return { status: 'unconfirmed' as const, message: 'GoCaby has not confirmed the cancellation, so the booking still stands. Do not book another courier; try again in a minute.' };
          }
        }
      } else if (row.adapter === 'jamforte' && PROVIDER_ADAPTERS.jamforte.cancellation) {
        if (!b.provider_order_id) fail(409, 'NOT_BOOKED', 'This booking has no JAM-Forte order id.');
        const c = jamforte(row), before = await c.order(b.provider_order_id).catch(providerFail);
        if (before.status !== 'CANCELLED') {
          if (!before.status || !(JAMFORTE_CANCELLABLE as readonly string[]).includes(before.status)) fail(409, 'RIDER_ALREADY_ASSIGNED', `JAM-Forte reports ${before.status ?? 'no status'}, which their API cannot cancel. Call JAM-Forte, then try again.`);
          await db.transaction(t => audit(t, b.shipment_id, by, 'api_cancel_requested', note));
          const reply = await c.cancel(b.provider_order_id).catch(e => { if (e instanceof ProviderCallError && !e.uncertain) providerFail(e); return null; });
          const after = reply?.status === 'CANCELLED' ? reply : await c.order(b.provider_order_id).catch(() => null);
          if (after?.status !== 'CANCELLED') {
            await db.transaction(t => audit(t, b.shipment_id, by, 'api_cancel_unconfirmed', `JAM-Forte still reports ${after?.status ?? 'no answer'}. The booking stands.`));
            return { status: 'unconfirmed' as const, message: 'JAM-Forte has not confirmed the cancellation, so the booking still stands. Do not book another courier; try again in a minute.' };
          }
        }
      } else if (input.confirmedWithProvider !== true) fail(400, 'PROVIDER_CONFIRMATION_REQUIRED', 'This provider has no cancel API. Cancel with them first, then confirm it here.');
      return db.transaction(async t => {
        const now2 = (await load(t, true)).rows[0]; check(now2);
        await t.query("UPDATE shipment_api_bookings SET status='cancelled',resolved_by=$2,resolution_note=$3,resolved_at=now() WHERE id=$1", [b.id, by, note]);
        await t.query('UPDATE shipments SET provider_order_id=NULL,tracking_number=NULL,provider_status=NULL,provider_payment_status=NULL,provider_status_at=NULL,provider_delivered_at=NULL,provider_pin_sealed=NULL,booking_reference=NULL,private_rider=NULL,booked_at=NULL WHERE id=$1', [b.shipment_id]);
        await audit(t, b.shipment_id, by, 'api_booking_cancelled', note);
        // A cancelled combined trip frees every parcel on it; the bundle can be booked again.
        const trip = (await t.query<{ id: string }>("UPDATE delivery_bundles SET state='quoted',version=version+1,updated_at=now() WHERE lead_shipment_id=$1 AND state='booked' RETURNING id", [b.shipment_id])).rows[0];
        if (trip) for (const m of (await t.query<{ id: string }>("UPDATE shipments SET booking_reference=NULL,booked_at=NULL,provider_status=NULL,provider_status_at=NULL,provider_delivered_at=NULL WHERE bundle_id=$1 AND id<>$2 AND state IN ('ready_for_pickup','preparing_parcel','cancelled','incident_under_investigation') RETURNING id", [trip.id, b.shipment_id])).rows)
          await audit(t, m.id, by, 'api_booking_cancelled', `Combined trip cancelled: ${note}`);
        return { status: 'cancelled' as const };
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
      return { apiAvailable: !!api && PROVIDER_ADAPTERS[api.adapter].apiBooking, bookingsFlag: !!api && apiBookingsEnabled(api.adapter), cancelApi: !!api && PROVIDER_ADAPTERS[api.adapter].cancellation, provider: { orderId: s.provider_order_id, trackingNumber: s.tracking_number, status: s.provider_status, paymentStatus: s.provider_payment_status, statusAt: s.provider_status_at, deliveredAt: s.provider_delivered_at }, pickupPoint: s.pickup_point, deliveryPoint: s.delivery_point, bookings, webhooks };
    },
    /** Admin: exceptions queue: unresolved bookings and webhooks that need a look. */
    async exceptions(secret: string | undefined) {
      await db.transaction(t => actor(t, secret, 'admin'));
      const bookings = (await db.query("SELECT b.id,b.shipment_id,s.reference,b.provider_id,b.status,b.error_code,b.created_at FROM shipment_api_bookings b JOIN shipments s ON s.id=b.shipment_id WHERE b.status IN ('pending','uncertain') ORDER BY b.created_at LIMIT 100")).rows;
      const webhooks = (await db.query("SELECT id,provider_id,event_type,outcome,detail,shipment_id,received_at FROM logistics_webhook_events WHERE outcome IN ('unmatched','failed','received') ORDER BY received_at DESC LIMIT 100")).rows;
      const courier = (await db.query("SELECT id AS shipment_id,reference,provider_id,provider_status,provider_status_at,state FROM shipments WHERE provider_status = ANY($1) AND state NOT IN ('delivery_verified','returned','cancelled') ORDER BY provider_status_at DESC NULLS LAST LIMIT 100", [JAMFORTE_EXCEPTION_STATUSES as unknown as string[]])).rows;
      return { bookings, webhooks, courier };
    },

    /** Admin: point the provider's webhooks at Fendora (JAM-Forte: a fresh secret Fendora generates and keeps sealed). */
    async registerWebhook(secret: string | undefined, providerId: string, input: Record<string, unknown>) {
      const by = await db.transaction(t => actor(t, secret, 'admin'));
      const row = await db.transaction(t => apiRow(t, providerId));
      if (row.adapter === 'gocaby') return registerGoCabyWebhook(by, row, input);
      const url = text(input.url, 'webhook URL', 10, 300);
      if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\/api\/logistics\/webhooks\/jamforte$/i.test(url) || /localhost|127\.0\.0\.1/i.test(url)) fail(400, 'INVALID_INPUT', 'Use the public https address ending in /api/logistics/webhooks/jamforte.');
      if (process.env.JAMFORTE_WEBHOOK_SECRET) fail(409, 'WEBHOOK_SECRET_PINNED', 'A JAMFORTE_WEBHOOK_SECRET Worker secret is set; remove it before registering from admin.');
      const fresh = `whsec_${randomBytes(24).toString('hex')}`;
      const res = await jamforte(row).setWebhook(url, fresh).catch(providerFail);
      await db.query('UPDATE logistics_provider_api SET webhook_url=$2,webhook_secret_sealed=$3,webhook_registered_at=$4,updated_by=$5,updated_at=now(),version=version+1 WHERE provider_id=$1',
        [providerId, res.url, seal(fresh, key), new Date(now()), by]);
      return { url: res.url, registeredAt: new Date(now()) };
    },
    /** Admin: the provider's current webhook configuration (never its secret). GoCaby: recent deliveries instead. */
    async webhookConfig(secret: string | undefined, providerId: string) {
      await db.transaction(t => actor(t, secret, 'admin'));
      const row = await db.transaction(t => apiRow(t, providerId));
      if (row.adapter === 'gocaby') return { url: row.webhook_url, registeredAt: row.webhook_registered_at, signed: !!goCabySigningSecret(row), deliveries: await gocaby(row).webhookDeliveries().catch(providerFail) };
      return jamforte(row).webhook().catch(providerFail);
    },
    /** Admin: ask GoCaby to send a test delivery to the registered address. */
    async testWebhook(secret: string | undefined, providerId: string) {
      await db.transaction(t => actor(t, secret, 'admin'));
      const row = await db.transaction(t => apiRow(t, providerId));
      return gocaby(row).testWebhook().catch(providerFail);
    },
    /** Admin: read the order from the provider and record its status (works without webhooks). */
    async refreshShipment(secret: string | undefined, shipmentId: string) {
      await db.transaction(t => actor(t, secret, 'admin'));
      const s0 = (await db.query<{ provider_id: string; provider_order_id: string | null; tracking_number: string | null }>('SELECT provider_id,provider_order_id,tracking_number FROM shipments WHERE id=$1', [shipmentId])).rows[0];
      if (!s0) fail(404, 'NOT_FOUND', 'Shipment not found.');
      if (!s0.provider_order_id) fail(409, 'NOT_BOOKED', 'This shipment has no provider order id yet.');
      const row = await db.transaction(t => apiRow(t, s0.provider_id));
      if (row.adapter === 'gocaby') {
        if (!s0.tracking_number) fail(409, 'NOT_BOOKED', 'This shipment has no tracking number yet.');
        const g = await gocaby(row).track(s0.tracking_number).catch(providerFail);
        return db.transaction(async t => {
          const s = (await t.query<VerifiedRow & { tracking_number: string | null }>(`SELECT ${VERIFIED_COLUMNS},tracking_number FROM shipments WHERE id=$1 FOR UPDATE`, [shipmentId])).rows[0];
          if (s.tracking_number !== s0.tracking_number) fail(409, 'STALE_VERSION', 'The booking changed. Reload and try again.');
          return { ...await applyVerified(t, s, g, 'Checked with GoCaby'), status: g.status ?? g.rawStatus, paymentStatus: g.paymentMethod, trackingNumber: g.trackingNumber };
        });
      }
      const o = await jamforte(row).order(s0.provider_order_id).catch(providerFail);
      return db.transaction(async t => {
        const s = (await t.query<ShipmentStatusRow>('SELECT id,provider_status_at,provider_delivered_at,provider_status FROM shipments WHERE id=$1 FOR UPDATE', [shipmentId])).rows[0];
        const at = o.updatedAt && !Number.isNaN(o.updatedAt.getTime()) ? o.updatedAt : new Date(now());
        const r = await applyProviderUpdate(t, s, { status: o.status, payment: o.paymentStatus, at, delivered: o.status === 'DELIVERED', label: 'Checked with provider' });
        return { ...r, status: o.status, paymentStatus: o.paymentStatus, trackingNumber: o.trackingNumber };
      });
    },
    /** Admin: provider orders whose item name carries this attempt's shipment reference (to resolve an unknown outcome). */
    async findProviderOrders(secret: string | undefined, bookingId: string) {
      await db.transaction(t => actor(t, secret, 'admin'));
      const b = (await db.query<{ provider_id: string; reference: string; status: string; private_details: string | null }>('SELECT b.provider_id,s.reference,b.status,d.private_details FROM shipment_api_bookings b JOIN shipments s ON s.id=b.shipment_id LEFT JOIN order_deliveries d ON d.order_id=s.order_id WHERE b.id=$1', [bookingId])).rows[0];
      if (!b) fail(404, 'NOT_FOUND', 'Booking attempt not found.');
      const row = await db.transaction(t => apiRow(t, b.provider_id));
      const matches: Array<{ providerOrderId: string | null; trackingNumber: string | null; status: string | null; createdAt: string | null; feeKobo: number | null }> = [];
      if (row.adapter === 'gocaby') {
        // GoCaby's search covers receiver name, tracking number and location, not the description.
        const name = b.private_details ? (unseal(b.private_details, key) as { recipientName?: string }).recipientName : undefined;
        if (!name) fail(409, 'RECIPIENT_DETAILS_REQUIRED', 'The recipient name is needed to search GoCaby.');
        for (let page = 0, pages = 1; page < Math.min(pages, 5); page++) {
          const r = await gocaby(row).list({ search: name, page, size: 50 }).catch(providerFail);
          pages = r.totalPages;
          for (const o of r.shipments) if (o.reference === b.reference) matches.push({ providerOrderId: o.providerOrderId, trackingNumber: o.trackingNumber, status: o.status, createdAt: o.createdAt?.toISOString() ?? null, feeKobo: o.feeKobo });
        }
        return { reference: b.reference, matches };
      }
      const c = jamforte(row);
      for (let page = 1, pages = 1; page <= Math.min(pages, 5); page++) {
        const r = await c.orders(page).catch(providerFail);
        pages = r.totalPages;
        for (const o of r.orders) if (o.reference === b.reference) matches.push({ providerOrderId: o.providerOrderId, trackingNumber: o.trackingNumber, status: o.status, createdAt: o.createdAt, feeKobo: o.feeKobo });
      }
      return { reference: b.reference, matches };
    },
    /** Stores a signed webhook once. Returns the event id to process, or null for a duplicate. Throws on a bad signature. */
    async acceptWebhook(providerId: string, rawBody: string, headers: Headers, urlToken: string | null = null) {
      const row = (await db.query<{ adapter: string; webhook_secret_sealed: string | null }>('SELECT adapter,webhook_secret_sealed FROM logistics_provider_api WHERE provider_id=$1', [providerId])).rows[0];
      if (!row || (row.adapter !== 'jamforte' && row.adapter !== 'gocaby')) fail(404, 'NOT_FOUND', 'Unknown provider.');
      if (rawBody.length > 256 * 1024) fail(413, 'TOO_LARGE', 'Payload too large.');
      if (row.adapter === 'gocaby') {
        // Signed (GoApp, 23 Dec 2026) once a signing secret is configured: X-GoApp-Signature over
        // "<X-GoApp-Timestamp>.<raw body>", five-minute window, X-GoApp-Delivery as the dedupe key.
        // Without a secret, the older address token is the only check. Either way the status in the body
        // is never used: Fendora reads it back from GoCaby.
        const signing = goCabySigningSecret(row);
        if (signing) {
          if (!verifyGoCabySignature(rawBody, headers.get('x-goapp-timestamp'), headers.get('x-goapp-signature'), signing, now())) fail(401, 'INVALID_SIGNATURE', 'Webhook could not be verified.');
        } else {
          const expected = process.env.GOCABY_WEBHOOK_TOKEN?.trim() ?? '', given = urlToken ?? '';
          if (!webhookTokenReady() || given.length !== expected.length || !timingSafeEqual(createHash('sha256').update(given).digest(), createHash('sha256').update(expected).digest())) fail(401, 'INVALID_TOKEN', 'Webhook could not be accepted.');
        }
        let g: ReturnType<typeof parseGoCabyWebhook>;
        try { g = parseGoCabyWebhook(rawBody); } catch { fail(400, 'INVALID_JSON', 'Body is not JSON.'); }
        const event = (headers.get('x-goapp-event') ?? '').trim().slice(0, 60);
        // GoApp's own test delivery: verified and stored, nothing to look up.
        if (!g.shipmentId && !g.trackingNumber && !/test|ping/i.test(event)) fail(400, 'INVALID_INPUT', 'No shipment in the payload.');
        const delivery = (headers.get('x-goapp-delivery') ?? '').trim();
        const dedupe = signing && /^[\w.:-]{6,100}$/.test(delivery) ? `delivery:${delivery}` : `sha256:${createHash('sha256').update([g.shipmentId, g.trackingNumber, g.rawStatus, g.rawUpdatedAt].join('|')).digest('hex')}`;
        const type = !g.shipmentId && !g.trackingNumber ? 'test' : 'status_hint';
        const id = (await db.query<{ id: string }>("INSERT INTO logistics_webhook_events(id,provider_id,dedupe_key,event_type,provider_order_id,tracking_number,event_at,sealed_body,outcome,detail) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(provider_id,dedupe_key) DO NOTHING RETURNING id",
          [randomUUID(), providerId, dedupe, type, g.shipmentId, g.trackingNumber, g.updatedAt, seal(rawBody, key), type === 'test' ? 'ignored_duplicate_state' : 'received', type === 'test' ? `GoApp test delivery${event ? ` (${event})` : ''} verified.` : null])).rows[0]?.id ?? null;
        return type === 'test' ? null : id;
      }
      if (!verifyJamForteSignature(rawBody, headers.get('x-jamforte-signature'), webhookSecret(row), now())) fail(401, 'INVALID_SIGNATURE', 'Webhook could not be verified.');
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
    async processWebhook(eventId: string): Promise<{ outcome: string; detail?: string }> {
      const hint = (await db.query<{ provider_id: string; adapter: string }>("SELECT e.provider_id,a.adapter FROM logistics_webhook_events e JOIN logistics_provider_api a ON a.provider_id=e.provider_id WHERE e.id=$1", [eventId])).rows[0];
      if (hint?.adapter === 'gocaby') return processHint(eventId);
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
          const origin = process.env.APP_ORIGIN;
          if (origin && (e.event_type === 'billing.invoice_due' || e.event_type === 'billing.invoice_overdue')) await notifyAdmins(t, `courier-billing:${e.id}`, e.event_type === 'billing.invoice_due' ? 'Courier invoice due' : 'Courier invoice OVERDUE: dispatch suspended',
            e.event_type === 'billing.invoice_due' ? 'JAM-Forte closed a billing cycle. Open Logistics > Invoices, run "Check courier invoices" and pay within the agreed days.' : 'JAM-Forte suspended rider dispatch because an invoice is overdue. Settle it with JAM-Forte, then check the account again.', key, origin, '/admin/logistics');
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
        const at = e.event_at ?? e.received_at;
        const payment = parsed.paymentStatus ?? (e.event_type === 'order.payment_required' ? 'AWAITING_PAYMENT' : e.event_type === 'order.payment_settled' ? 'PAID' : null);
        const r = await applyProviderUpdate(t, s, { status: parsed.status, payment, at, delivered: isDeliveredEvent(e.event_type, parsed.status), label: e.event_type });
        return done(r.outcome, r.detail, s.id);
      });
    },
    /**
     * Background work, called by the 5-minute operations worker. Small batches; never throws for one bad row.
     *  - booking attempts whose Worker died mid-call become "uncertain" so an admin sees them;
     *  - GoCaby webhooks not confirmed yet are retried;
     *  - active GoCaby shipments are read again every 10 minutes, oldest check first.
     */
    async sync(limit = 5) {
      const at = new Date(now()), out = { stuck: 0, hints: 0, checked: 0, changed: 0, failed: 0 };
      const stuck = (await db.query<{ id: string; shipment_id: string }>("UPDATE shipment_api_bookings SET status='uncertain',error_code='INTERRUPTED' WHERE status='pending' AND created_at<$1 RETURNING id,shipment_id", [new Date(at.getTime() - STUCK_BOOKING_MINUTES * 60000)])).rows;
      for (const b of stuck) { await db.transaction(t => audit(t, b.shipment_id, null, 'api_booking_uncertain', 'The booking was interrupted before the provider’s answer was saved.')); out.stuck++; }
      const rows = (await db.query<ApiRow>("SELECT * FROM logistics_provider_api WHERE adapter IN ('gocaby','jamforte')")).rows;
      for (const row of rows) {
        if (!clients(row.adapter, row.environment)) continue;
        if (row.adapter === 'jamforte') {
          // Webhooks are signed and applied directly; this read covers the ones that never arrive.
          const due = (await db.query<{ id: string; provider_order_id: string }>(`SELECT id,provider_order_id FROM shipments WHERE provider_id=$1 AND provider_order_id IS NOT NULL AND provider_delivered_at IS NULL AND (provider_status IS NULL OR provider_status <> ALL($4))
            AND state NOT IN ('delivery_verified','returned','cancelled') AND (provider_checked_at IS NULL OR provider_checked_at<$2) ORDER BY provider_checked_at NULLS FIRST LIMIT $3`, [row.provider_id, new Date(at.getTime() - SYNC_EVERY_MINUTES * 60000), limit, JAMFORTE_EXCEPTION_STATUSES as unknown as string[]])).rows;
          for (const d of due) {
            try {
              const o = await jamforte(row).order(d.provider_order_id);
              const r = await db.transaction(async t => {
                const s = (await t.query<ShipmentStatusRow & { provider_order_id: string | null }>('SELECT id,provider_status_at,provider_delivered_at,provider_status,provider_order_id FROM shipments WHERE id=$1 FOR UPDATE', [d.id])).rows[0];
                await t.query('UPDATE shipments SET provider_checked_at=$2 WHERE id=$1', [d.id, at]);
                if (s.provider_order_id !== d.provider_order_id) return { outcome: 'ignored_stale' };
                const when = o.updatedAt && !Number.isNaN(o.updatedAt.getTime()) ? o.updatedAt : at;
                return applyProviderUpdate(t, s, { status: o.status, payment: o.paymentStatus, at: when, delivered: o.status === 'DELIVERED', label: 'Background check' });
              });
              out.checked++; if (r.outcome === 'applied') out.changed++;
            } catch { out.failed++; await db.query('UPDATE shipments SET provider_checked_at=$2 WHERE id=$1', [d.id, at]); }
          }
          continue;
        }
        const hints = (await db.query<{ id: string }>("SELECT id FROM logistics_webhook_events WHERE provider_id=$1 AND outcome='received' AND received_at<$2 ORDER BY attempts,received_at LIMIT $3", [row.provider_id, new Date(at.getTime() - 60000), limit])).rows;
        for (const h of hints) { await processHint(h.id).catch(() => { out.failed++; }); out.hints++; }
        const due = (await db.query<{ id: string; tracking_number: string }>(`SELECT id,tracking_number FROM shipments WHERE provider_id=$1 AND tracking_number IS NOT NULL AND provider_delivered_at IS NULL AND provider_status IS DISTINCT FROM 'CANCELLED'
          AND state NOT IN ('delivery_verified','returned') AND (provider_checked_at IS NULL OR provider_checked_at<$2) ORDER BY provider_checked_at NULLS FIRST LIMIT $3`, [row.provider_id, new Date(at.getTime() - SYNC_EVERY_MINUTES * 60000), limit])).rows;
        for (const d of due) {
          try {
            const o = await gocaby(row).track(d.tracking_number);
            const r = await db.transaction(async t => {
              const s = (await t.query<VerifiedRow & { tracking_number: string | null }>(`SELECT ${VERIFIED_COLUMNS},tracking_number FROM shipments WHERE id=$1 FOR UPDATE`, [d.id])).rows[0];
              return s.tracking_number === d.tracking_number ? applyVerified(t, s, o, 'Background check') : { outcome: 'ignored_stale', detail: '' };
            });
            out.checked++; if (r.outcome === 'applied') out.changed++; if (r.outcome === 'failed') out.failed++;
          } catch { out.failed++; await db.query('UPDATE shipments SET provider_checked_at=$2 WHERE id=$1', [d.id, at]); }
        }
      }
      return out;
    },
    /**
     * Admin: compares Fendora's GoCaby bookings with GoCaby's own list. Read-only. Uses the
     * paginated list (newest 500 at most); "complete" says whether every page was read.
     */
    async reconcileBookings(secret: string | undefined, providerId: string) {
      await db.transaction(t => actor(t, secret, 'admin'));
      const row = await db.transaction(t => apiRow(t, providerId));
      type Theirs = { providerOrderId: string | null; trackingNumber: string | null; status: string | null; rawStatus: string | null; feeKobo: number | null; reference: string | null };
      const theirs: Theirs[] = []; let pages = 1, page = 0, track: (n: string, id: string | null) => Promise<Theirs>;
      if (row.adapter === 'jamforte') {
        const j = jamforte(row), shape = (o: ReturnType<typeof parseProviderOrder>): Theirs => ({ ...o, rawStatus: o.status });
        for (page = 1; page <= Math.min(pages, 10); page++) { const r = await j.orders(page, 50).catch(providerFail); pages = r.totalPages; theirs.push(...r.orders.map(shape)); }
        page--; // keep "page >= pages" meaning every page was read
        track = async (_n, id) => { if (!id) throw new ProviderCallError('PROVIDER_NOT_FOUND', 'No JAM-Forte order id.', 404, false); return shape(await j.order(id)); };
      } else {
        const c = gocaby(row);
        for (; page < Math.min(pages, 10); page++) { const r = await c.list({ page, size: 50 }).catch(providerFail); pages = r.totalPages; theirs.push(...r.shipments); }
        track = n => c.track(n);
      }
      const ours = (await db.query<{ booking_id: string; shipment_id: string; reference: string; status: string; provider_order_id: string | null; tracking_number: string | null; quoted_fee_kobo: string | null; state: string }>(
        `SELECT b.id AS booking_id,b.shipment_id,s.reference,b.status,b.provider_order_id,b.tracking_number,b.quoted_fee_kobo,s.state FROM shipment_api_bookings b JOIN shipments s ON s.id=b.shipment_id
         WHERE b.provider_id=$1 AND b.environment=$2 AND b.status IN ('confirmed','cancelled','uncertain') ORDER BY b.created_at DESC LIMIT 200`, [providerId, row.environment])).rows;
      const issues: { code: string; reference: string | null; shipmentId: string | null; trackingNumber: string | null; message: string }[] = [], seen = new Set<string>();
      const naira = (k: number) => `₦${(k / 100).toLocaleString('en-NG')}`;
      let direct = 0, unchecked = 0;
      for (const b of ours) {
        const add = (code: string, message: string) => issues.push({ code, reference: b.reference, shipmentId: b.shipment_id, trackingNumber: b.tracking_number, message });
        if (b.status === 'uncertain') { add('UNRESOLVED_BOOKING', 'The booking outcome is still unknown. Resolve it in the shipment panel.'); continue; }
        let t = theirs.find(x => (b.provider_order_id && x.providerOrderId === b.provider_order_id) || (b.tracking_number && x.trackingNumber === b.tracking_number));
        if (!t && b.tracking_number) {
          // The sandbox list leaves some shipments out, so ask for the missing ones by tracking number.
          if (direct >= 20) { unchecked++; continue; }
          direct++;
          try { t = await track(b.tracking_number, b.provider_order_id); } catch (e) { if (e instanceof ProviderCallError && (e.code === 'PROVIDER_NOT_FOUND' || e.status === 404)) add('MISSING_AT_PROVIDER', 'The courier does not have this booking.'); else unchecked++; continue; }
        }
        if (!t) { add('MISSING_AT_PROVIDER', 'The courier does not have this booking.'); continue; }
        if (t.providerOrderId) seen.add(t.providerOrderId);
        const active = t.status !== null && t.status !== 'CANCELLED' && t.status !== 'DELIVERED';
        if (b.status === 'cancelled' && t.status !== 'CANCELLED') add('STILL_ACTIVE_AT_PROVIDER', `Cancelled in Fendora but the courier says ${t.status ?? t.rawStatus}. A rider may still come.`);
        if (b.status === 'confirmed' && t.status === 'CANCELLED' && !['returned', 'delivery_verified'].includes(b.state)) add('CANCELLED_AT_PROVIDER', 'The courier cancelled this booking. Release it and choose a courier again.');
        if (b.status === 'confirmed' && b.state === 'cancelled' && active) add('SHIPMENT_CANCELLED', 'The Fendora shipment is cancelled but the courier booking is still open. Cancel it.');
        if (b.status === 'confirmed' && b.state === 'delivery_verified' && t.status !== 'DELIVERED') add('STATUS_MISMATCH', `Fendora verified the delivery but the courier says ${t.status ?? t.rawStatus}.`);
        if (b.quoted_fee_kobo !== null && t.feeKobo !== null && t.feeKobo !== Number(b.quoted_fee_kobo)) add('FEE_MISMATCH', `The courier charged ${naira(t.feeKobo)}; Fendora booked at ${naira(Number(b.quoted_fee_kobo))}.`);
      }
      // A GoCaby shipment carrying a Fendora reference that Fendora never recorded: a possible duplicate.
      for (const t of theirs) if (t.reference && t.providerOrderId && !seen.has(t.providerOrderId) && t.status !== 'CANCELLED') issues.push({ code: 'UNKNOWN_TO_FENDORA', reference: t.reference, shipmentId: null, trackingNumber: t.trackingNumber, message: `The courier has an open booking for ${t.reference} that Fendora did not record. Possible duplicate.` });
      return { environment: row.environment, providerShipments: theirs.length, fendoraBookings: ours.length, complete: page >= pages && unchecked === 0, unchecked, issues };
    },
    /**
     * Admin: JAM-Forte postpaid invoices against Fendora's own bookings. Reads GET /v1/partner/billing
     * and the partner order list (each order names its settlementInvoiceId). With import=true, an invoice
     * Fendora has not recorded yet is copied into Invoices (status "received") with one line per courier
     * order, so it can be reconciled and paid there. Never pays anything and never marks an invoice paid.
     */
    async reconcileInvoices(secret: string | undefined, providerId: string, input: Record<string, unknown> = {}) {
      const by = await db.transaction(t => actor(t, secret, 'admin'));
      const row = await db.transaction(t => apiRow(t, providerId));
      const c = jamforte(row), billing = await c.billing().catch(providerFail);
      const orders: Array<ReturnType<typeof parseProviderOrder>> = []; let pages = 1, page = 1;
      for (; page <= Math.min(pages, 10); page++) { const r = await c.orders(page, 50).catch(providerFail); pages = r.totalPages; orders.push(...r.orders); }
      const ours = (await db.query<{ shipment_id: string; reference: string; status: string; provider_order_id: string | null; tracking_number: string | null; quoted_fee_kobo: string | null; state: string }>(
        `SELECT b.shipment_id,s.reference,b.status,b.provider_order_id,b.tracking_number,b.quoted_fee_kobo,s.state FROM shipment_api_bookings b JOIN shipments s ON s.id=b.shipment_id
         WHERE b.provider_id=$1 AND b.environment=$2 AND b.status IN ('confirmed','cancelled') AND b.provider_order_id IS NOT NULL`, [providerId, row.environment])).rows;
      const byOrder = new Map(ours.map(o => [o.provider_order_id!, o]));
      const naira = (k: number) => `₦${(k / 100).toLocaleString('en-NG')}`;
      const imported: string[] = [];
      const invoices = [];
      for (const inv of billing.invoices) {
        const lines = orders.filter(o => o.settlementInvoiceId === inv.id);
        const issues: string[] = [];
        const linesKobo = lines.reduce((n, o) => n + (o.status === 'CANCELLED' ? 0 : o.feeKobo ?? 0), 0);
        if (inv.totalKobo !== null && inv.totalKobo !== linesKobo) issues.push(`Invoice total ${naira(inv.totalKobo)} differs from its active orders (${naira(linesKobo)}). Ask JAM-Forte whether cancelled orders are charged.`);
        if (inv.orderCount !== null && inv.orderCount !== lines.length) issues.push(`JAM-Forte counts ${inv.orderCount} orders; Fendora found ${lines.length} in the order list.`);
        const detail = lines.map(o => {
          const mine = o.providerOrderId ? byOrder.get(o.providerOrderId) : undefined;
          if (!mine) issues.push(`${o.trackingNumber ?? o.providerOrderId}: not booked through Fendora's API (manual booking or unknown). Check before paying.`);
          else {
            if (mine.quoted_fee_kobo !== null && o.feeKobo !== null && Number(mine.quoted_fee_kobo) !== o.feeKobo) issues.push(`${mine.reference}: charged ${naira(o.feeKobo)}, booked at ${naira(Number(mine.quoted_fee_kobo))}.`);
            if (o.status === 'CANCELLED' && mine.status === 'confirmed') issues.push(`${mine.reference}: cancelled at JAM-Forte but still booked in Fendora.`);
          }
          return { providerOrderId: o.providerOrderId, trackingNumber: o.trackingNumber, status: o.status, feeKobo: o.feeKobo, shipmentId: mine?.shipment_id ?? null, reference: mine?.reference ?? o.reference };
        });
        const recorded = (await db.query<{ id: string; status: string; total_kobo: string }>('SELECT id,status,total_kobo FROM provider_invoices WHERE provider_id=$1 AND invoice_number=$2 ORDER BY created_at LIMIT 1', [providerId, inv.invoiceNumber])).rows[0];
        if (recorded && inv.totalKobo !== null && Number(recorded.total_kobo) !== inv.totalKobo && inv.status === 'OPEN') issues.push(`Recorded at ${naira(Number(recorded.total_kobo))}; the open invoice is now ${naira(inv.totalKobo)}. It is still collecting orders.`);
        if (inv.status === 'PAID' && recorded && recorded.status !== 'paid') issues.push('JAM-Forte says this invoice is paid; record the payment reference in Invoices.');
        if (inv.status === 'OVERDUE') issues.push('OVERDUE: JAM-Forte suspends rider dispatch until it is settled.');
        let recordedId = recorded?.id ?? null;
        // Only a closed cycle is imported: an OPEN invoice still changes as orders are added.
        if (!recorded && input.import === true && inv.status !== 'OPEN' && inv.totalKobo !== null && inv.periodStart && inv.periodEnd && inv.dueDate) {
          recordedId = await db.transaction(async t => {
            await t.query('SELECT provider_id FROM logistics_provider_api WHERE provider_id=$1 FOR UPDATE', [providerId]);
            const again = (await t.query<{ id: string }>('SELECT id FROM provider_invoices WHERE provider_id=$1 AND invoice_number=$2', [providerId, inv.invoiceNumber])).rows[0];
            if (again) return again.id;
            const id = randomUUID(), day = (v: string) => v.slice(0, 10);
            await t.query("INSERT INTO provider_invoices(id,provider_id,invoice_number,period_start,period_end,total_kobo,received_on,due_on,status,status_note,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'received',$9,$10)",
              [id, providerId, inv.invoiceNumber, day(inv.periodStart!), day(inv.periodEnd!), inv.totalKobo, new Date(now()).toISOString().slice(0, 10), day(inv.dueDate!), `Imported from JAM-Forte (${inv.status}, ${row.environment}).`, by]);
            for (const l of detail) if (l.feeKobo !== null) await t.query('INSERT INTO provider_invoice_lines(id,invoice_id,booking_reference,shipment_id,amount_kobo,description,created_by) VALUES($1,$2,$3,$4,$5,$6,$7)',
              [randomUUID(), id, l.trackingNumber, l.shipmentId, l.status === 'CANCELLED' ? 0 : l.feeKobo, `JAM-Forte ${l.trackingNumber ?? l.providerOrderId} (${l.status ?? 'unknown'})${l.reference ? ` for ${l.reference}` : ''}`.slice(0, 300), by]);
            await providerAudit(t, by, 'logistics_invoice_imported', `${providerId} ${inv.invoiceNumber} ${naira(inv.totalKobo!)}`);
            return id;
          });
          imported.push(inv.invoiceNumber);
        }
        invoices.push({ ...inv, recordedId, recordedStatus: recorded?.status ?? null, orders: detail, issues });
      }
      return { environment: row.environment, billingMode: billing.billingMode, settlementCycle: billing.settlementCycle, gracePeriodDays: billing.gracePeriodDays, nextSettlementDate: billing.nextSettlementDate, dispatchSuspended: billing.dispatchSuspended, complete: page > pages, imported, invoices };
    },
    /**
     * JAM-Forte can send order.created before our booking call returns, so the event is stored as
     * "unmatched". Once the booking is linked, re-run those events. Never throws.
     */
    async replayUnmatched(providerId: string, providerOrderId: string | null, trackingNumber: string | null) {
      if (!providerOrderId && !trackingNumber) return 0;
      try {
        const ids = (await db.query<{ id: string }>("UPDATE logistics_webhook_events SET outcome='received',detail=NULL WHERE provider_id=$1 AND outcome='unmatched' AND ((provider_order_id IS NOT NULL AND provider_order_id=$2) OR (tracking_number IS NOT NULL AND tracking_number=$3)) RETURNING id",
          [providerId, providerOrderId, trackingNumber])).rows;
        for (const { id } of ids) await service.processWebhook(id);
        return ids.length;
      } catch { return 0; }
    },
  };
  return service;
}
const webhookTokenReady = () => (process.env.GOCABY_WEBHOOK_TOKEN?.trim().length ?? 0) >= 32;
/** Operations-worker entry: does nothing while logistics is off or before migration 033 is applied. */
export async function syncCouriers(db: Database, key: string) {
  if (process.env.LOGISTICS_ENABLED !== 'true') return null;
  return logisticsApi(db, key).sync();
}
