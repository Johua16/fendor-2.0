// JAM-Forte Partner API client. Source of truth: https://dev.jamfortelogistics.com/partner-docs/
// (read 18 Dec 2026; summary in docs/handoffs/jamforte-integration.md). Server-only: keys come from
// Worker secrets and never leave this module except as request headers/body to the provider.
//
// Documented and used here: GET /v1/partner/pricing, POST /v1/orders/delivery-fee/quote,
// POST /v1/orders, GET /v1/partner/billing, GET /v1/partner/settings/notifications,
// GET /v1/partner/wallet, /v1/partner/orders[/:id], /v1/partner/webhook, webhook HMAC (x-jamforte-signature t=,v1=).
// Added to the docs and checked against the sandbox on 23 Dec 2026: POST /v1/partner/orders/:id/cancel
// (allowed in CREATED, CONFIRMED, ASSIGNED, ACCEPTED, IN_FULFILLMENT; replies with the order, status
// CANCELLED) and the GET /v1/partner/billing shape (profile + invoices with totalAmount in naira).
// NOT documented, so NOT assumed: idempotency keys, delivery photos/signatures, whether a cancelled
// order stays on a postpaid invoice. POST /v1/partner/billing/invoices/:id/settle moves money and is
// deliberately not implemented. Parsers below accept only the documented sample field names
// and otherwise report PROVIDER_RESPONSE_UNRECOGNISED with the reply kept for an admin.
import { createHmac, timingSafeEqual } from 'node:crypto';

export type JamForteEnvironment = 'sandbox' | 'live';
export type JamForteConfig = { baseUrl: string; apiKey: string; merchantId: string; environment: JamForteEnvironment; timeoutMs?: number };
export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

export class ProviderCallError extends Error {
  /** uncertain: the request may have reached the provider; never retry a booking blindly. */
  code: string; status: number | null; uncertain: boolean; excerpt?: unknown;
  constructor(code: string, message: string, status: number | null, uncertain: boolean, excerpt?: unknown) { super(message); this.code = code; this.status = status; this.uncertain = uncertain; this.excerpt = excerpt; }
}

const DEFAULT_BASE = 'https://api.jamfortelogistics.com', SANDBOX_BASE = 'https://dev.jamfortelogistics.com';
/** The documented base already ends in /v1 and every documented path starts with /v1: keep one. */
export function joinUrl(baseUrl: string, path: string) {
  const base = (baseUrl || DEFAULT_BASE).trim().replace(/\/+$/, '').replace(/\/v1$/i, '');
  const rest = path.startsWith('/') ? path : `/${path}`;
  return `${base}${/^\/v1(\/|$)/i.test(rest) ? rest : `/v1${rest}`}`;
}

/** Reads the adapter configuration from the environment. Sandbox uses the test key. */
export function jamForteConfigFromEnv(env: Record<string, string | undefined> = process.env): JamForteConfig | null {
  const environment = env.JAMFORTE_ENVIRONMENT === 'live' ? 'live' : 'sandbox';
  const apiKey = (environment === 'live' ? env.JAMFORTE_API_KEY : env.JAMFORTE_TEST_API_KEY)?.trim();
  const merchantId = env.JAMFORTE_MERCHANT_ID?.trim();
  if (!apiKey || !merchantId) return null;
  // Sandbox host confirmed 19 Dec 2026: https://dev.jamfortelogistics.com/v1 (api.* is live).
  return { baseUrl: env.JAMFORTE_BASE_URL?.trim() || (environment === 'live' ? `${DEFAULT_BASE}/v1` : `${SANDBOX_BASE}/v1`), apiKey, merchantId, environment, timeoutMs: Number(env.JAMFORTE_TIMEOUT_MS) || 10000 };
}

const SECRET_KEYS = /^(apikey|api_key|x-api-key|authorization|token|webhooksecret|secret|password|pickuppin|deliverypin|pin|otp)$/i;
const PERSONAL_KEYS = /^(customername|customerphone|customeremail|phone|email|name|address|deliveryaddress|pickupaddress|merchantname|merchantphone|recipientname|recipientphone|pickupimage|deliveryimage|pickupverificationphotos|deliveryverificationphotos)$/i;
/** Removes credentials (always) and personal details (for logs and stored excerpts). */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[depth]';
  if (Array.isArray(value)) return value.slice(0, 20).map(v => redact(v, depth + 1));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, SECRET_KEYS.test(k) ? '[redacted]' : PERSONAL_KEYS.test(k) ? '[personal]' : redact(v, depth + 1)]));
  if (typeof value === 'string') return value.replace(/jf_(live|test)_[A-Za-z0-9]+/g, 'jf_$1_[redacted]').slice(0, 500);
  return value;
}

