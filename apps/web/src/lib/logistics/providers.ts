// Provider adapters. Every provider can be booked by hand (an administrator books by phone/WhatsApp and
// records the provider's reference); JAM-Forte and GoCaby also have API adapters (logistics-api.ts).
// GIG Logistics stays manual-only until it sends API documentation.
import { rule } from './errors.ts';

export type BookingMode = 'manual' | 'api';
export type BookingRequest = { shipmentReference: string; bookingReference?: string; riderName?: string; riderPhone?: string; riderIdReference?: string };
export type BookingResult = { bookingReference: string; rider: { name: string; phone: string; idReference: string } | null };
export interface LogisticsProviderAdapter {
  mode: BookingMode;
  /** Returns a provider quote, or null when quotes come from the rate card and manual confirmation. */
  quote(): Promise<{ totalKobo: number; reference: string } | null>;
  book(request: BookingRequest): Promise<BookingResult>;
}

const ref = (v: unknown, name: string, min = 3, max = 80) => {
  rule(typeof v === 'string' && v.trim().length >= min && v.length <= max, 'INVALID_INPUT', `Check ${name}.`);
  return v.trim();
};
export const manualAdapter: LogisticsProviderAdapter = {
  mode: 'manual',
  async quote() { return null; },
  async book(request) {
    const bookingReference = ref(request.bookingReference, 'the provider booking reference');
    const rider = request.riderName || request.riderPhone || request.riderIdReference
      ? { name: ref(request.riderName, 'rider name', 2, 100), phone: ref(request.riderPhone, 'rider phone', 7, 25), idReference: ref(request.riderIdReference, 'rider ID reference', 2, 80) }
      : null;
    if (rider) rule(/^\+?[0-9 ()-]+$/.test(rider.phone), 'INVALID_INPUT', 'Check rider phone.');
    return { bookingReference, rider };
  },
};
export function adapterFor(mode: BookingMode): LogisticsProviderAdapter {
  rule(mode === 'manual', 'PROVIDER_API_UNAVAILABLE', 'API booking is not implemented for this provider yet; use manual booking.');
  return manualAdapter;
}

/**
 * What each provider's API is known to support. Only capabilities established by the provider's
 * own documentation (or its sandbox) are true; everything else is handled by Fendora's manual workflow
 * (evidence uploads, delivery code, admin custody moves). GIG has no API documents yet.
 */
export type ProviderCapabilities = {
  apiQuote: boolean; apiBooking: boolean; signedWebhooks: boolean; liveTracking: 'none' | 'socketio';
  bookingLookup: boolean; cancellation: boolean; idempotencyKeys: boolean; deliveryPhotos: boolean; recipientSignature: boolean;
  billing: 'none' | 'prepaid_or_postpaid'; documentation: string | null;
  /** rate_card: quotes come from Fendora's rate card. live: from the provider's own estimate. */
  pricing: 'rate_card' | 'live';
  /** none: webhooks prove nothing, so the status is always read back from the provider. */
  webhookTrust: 'signed' | 'none';
  multiStopEstimate: boolean; multiStopBooking: boolean; scheduledBooking: boolean;
};
const NONE: ProviderCapabilities = { apiQuote: false, apiBooking: false, signedWebhooks: false, liveTracking: 'none', bookingLookup: false, cancellation: false, idempotencyKeys: false, deliveryPhotos: false, recipientSignature: false, billing: 'none', documentation: null, pricing: 'rate_card', webhookTrust: 'none', multiStopEstimate: false, multiStopBooking: false, scheduledBooking: false };
export const PROVIDER_ADAPTERS = {
  jamforte: { ...NONE, apiQuote: true, apiBooking: true, bookingLookup: true, cancellation: true, signedWebhooks: true, webhookTrust: 'signed', liveTracking: 'socketio', billing: 'prepaid_or_postpaid', documentation: 'https://dev.jamfortelogistics.com/partner-docs/' },
  // GoApp's engineers confirmed (23 Dec 2026) multi-stop booking with the same stops array as the
  // estimate, priced the same way, and signed webhooks. Scheduled booking, billing, coverage and
  // liability are still not documented. Webhooks are signed but their status is still read back.
  gocaby: { ...NONE, apiQuote: true, apiBooking: true, bookingLookup: true, cancellation: true, signedWebhooks: true, pricing: 'live', multiStopEstimate: true, multiStopBooking: true, documentation: 'https://claude.ai/artifact/JjUtyU2NMLeBYpWUcxfevf' },
  gig: NONE, // onboarding documents under review; no API documentation received
} as const satisfies Record<string, ProviderCapabilities>;
export type ApiAdapter = keyof typeof PROVIDER_ADAPTERS;
export const isApiAdapter = (v: unknown): v is ApiAdapter => typeof v === 'string' && v in PROVIDER_ADAPTERS;

/** What an admin must record before live bookings with a provider whose API cannot show it. */
export const READINESS_ITEMS = {
  billing: 'Billing agreed in writing: how GoCaby charges Fendora, and that riders never collect cash from the recipient',
  coverage: 'GoCaby confirmed it covers Abuja pickups and deliveries',
  liability: 'Weight limit, declared-value limit and loss or damage compensation agreed',
  recipient_messages: 'GoCaby confirmed what it sends to the receiver number (needed before any surprise gift)',
  controlled_test: 'A controlled live test was completed with founder approval',
} as const;
export type ReadinessItem = keyof typeof READINESS_ITEMS;
/** `riskAccepted` means the founder chose to go live without this answer. It is never shown as confirmed. */
export type Readiness = Partial<Record<ReadinessItem, { at: string; by: string; note: string; riskAccepted?: true }>>;
export const isReadinessItem = (v: unknown): v is ReadinessItem => typeof v === 'string' && Object.hasOwn(READINESS_ITEMS, v);
/** Items neither confirmed nor accepted as a risk. Any of these blocks live bookings. */
export const readinessMissing = (r: Readiness) => (Object.keys(READINESS_ITEMS) as ReadinessItem[]).filter(k => !r[k]);
/** Items without a real confirmation, accepted risks included. Surprise gifts and warnings go by this. */
export const readinessUnconfirmed = (r: Readiness) => (Object.keys(READINESS_ITEMS) as ReadinessItem[]).filter(k => !r[k] || r[k]?.riskAccepted);
