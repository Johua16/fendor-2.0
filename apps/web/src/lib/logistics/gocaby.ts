// GoCaby ("GoApp") business API client. Sources: GoCaby's integration guide v1.0 and sandbox replies
// recorded on 22 Dec 2026 (both summarised in docs/handoffs/gocaby-integration.md). Server-only.
//
// The Vendor ID is the only credential. GoCaby wants it in the x-auth-user header, in request bodies
// and in some query strings, and echoes it back in replies (vendorId, createdBy, modifiedBy, userId) and
// error messages. So: never log a URL or a raw reply from this module; use excerpt().
//
// Sandbox behaviour that differs from the guide, handled here:
//  - a cancelled shipment is tracked as "CANCEL", not "CANCELLED";
//  - packageType FRAGILE and DOCUMENT are refused with 400 (OTHERS and FOOD work);
//  - only Nigerian receiver numbers are accepted;
//  - multi-stop entries must be {"location":{name,latitude,longitude}};
//  - an accepted cancel has an empty body, so callers must track afterwards;
//  - an unknown tracking code is a 400, not a 404.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ProviderCallError, nairaToKobo, type Fetcher, type OrderRequest, type QuoteRequest } from './jamforte.ts';

export type GoCabyEnvironment = 'sandbox' | 'live';
/** apiKey (X-API-Key) is required with the Vendor ID on every call except tracking since 29 Dec 2026.
 * apiToken (x-auth-token-key) is only needed for the webhook management endpoints (GoApp, 23 Dec 2026). */
export type GoCabyConfig = { vendorId: string; environment: GoCabyEnvironment; timeoutMs?: number; apiKey?: string | null; apiToken?: string | null };
export const GOCABY_HOSTS: Record<GoCabyEnvironment, string> = {
  sandbox: 'https://dev-api.gocaby.com/grocery/v1/business-api',
  // The guide says api.gocaby.com, which has no DNS record. This is the host GoApp's own vendor portal
  // uses; the estimate call answers there (checked 28 Dec 2026).
  live: 'https://prod-api.gocaby.com/grocery/v1/business-api',
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Live never falls back to the sandbox Vendor ID, and the host always follows the environment. */
export function goCabyConfigFromEnv(env: Record<string, string | undefined> = process.env): GoCabyConfig | null {
  const environment: GoCabyEnvironment = env.GOCABY_ENVIRONMENT === 'live' ? 'live' : 'sandbox';
  const vendorId = (environment === 'live' ? env.GOCABY_VENDOR_ID : env.GOCABY_TEST_VENDOR_ID)?.trim();
  if (!vendorId || !UUID.test(vendorId)) return null;
  const apiToken = (environment === 'live' ? env.GOCABY_API_TOKEN : env.GOCABY_TEST_API_TOKEN)?.trim() || null;
  const apiKey = (environment === 'live' ? env.GOCABY_API_KEY : env.GOCABY_TEST_API_KEY)?.trim() || null;
  return { vendorId, environment, timeoutMs: Number(env.GOCABY_TIMEOUT_MS) || 10000, apiKey, apiToken };
}

/**
 * GoApp's signed webhooks (confirmed by their engineers, 23 Dec 2026): X-GoApp-Signature is "v1=" and the
 * hex HMAC-SHA256 of `${X-GoApp-Timestamp}.${raw body}` with the signing secret. The timestamp must be
 * within toleranceSec of now (unix seconds, unix milliseconds or ISO time are accepted, signed exactly as sent).
 */
export function verifyGoCabySignature(rawBody: string, timestamp: string | null, signature: string | null, secret: string | undefined, nowMs = Date.now(), toleranceSec = 300) {
  if (!secret || !timestamp || !signature) return false;
  const ts = timestamp.trim();
  if (ts.length > 40) return false;
  const when = /^\d{13}$/.test(ts) ? Number(ts) : /^\d{9,11}$/.test(ts) ? Number(ts) * 1000 : /^\d{4}-\d\d-\d\dT/.test(ts) ? Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(ts) ? ts : `${ts}Z`) : NaN;
  if (!Number.isFinite(when) || Math.abs(nowMs - when) > toleranceSec * 1000) return false;
  const given = signature.trim().split(',').map(p => p.trim()).find(p => p.startsWith('v1='))?.slice(3) ?? '';
  if (!/^[0-9a-f]{64}$/i.test(given)) return false;
  const expected = Buffer.from(createHmac('sha256', secret).update(`${ts}.${rawBody}`, 'utf8').digest('hex'));
  const g = Buffer.from(given.toLowerCase());
  return g.length === expected.length && timingSafeEqual(g, expected);
}
/** A signing secret in a reply we have not seen documented: the first plausible string field. */
export function secretFromReply(body: unknown): string | null {
  const b = obj(body), d = Object.keys(obj(b.data)).length ? obj(b.data) : b;
  for (const k of ['signingSecret', 'secret', 'webhookSecret', 'signing_secret']) { const v = str(d[k]); if (v && v.length >= 16 && v.length <= 200) return v; }
  return null;
}