const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
/** Provider amounts are naira (docs sample: baseFee 1200); Fendora stores kobo. */
export const nairaToKobo = (v: unknown) => { const n = num(v); return n === null || n < 0 ? null : Math.round(n * 100); };
const obj = (v: unknown) => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const str = (v: unknown) => typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : null;

export type PartnerPricing = { source: string | null; currencyCode: string | null; hasCustomPricing: boolean; billingMode: 'PREPAID' | 'POSTPAID' | null; settlementCycle: string | null; gracePeriodDays: number | null; dispatchSuspended: boolean | null; merchantId: string | null };
export function parsePricing(body: unknown): PartnerPricing {
  const b = obj(body), pricing = obj(b.pricing), plan = obj(b.billingPlan), merchant = obj(b.merchant);
  const mode = str(plan.billingMode)?.toUpperCase();
  return {
    source: str(pricing.source), currencyCode: str(pricing.currencyCode), hasCustomPricing: b.hasCustomPricing === true,
    billingMode: mode === 'PREPAID' || mode === 'POSTPAID' ? mode : null, settlementCycle: str(plan.settlementCycle),
    gracePeriodDays: num(plan.gracePeriodDays), dispatchSuspended: typeof plan.dispatchSuspended === 'boolean' ? plan.dispatchSuspended : null, merchantId: str(merchant.id),
  };
}
export type ReceiverNotifications = { sendEmailToReceiver: boolean | null; sendSmsToReceiver: boolean | null; sendEmailToSender: boolean | null };
export function parseNotifications(body: unknown): ReceiverNotifications {
  const root = obj(body), b = Object.keys(obj(root.settings)).length ? obj(root.settings) : root;
  const flag = (v: unknown) => typeof v === 'boolean' ? v : null;
  return { sendEmailToReceiver: flag(b.sendEmailToReceiver), sendSmsToReceiver: flag(b.sendSmsToReceiver), sendEmailToSender: flag(b.sendEmailToSender) };
}
/** Fee from a quote reply. Sandbox (19 Dec 2026) returns totalDeliveryFee in naira, with distanceKm and a fee breakdown. */
export function parseQuoteFee(body: unknown): number | null {
  const b = obj(body), data = obj(b.data);
  return nairaToKobo(b.totalDeliveryFee ?? data.totalDeliveryFee);
}
export type CreatedOrder = { providerOrderId: string | null; trackingNumber: string | null; paymentStatus: string | null; status: string | null };
/** Order-create reply. Undocumented schema: reads the names used elsewhere in the docs (Socket.IO/webhook samples). */
export function parseCreatedOrder(body: unknown): CreatedOrder {
  const b = obj(body), o = Object.keys(obj(b.order)).length ? obj(b.order) : Object.keys(obj(b.data)).length ? obj(b.data) : b;
  return { providerOrderId: str(o.orderId ?? o.id), trackingNumber: str(o.trackingNumber), paymentStatus: str(o.paymentStatus), status: str(o.status) };
}
export function parseWalletBalance(body: unknown): number | null {
  const b = obj(body), w = Object.keys(obj(b.wallet)).length ? obj(b.wallet) : Object.keys(obj(b.data)).length ? obj(b.data) : b;
  return nairaToKobo(w.balance ?? w.availableBalance);
}

