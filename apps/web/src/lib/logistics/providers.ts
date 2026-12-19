// Provider adapters. Only manual booking exists today: an administrator books by
// phone/WhatsApp and records the provider's reference. An API adapter for a
// provider that publishes one implements the same interface.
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
 * own documentation are true; everything else is handled by Fendora's manual workflow
 * (evidence uploads, delivery code, admin custody moves). GoCaby and GIG have no API documents yet.
 */
export type ProviderCapabilities = {
  apiQuote: boolean; apiBooking: boolean; signedWebhooks: boolean; liveTracking: 'none' | 'socketio';
  bookingLookup: boolean; cancellation: boolean; idempotencyKeys: boolean; deliveryPhotos: boolean; recipientSignature: boolean;
  billing: 'none' | 'prepaid_or_postpaid'; documentation: string | null;
};
const NONE: ProviderCapabilities = { apiQuote: false, apiBooking: false, signedWebhooks: false, liveTracking: 'none', bookingLookup: false, cancellation: false, idempotencyKeys: false, deliveryPhotos: false, recipientSignature: false, billing: 'none', documentation: null };
export const PROVIDER_ADAPTERS = {
  jamforte: { ...NONE, apiQuote: true, apiBooking: true, signedWebhooks: true, liveTracking: 'socketio', billing: 'prepaid_or_postpaid', documentation: 'https://dev.jamfortelogistics.com/partner-docs/' },
  gocaby: NONE, // agreement pending; no API documentation received
  gig: NONE,    // onboarding documents under review; no API documentation received
} as const satisfies Record<string, ProviderCapabilities>;
export type ApiAdapter = keyof typeof PROVIDER_ADAPTERS;
export const isApiAdapter = (v: unknown): v is ApiAdapter => typeof v === 'string' && v in PROVIDER_ADAPTERS;