export const GOCABY_STATUSES = ['INITIATED', 'AVAILABLE_FOR_PICKUP', 'ASSIGNED', 'ACCEPTED', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED'] as const;
export type GoCabyStatus = typeof GOCABY_STATUSES[number];
export function normaliseStatus(value: unknown): GoCabyStatus | null {
  const s = typeof value === 'string' ? value.trim().toUpperCase() : '';
  const mapped = s === 'CANCEL' || s === 'CANCELED' ? 'CANCELLED' : s;
  return (GOCABY_STATUSES as readonly string[]).includes(mapped) ? mapped as GoCabyStatus : null;
}
/** GoCaby allows cancellation only before a courier is assigned. */
export const CANCELLABLE_STATUSES: readonly GoCabyStatus[] = ['INITIATED', 'AVAILABLE_FOR_PICKUP'];
/**
 * Is a verified status change plausible? Riders may drop a job before collecting it, so any move
 * between the pre-pickup statuses is fine. Nothing leaves DELIVERED or CANCELLED, and a parcel in
 * transit never goes back to waiting for a rider. Refused moves are shown to an admin.
 */
export function statusMove(from: string | null, to: GoCabyStatus): 'ok' | 'same' | 'refused' {
  const f = normaliseStatus(from);
  if (!f) return 'ok';
  if (f === to) return 'same';
  if (f === 'DELIVERED' || f === 'CANCELLED') return 'refused';
  if (f === 'IN_TRANSIT') return to === 'DELIVERED' || to === 'CANCELLED' ? 'ok' : 'refused';
  return 'ok';
}

const obj = (v: unknown) => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const str = (v: unknown) => typeof v === 'string' && v.trim() ? v.trim() : null;
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : null;
/** Times arrive without a zone ("2026-12-22T08:41:17.99"); the sandbox clock is UTC. */
export function parseTime(v: unknown): Date | null {
  const s = str(v); if (!s) return null;
  const d = new Date(/(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : `${s.replace(/(\.\d{3})\d+$/, '$1')}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}
/** GoCaby refuses non-Nigerian receiver numbers. Returns +234XXXXXXXXXX or null. */
export function nigerianPhone(v: string | null | undefined): string | null {
  const m = /^(?:\+?234|0)([789]\d{9})$/.exec((v ?? '').replace(/[\s()-]/g, ''));
  return m ? `+234${m[1]}` : null;
}

export type GoCabyLocation = { name: string; lat: number; lng: number };
const location = (l: GoCabyLocation) => ({ name: l.name.slice(0, 250), latitude: l.lat, longitude: l.lng });
export type Estimate = { feeKobo: number | null; distanceKm: number | null; durationMinutes: number | null; available: boolean };
/**
 * Amounts are naira. If several services are available the dearest is used, because the create call has
 * no way to choose one. "available" is not proof of coverage: the sandbox says true for Abuja to Lagos.
 */
export function parseEstimate(body: unknown): Estimate {
  const b = obj(body), options = (Array.isArray(b.details) ? b.details : []).map(obj).filter(d => d.available !== false);
  const fees = options.map(d => nairaToKobo(d.amountToPay)).filter((k): k is number => k !== null && k > 0);
  return { feeKobo: fees.length ? Math.max(...fees) : null, distanceKm: num(b.distanceInKm), durationMinutes: num(b.duration), available: fees.length > 0 };
}
export type GoCabyShipment = {
  providerOrderId: string | null; trackingNumber: string | null; status: GoCabyStatus | null; rawStatus: string | null; riderAssigned: boolean;
  feeKobo: number | null; paymentMethod: string | null; updatedAt: Date | null; createdAt: Date | null; reference: string | null;
  /** Secret: seal before storing, never log. */
  completionPin: string | null;
};
export function parseShipment(body: unknown): GoCabyShipment {
  const b = obj(body), s = str(b.trackingNumber) || str(b.id) ? b : obj(b.data);
  const text = [s.packageDescription, ...(Array.isArray(s.shipmentItems) ? s.shipmentItems.map(i => obj(i).title) : [])].map(v => String(v ?? '')).join(' ');
  const pin = s.deliveryCompletionPin;
  return {
    providerOrderId: str(s.id), trackingNumber: str(s.trackingNumber), status: normaliseStatus(s.status), rawStatus: str(s.status)?.slice(0, 40) ?? null, riderAssigned: !!s.driverId,
    feeKobo: nairaToKobo(s.amountCharged), paymentMethod: str(s.paymentMethod)?.slice(0, 40) ?? null, updatedAt: parseTime(s.modifiedAt), createdAt: parseTime(s.createdAt),
    reference: /FSH-[0-9A-Z]{8}/.exec(text)?.[0] ?? null, completionPin: str(pin) ?? (num(pin) !== null ? String(pin) : null),
  };
}
/** The only part of a GoCaby reply that may be stored or shown to an admin: an allow-list, not a redaction. */
export function excerpt(body: unknown) {
  const s = parseShipment(body), b = obj(body);
  return { id: s.providerOrderId, trackingNumber: s.trackingNumber, status: s.rawStatus, riderAssigned: s.riderAssigned, amountChargedKobo: s.feeKobo, paymentMethod: s.paymentMethod, type: str(b.type), distanceKm: num(b.distanceInkKm), durationMinutes: num(b.durationInMin) };
}

/** Extra vendor pickups for one combined trip (in route order). Contact phones go in tellNumber. */
export type GoCabyStop = { name: string; lat: number; lng: number; note: string; tellNumber: string };
export type GoCabyOrder = OrderRequest & { reference: string; landmark?: string | null; instructions?: string | null; surprise?: boolean; approximateDelivery?: boolean; categories?: string[]; extraPickups?: GoCabyStop[]; extraReferences?: string[] };
export function createBody(cfg: GoCabyConfig, r: GoCabyOrder) {
  const fragile = r.categories?.includes('fragile') ?? false, one = (s: string) => s.replace(/\s+/g, ' ').trim();
  const note = [
    `Pickup contact: ${r.pickupContactName} ${r.pickupContactPhone}.`, // there is no pickup-contact field
    fragile ? 'FRAGILE, handle with care.' : '',
    // Before the customer's own words, so it is never cut off.
    r.approximateDelivery ? 'The map pin is only the middle of the area: use the written address and call before setting off.' : '',
    r.landmark ? `Landmark: ${one(r.landmark)}.` : '',
    // "Surprise" is not written anywhere: the rider and others at the courier read this note.
    r.surprise ? 'Call the number given before arriving and say only that you have a parcel.' : r.instructions ? one(r.instructions) : '',
  ].filter(Boolean).join(' ').slice(0, 480);
  return {
    vendorId: cfg.vendorId, receiverName: r.recipientName, receiverPhoneNumber: r.recipientPhone,
    // Contents, price and sender are never described.
    packageDescription: `Fendora parcel ${r.reference}`, directionNote: note,
    // No documented call marks a shipment ready later, and Fendora books only when the parcel is ready.
    markAsReady: true, packageType: r.categories?.includes('perishable') ? 'FOOD' : 'OTHERS',
    pickupLocation: location({ name: `${r.pickupAddress}, ${r.pickupCity}`, lat: r.pickupLat, lng: r.pickupLng }),
    shipmentLocation: location({ name: `${r.deliveryAddress}, ${r.deliveryCity}`, lat: r.deliveryLat, lng: r.deliveryLng }),
    items: [{ title: `Fendora parcel ${r.reference}`, qty: r.quantity, weight: r.weightKg }, ...(r.extraReferences ?? []).map(ref => ({ title: `Fendora parcel ${ref}`, qty: 1, weight: r.weightKg }))],
    // Multi-stop (confirmed by GoApp 23 Dec 2026, same stops array as the estimate; checked in the sandbox):
    // the further pickups in order, then the recipient as the final stop.
    ...(r.extraPickups?.length ? { stops: multiStops(r.extraPickups, { name: `${r.deliveryAddress}, ${r.deliveryCity}`, lat: r.deliveryLat, lng: r.deliveryLng, note: note || 'Final delivery', tellNumber: r.recipientPhone }) } : {}),
  };
}
export function multiStops(pickups: GoCabyStop[], recipient: GoCabyStop) {
  return [...pickups, recipient].map((p, i, all) => ({ location: location(p), order: i + 1, finalStop: i === all.length - 1, note: p.note.slice(0, 250), tellNumber: p.tellNumber }));
}

export function goCabyClient(cfg: GoCabyConfig, fetcher: Fetcher = (u, i) => fetch(u, i)) {
  const base = GOCABY_HOSTS[cfg.environment];
  const scrub = (s: string) => [cfg.apiKey, cfg.apiToken].reduce<string>((t, x) => x ? t.replaceAll(x, '[key]') : t, s).replaceAll(cfg.vendorId, '[vendor id]').replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, '[id]').replace(/\+?\d{10,}/g, '[number]').slice(0, 300);
  async function call(method: 'GET' | 'POST' | 'PUT', path: string, query: Record<string, string>, body: unknown, writes: boolean, auth: boolean | 'token'): Promise<unknown> {
    if (auth && !cfg.apiKey) throw new ProviderCallError('PROVIDER_CREDENTIALS_MISSING', 'The GoCaby API key (X-API-Key) is not configured.', null, false);
    if (auth === 'token' && !cfg.apiToken) throw new ProviderCallError('PROVIDER_CREDENTIALS_MISSING', 'The GoCaby API token (x-auth-token-key) is not configured.', null, false);
    const qs = new URLSearchParams(query).toString(), controller = new AbortController(), timer = setTimeout(() => controller.abort(), cfg.timeoutMs ?? 10000);
    let res: Response, text: string;
    try {
      res = await fetcher(`${base}${path}${qs ? `?${qs}` : ''}`, { method, signal: controller.signal, redirect: 'manual',
        headers: { accept: 'application/json', ...(auth ? { 'x-auth-user': cfg.vendorId, 'x-api-key': cfg.apiKey! } : {}), ...(auth === 'token' && cfg.apiToken ? { 'x-auth-token-key': cfg.apiToken } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
      text = await res.text();
    } catch (e) {
      const timeout = (e as Error)?.name === 'AbortError';
      throw new ProviderCallError(timeout ? 'PROVIDER_TIMEOUT' : 'PROVIDER_UNREACHABLE', timeout ? 'GoCaby did not answer in time.' : 'GoCaby could not be reached.', null, writes);
    } finally { clearTimeout(timer); }
    let parsed: unknown = null;
    try { parsed = text ? JSON.parse(text) : null; } catch { parsed = null; }
    if (res.ok) return parsed;
    const message = scrub(str(obj(parsed).message) ?? `HTTP ${res.status}`);
    // The sandbox answers 404 "Vendor with id … does not exist" for a bad Vendor ID.
    const badVendor = res.status === 401 || res.status === 403 || (res.status === 404 && /vendor/i.test(message));
    const code = badVendor ? 'PROVIDER_AUTH_FAILED' : res.status === 404 || /cannot find|does not exist/i.test(message) ? 'PROVIDER_NOT_FOUND' : res.status >= 400 && res.status < 500 ? 'PROVIDER_REJECTED' : 'PROVIDER_ERROR';
    // Anything but a clear 4xx refusal of a write may still have taken effect.
    throw new ProviderCallError(code, message, res.status, writes && (res.status < 400 || res.status >= 500 || res.status === 408));
  }
  const vendor = { vendorId: cfg.vendorId };
  async function estimate(pickup: GoCabyLocation, dropOff: GoCabyLocation, stops: GoCabyLocation[] = [], scheduled = false): Promise<Estimate> {
    // With stops, the drop-off is repeated as the final stop: the same array the create call takes, so both are priced the same way.
    const body = stops.length ? multiStops(stops.map(s => ({ ...s, note: '', tellNumber: '' })), { ...dropOff, note: '', tellNumber: '' }).map(({ note: _n, tellNumber: _t, ...x }) => x) : [];
    return parseEstimate(await call('POST', '/shipments/estimate', vendor, { pickup: location(pickup), dropOff: location(dropOff), stops: body, scheduled }, false, true));
  }
  return {
    environment: cfg.environment,
    estimate,
    quote: async (r: QuoteRequest) => {
      const e = await estimate({ name: `Pickup, ${r.pickupState}`, lat: r.pickupLat, lng: r.pickupLng }, { name: `Delivery, ${r.deliveryState}`, lat: r.deliveryLat, lng: r.deliveryLng });
      return { raw: e as unknown, feeKobo: e.feeKobo, distanceKm: e.distanceKm, durationMinutes: e.durationMinutes };
    },
    /** Never retried: an uncertain failure must be reconciled by an admin. */
    createShipment: async (r: GoCabyOrder) => { const raw = await call('POST', '/shipments/create', {}, createBody(cfg, r), true, true); return { raw: excerpt(raw), shipment: parseShipment(raw) }; },
    track: async (trackingNumber: string) => parseShipment(await call('GET', '/shipments/track', { trackingCode: trackingNumber }, null, false, false)),
    /** The reply is empty: track the shipment afterwards to confirm. */
    cancel: async (shipmentId: string) => { await call('PUT', `/shipments/${encodeURIComponent(shipmentId)}/cancel`, {}, null, true, true); },
    // Webhook management (GoApp engineers, 23 Dec 2026; needs x-auth-user + x-auth-token-key). Request
    // and reply bodies are not documented: the URL is sent as {url}, and replies are kept as excerpts.
    setWebhook: async (url: string) => { await call('PUT', '/webhooks', {}, { url }, false, 'token'); return { url }; },
    testWebhook: async () => { await call('POST', '/webhooks/test', {}, {}, false, 'token'); return { sent: true }; },
    /** Returns the new signing secret if the reply carries one. The old secret stops working. */
    rotateWebhookSecret: async () => secretFromReply(await call('POST', '/webhooks/rotate-secret', {}, {}, true, 'token')),
    webhookDeliveries: async () => {
      const raw = await call('GET', '/webhooks/deliveries', {}, null, false, 'token'), b = obj(raw);
      const list = (Array.isArray(raw) ? raw : Array.isArray(b.content) ? b.content : Array.isArray(b.data) ? b.data : []).map(obj).slice(0, 50);
      return list.map(d => ({ id: str(d.id) ?? str(d.deliveryId), event: str(d.event) ?? str(d.eventType), status: str(d.status) ?? (num(d.responseStatus) !== null ? String(d.responseStatus) : null), attempts: num(d.attempts), at: str(d.createdAt) ?? str(d.timestamp) }));
    },
    /** Zero-indexed. The guide calls the count "total"; the sandbox sends "totalElements". */
    list: async (o: { page?: number; size?: number; search?: string; status?: 'ALL' | 'PENDING' | 'IN_TRANSIT' | 'DELIVERED' | 'CANCELLED' } = {}) => {
      const raw = obj(await call('GET', '/shipments/list', { ...vendor, statusFilter: o.status ?? 'ALL', page: String(o.page ?? 0), size: String(o.size ?? 20), ...(o.search ? { search: o.search } : {}) }, null, false, true));
      if (!Array.isArray(raw.content)) throw new ProviderCallError('PROVIDER_RESPONSE_UNRECOGNISED', 'GoCaby sent an unrecognised shipment list.', 200, false);
      return { shipments: raw.content.map(parseShipment), total: num(raw.totalElements) ?? num(raw.total), totalPages: num(raw.totalPages) ?? 1 };
    },
  };
}
export type GoCabyClient = ReturnType<typeof goCabyClient>;

/** Documented webhook body: {trackingNumber, shipmentId, status, vendorId, updatedAt}. Even when signed, the status is read back from GoCaby. */
export function parseGoCabyWebhook(rawBody: string) {
  const b = obj(JSON.parse(rawBody));
  return { trackingNumber: str(b.trackingNumber)?.slice(0, 100) ?? null, shipmentId: str(b.shipmentId)?.slice(0, 100) ?? null, status: normaliseStatus(b.status), rawStatus: str(b.status)?.slice(0, 40) ?? null, vendorId: str(b.vendorId), updatedAt: parseTime(b.updatedAt), rawUpdatedAt: str(b.updatedAt)?.slice(0, 40) ?? '' };
}