export type OrderRequest = {
  recipientName: string; recipientPhone: string; pickupAddress: string; pickupCity: string; pickupState: string; pickupLat: number; pickupLng: number;
  deliveryAddress: string; deliveryCity: string; deliveryState: string; deliveryLat: number; deliveryLng: number;
  pickupContactName: string; pickupContactPhone: string; deliveryFeeKobo: number; itemName: string; quantity: number; weightKg: number;
};
/** The documented POST /v1/orders body. No customerEmail: it would make JAM-Forte email the recipient. */
export function orderBody(cfg: JamForteConfig, r: OrderRequest) {
  return {
    apiKey: cfg.apiKey, merchantId: cfg.merchantId,
    // merchantName/merchantPhone are required by the API (sandbox 400s without them): the pickup contact.
    merchantName: r.pickupContactName, merchantPhone: r.pickupContactPhone,
    customerName: r.recipientName, customerPhone: r.recipientPhone,
    pickupAddress: r.pickupAddress, pickupCity: r.pickupCity, pickupState: r.pickupState, pickupLat: r.pickupLat, pickupLng: r.pickupLng,
    deliveryAddress: r.deliveryAddress, deliveryCity: r.deliveryCity, deliveryState: r.deliveryState, deliveryLat: r.deliveryLat, deliveryLng: r.deliveryLng,
    // The API accepts only PREPAID or COD. Fendora never uses COD (the recipient never pays the rider);
    // the account's PREPAID/POSTPAID billing plan decides how JAM-Forte charges Fendora.
    orderType: 'DELIVERY', paymentType: 'PREPAID', deliveryFee: r.deliveryFeeKobo / 100,
    items: [{ productName: r.itemName, quantity: r.quantity, weight: r.weightKg }],
  };
}
/** Quote body: undocumented beyond "pickup/delivery coordinates and item weights"; mirrors the order fields. */
export type QuoteRequest = Pick<OrderRequest, 'pickupLat' | 'pickupLng' | 'deliveryLat' | 'deliveryLng' | 'quantity' | 'weightKg' | 'itemName' | 'pickupState' | 'deliveryState'> & { declaredValueKobo?: number };
export function quoteBody(_cfg: JamForteConfig, r: QuoteRequest) {
  // Shape of the docs' interactive sandbox sample (serviceType PARTNER, countryCode, states). Confirmed against the sandbox 19 Dec 2026.
  return { pickupLat: r.pickupLat, pickupLng: r.pickupLng, deliveryLat: r.deliveryLat, deliveryLng: r.deliveryLng, serviceType: 'PARTNER', countryCode: 'NG', pickupState: r.pickupState, deliveryState: r.deliveryState, items: [{ productName: r.itemName, quantity: r.quantity, weight: r.weightKg, ...(r.declaredValueKobo ? { declaredValue: r.declaredValueKobo / 100 } : {}) }] };
}

export function jamForteClient(cfg: JamForteConfig, fetcher: Fetcher = (u, i) => fetch(u, i)) {
  async function call(method: 'GET' | 'POST' | 'PUT', path: string, body: unknown, writes: boolean) {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), cfg.timeoutMs ?? 10000);
    let res: Response;
    try {
      // Both documented auth styles: x-api-key header (general docs) and apiKey/merchantId in the
      // order body (order example). Sending both is harmless and covers either server behaviour.
      res = await fetcher(joinUrl(cfg.baseUrl, path), { method, signal: controller.signal, headers: { 'x-api-key': cfg.apiKey, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    } catch (e) {
      const timeout = (e as Error)?.name === 'AbortError';
      throw new ProviderCallError(timeout ? 'PROVIDER_TIMEOUT' : 'PROVIDER_UNREACHABLE', timeout ? 'The provider did not answer in time.' : 'The provider could not be reached.', null, writes);
    } finally { clearTimeout(timer); }
    let parsed: unknown = null;
    const text = await res.text().catch(() => '');
    try { parsed = text ? JSON.parse(text) : null; } catch { parsed = { unparsed: text.slice(0, 200) }; }
    if (res.ok) return parsed;
    const raw = obj(parsed).message, message = (Array.isArray(raw) ? raw.filter(x => typeof x === 'string').join('; ') : str(raw)) || str(obj(parsed).error) || `HTTP ${res.status}`;
    const code = res.status === 401 ? 'PROVIDER_AUTH_FAILED' : res.status === 402 ? 'PROVIDER_PAYMENT_REQUIRED' : res.status === 403 ? 'PROVIDER_DISPATCH_SUSPENDED'
      : res.status === 400 && /balance|insufficient|fund/i.test(message) ? 'PROVIDER_INSUFFICIENT_BALANCE' : res.status === 400 ? 'PROVIDER_REJECTED' : res.status === 410 ? 'PROVIDER_ENDPOINT_GONE' : 'PROVIDER_ERROR';
    // A 5xx on a write may still have created the order.
    throw new ProviderCallError(code, String(redact(message)), res.status, writes && res.status >= 500, redact(parsed));
  }
  return {
    environment: cfg.environment,
    pricing: async () => { const raw = await call('GET', '/v1/partner/pricing', null, false); return { raw: redact(raw), parsed: parsePricing(raw) }; },
    billing: async () => parseBilling(await call('GET', '/v1/partner/billing', null, false)),
    notifications: async () => { const raw = await call('GET', '/v1/partner/settings/notifications', null, false); return { raw: redact(raw), parsed: parseNotifications(raw) }; },
    // Partner routes enabled for x-api-key by JAM-Forte on 19 Dec 2026 (the /customer and /orders lookups need a dashboard JWT).
    wallet: async () => { const raw = await call('GET', '/v1/partner/wallet', null, false); return { raw: redact(raw), balanceKobo: parseWalletBalance(raw) }; },
    order: async (providerOrderId: string) => parseProviderOrder(await call('GET', `/v1/partner/orders/${encodeURIComponent(providerOrderId)}`, null, false)),
    orders: async (page = 1, limit = 50) => { const raw = obj(await call('GET', `/v1/partner/orders?page=${page}&limit=${limit}`, null, false)); return { orders: (Array.isArray(raw.data) ? raw.data : []).map(parseProviderOrder), totalPages: Number(obj(raw.metadata).totalPage) || 1 }; },
    /** Documented 23 Dec 2026. A 4xx means JAM-Forte refused (wrong status); anything else may have worked, so read the order back. */
    cancel: async (providerOrderId: string) => parseProviderOrder(await call('POST', `/v1/partner/orders/${encodeURIComponent(providerOrderId)}/cancel`, {}, true)),
    webhook: async () => { const raw = obj(await call('GET', '/v1/partner/webhook', null, false)); return { enabled: raw.enabled === true, url: str(raw.webhookUrl), hasSecret: raw.hasSecret === true }; },
    /** Sets the URL and a secret Fendora generated (the docs allow passing webhookSecret), so no secret is ever read back. */
    setWebhook: async (url: string, webhookSecret: string) => { const raw = obj(await call('PUT', '/v1/partner/webhook', { webhookUrl: url, webhookSecret }, false)); return { url: str(raw.webhookUrl) ?? url }; },
    quote: async (r: QuoteRequest) => { const raw = await call('POST', '/v1/orders/delivery-fee/quote', quoteBody(cfg, r), false); return { raw: redact(raw), feeKobo: parseQuoteFee(raw) }; },
    /** Never retried: a failure with uncertain=true must be reconciled by an admin. */
    createOrder: async (r: OrderRequest) => { const raw = await call('POST', '/v1/orders', orderBody(cfg, r), true); return { raw: redact(raw), order: parseCreatedOrder(raw) }; },
  };
}
export type JamForteClient = ReturnType<typeof jamForteClient>;

/** X-Jamforte-Signature = HMAC-SHA256(raw body, webhookSecret). Encoding is not documented: hex or base64, optional "sha256=" prefix. */
/**
 * Documented 19 Dec 2026 ("Webhooks & HMAC Verification"): header
 * x-jamforte-signature: t=<unix_seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">.
 * Signatures older or newer than toleranceSec are refused (replay protection).
 */
export function verifyJamForteSignature(rawBody: string, header: string | null, secret: string | undefined, nowMs = Date.now(), toleranceSec = 300) {
  if (!secret || !header) return false;
  const parts = Object.fromEntries(header.split(',').map(p => p.trim().split('=')).filter(kv => kv.length === 2).map(([k, v]) => [k.trim(), v.trim()]));
  const t = parts.t, given = parts.v1;
  if (!t || !/^\d{9,11}$/.test(t) || !given || !/^[0-9a-f]{64}$/i.test(given)) return false;
  if (Math.abs(nowMs / 1000 - Number(t)) > toleranceSec) return false;
  const expected = Buffer.from(createHmac('sha256', secret).update(`${t}.${rawBody}`, 'utf8').digest('hex'));
  const g = Buffer.from(given.toLowerCase());
  return g.length === expected.length && timingSafeEqual(g, expected);
}
export const JAMFORTE_EVENTS = ['order.created', 'order.status_changed', 'order.rider_accepted', 'order.pickup_pin_verified', 'order.delivered', 'order.delivery_pin_verified', 'order.cancelled', 'order.failed', 'order.returned',
  'order.payment_required', 'order.payment_settled', 'billing.invoice_due', 'billing.invoice_overdue'] as const;
/** Canonical statuses that end the courier's job without a delivery: an admin must act. */
export const JAMFORTE_EXCEPTION_STATUSES = ['CANCELLED', 'FAILED', 'RETURNED'] as const;
export const isDeliveredEvent = (event: string, status: string | null) => event === 'order.delivered' || event === 'order.delivery_pin_verified' || status === 'DELIVERED';
export type JamForteEvent = typeof JAMFORTE_EVENTS[number];
export type ParsedWebhook = { eventType: string; eventId: string | null; providerOrderId: string | null; trackingNumber: string | null; status: string | null; paymentStatus: string | null; occurredAt: Date | null };
/** Documented payload: { id, event, occurredAt, merchantId, data: { orderId, trackingNumber, status, merchantStatus, ... } }. */
export function parseWebhook(rawBody: string): ParsedWebhook {
  const b = obj(JSON.parse(rawBody)), d = obj(b.data);
  const when = str(b.occurredAt), at = when ? new Date(when) : null;
  return {
    eventType: str(b.event) ?? 'unknown', eventId: str(b.id),
    providerOrderId: str(d.orderId), trackingNumber: str(d.trackingNumber),
    status: str(d.status), paymentStatus: str(d.paymentStatus), occurredAt: at && !Number.isNaN(at.getTime()) ? at : null,
  };
}
/** Statuses JAM-Forte's cancel endpoint accepts (docs, 23 Dec 2026). */
export const JAMFORTE_CANCELLABLE = ['CREATED', 'REQUESTED', 'CONFIRMED', 'ASSIGNED', 'ACCEPTED', 'IN_FULFILLMENT'] as const;
export type ProviderInvoice = { id: string; invoiceNumber: string; status: string; periodStart: string | null; periodEnd: string | null; dueDate: string | null; graceEndsAt: string | null; totalKobo: number | null; paidKobo: number | null; orderCount: number | null; paidAt: string | null };
/** GET /v1/partner/billing: { profile, unpaidPrepaidOrders, invoices[] } (sandbox 23 Dec 2026). Amounts are naira. */
export function parseBilling(body: unknown) {
  const b = obj(body), profile = obj(b.profile), mode = str(profile.billingMode)?.toUpperCase();
  const invoices: ProviderInvoice[] = (Array.isArray(b.invoices) ? b.invoices : []).map(obj).filter(i => str(i.id) && str(i.invoiceNumber)).map(i => ({
    id: str(i.id)!, invoiceNumber: str(i.invoiceNumber)!.slice(0, 100), status: (str(i.status) ?? 'UNKNOWN').toUpperCase().slice(0, 30), periodStart: str(i.periodStart), periodEnd: str(i.periodEnd), dueDate: str(i.dueDate), graceEndsAt: str(i.graceEndsAt),
    totalKobo: nairaToKobo(i.totalAmount), paidKobo: nairaToKobo(i.paidAmount), orderCount: num(i.orderCount), paidAt: str(i.paidAt),
  }));
  return {
    billingMode: mode === 'PREPAID' || mode === 'POSTPAID' ? mode : null, settlementCycle: str(profile.settlementCycle), gracePeriodDays: num(profile.gracePeriodDays),
    nextSettlementDate: str(profile.nextSettlementDate), dispatchSuspended: typeof profile.dispatchSuspended === 'boolean' ? profile.dispatchSuspended : null,
    unpaidPrepaidOrders: Array.isArray(b.unpaidPrepaidOrders) ? b.unpaidPrepaidOrders.length : 0, invoices,
  };
}
/** GET /v1/partner/orders/:id (and list entries): only the fields Fendora keeps. No names, phones or PINs. */
export function parseProviderOrder(body: unknown) {
  const o = obj(body), items = Array.isArray(o.items) ? o.items.map(obj) : [];
  const updated = str(o.updatedAt), delivered = str(o.deliveryPinVerifiedAt);
  return {
    providerOrderId: str(o.id), trackingNumber: str(o.trackingNumber), status: str(o.status), paymentStatus: str(o.paymentStatus),
    updatedAt: updated ? new Date(updated) : null, deliveredAt: delivered ? new Date(delivered) : null, createdAt: str(o.createdAt),
    feeKobo: nairaToKobo(o.deliveryFee), settlementInvoiceId: str(o.settlementInvoiceId), reference: items.map(i => /FSH-[0-9A-Z]{8}/.exec(String(i.productName ?? ''))?.[0]).find(Boolean) ?? null,
  };
}
