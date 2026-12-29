// Browser client for the logistics APIs (feature-flagged; every call tolerates the feature being off).
type ErrorEnvelope = { error?: { code?: string; message?: string } };
export class LogisticsError extends Error { status: number; code: string; constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; } }
async function request<T>(path: string, body?: Record<string, unknown>): Promise<T> {
  const response = await fetch(path, { method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const value = await response.json().catch(() => ({})) as T & ErrorEnvelope;
  if (!response.ok) throw new LogisticsError(response.status, value.error?.code ?? 'REQUEST_FAILED', value.error?.message ?? 'Fendora could not complete this request.');
  return value;
}
let statusPromise: Promise<{ enabled: boolean; nearbyVendors: boolean }> | null = null;
/** One cheap request per page load; no database access on the server. */
export function logisticsEnabled(): Promise<boolean> { return logisticsStatus().then(s => s.enabled); }
function logisticsStatus() {
  statusPromise ??= request<{ enabled: boolean; nearbyVendors?: boolean }>('/api/logistics/status').then(r => ({ enabled: r.enabled === true, nearbyVendors: r.nearbyVendors === true })).catch(() => ({ enabled: false, nearbyVendors: false }));
  return statusPromise;
}
export const nearbyVendorsEnabled = () => logisticsStatus().then(s => s.nearbyVendors);
export type NearbyVendors = { distanceKm: number | null; closer: { id: string; title: string; priceKobo: number; vendor: { name: string }; distanceKm: number }[] };
export const nearbyVendors = (productId: string, zoneId: string) => request<NearbyVendors>(`/api/logistics/nearby?productId=${encodeURIComponent(productId)}&zoneId=${encodeURIComponent(zoneId)}`);
export type PreparationTaskView = { code: string; label: string; help: string; done: boolean; entry: { data: Record<string, unknown>; uploadIds: string[]; createdAt: string } | null };
export type VendorShipment = {
  id: string; reference: string; state: string; version: number; windowStart: string | null; windowEnd: string | null;
  weightGrams: number | null; dimensionsMm: [number, number, number] | null; bookingReference: string | null;
  rider: { name: string; idReference: string } | null; preparation: PreparationTaskView[]; preparationComplete: boolean;
  deliveryMode?: string; discreet?: boolean; courier?: { name: string; status: string | null } | null;
};
export const vendorShipment = (orderId: string) => request<VendorShipment>(`/api/vendor/logistics/orders/${orderId}`);
export const vendorShipmentTransition = (id: string, version: number, to: 'preparing_parcel' | 'ready_for_pickup') => request<{ version: number; state: string }>(`/api/vendor/logistics/shipments/${id}/transition`, { version, to });
export const recordPreparation = (id: string, version: number, task: string, fields: Record<string, unknown>) => request<{ version: number; complete: boolean }>(`/api/vendor/logistics/shipments/${id}/preparation`, { version, task, ...fields });
export const pickupArea = () => request<{ area: string | null; version: number | null; hasPoint?: boolean }>('/api/vendor/logistics/pickup-area');
export const savePickupArea = (area: string, version: number | null, mapLocation = '') => request<{ area: string; version: number; hasPoint: boolean }>('/api/vendor/logistics/pickup-area', { area, ...(version === null ? {} : { version }), ...(mapLocation.trim() ? { mapLocation: mapLocation.trim() } : {}) });
export async function uploadParcelPhoto(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Choose a JPEG, PNG or WebP photo.');
  if (file.size === 0 || file.size > 5 * 1024 * 1024) throw new Error('Choose a photo smaller than 5 MB.');
  const response = await fetch('/api/uploads?purpose=parcel', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': file.type }, body: file });
  const value = await response.json().catch(() => ({})) as { id?: string } & ErrorEnvelope;
  if (!response.ok || !value.id) throw new LogisticsError(response.status, value.error?.code ?? 'UPLOAD_FAILED', value.error?.message ?? 'The photo could not be uploaded.');
  return value.id;
}
export const SHIPMENT_STATE_TEXT: Record<string, string> = {
  paid: 'Paid: start preparing the parcel', preparing_parcel: 'Preparing parcel', ready_for_pickup: 'Ready for pickup',
  rider_assigned: 'Rider assigned', collected: 'Collected by rider', in_transit: 'In transit',
  delivered_pending_verification: 'Delivered, pending verification', delivery_verified: 'Delivery verified',
  delivery_failed: 'Delivery attempt failed', return_requested: 'Return requested', returned: 'Returned to you',
  incident_under_investigation: 'Under investigation', cancelled: 'Cancelled',
};

// ---------- admin ----------
export const adminLogistics = <T,>(path: string, body?: Record<string, unknown>) => request<T>(`/api/admin/logistics/${path}`, body);
export type Term = { value: unknown; status: 'proposed' | 'confirmed' | 'fendora_policy'; note?: string };
export type RateZone = { code: string; name: string; feeKobo: number; areas?: string[] };
export type ProviderView = { id: string; name: string; kind: string; bookingMode: string; active: boolean; version: number; termsVersion: number | null; terms: Record<string, Term> | null; unconfirmedTerms: string[]; activeRateCard: { id: string; version: number; zones: RateZone[]; contractStatus: string } | null };
export type RateCardView = { id: string; version: number; status: 'draft' | 'active' | 'retired'; contractStatus: string; zones: RateZone[]; note: string; createdAt: string; activatedAt: string | null; overrides: { id: string; originArea: string; destinationZoneId: string; destinationName: string; feeKobo: number; reason: string }[] };
export type AdminShipment = {
  id: string; orderId: string; providerId: string; reference: string; state: string; version: number; deliveryMode: string; windowStart: string | null; windowEnd: string | null;
  originArea: string | null; originVerified: boolean; destinationZoneId: string | null; destinationVerified: boolean;
  declaredValueKobo: number | null; declaredValueConfirmed: boolean; weightGrams: number | null; dimensionsMm: number[] | null; categories: string[];
  riskClass: 'standard' | 'review' | 'blocked'; riskReasons: string[]; highValue: boolean; riskApproved: boolean; riskNote: string | null; providerApprovalReference: string | null; insuranceNote: string | null;
  acceptedQuoteId: string | null; providerAcceptedAt: string | null; providerAcceptanceReference: string | null; bookingReference: string | null;
  rider: { name: string; phone: string; idReference: string } | null; collectedAt: string | null; deliveredAt: string | null; verifiedAt: string | null; updatedAt: string;
};
export type ShipmentQuote = { id: string; providerId: string; zoneCode: string | null; totalKobo: number; providerCostKobo: number; expiresAt: string; amendsQuoteId: string | null; amendmentReason: string | null; createdAt: string; breakdown: Record<string, unknown> };
export type ShipmentEvent = { id: string; version: number; actorRole: string; type: string; from: string; to: string; custodian: string | null; note: string; evidenceUploadIds: string[]; occurredAt: string };
export type ShipmentRecipient = { name: string | null; phone: string | null; address: string | null; landmark: string | null; mapLocation?: string | null; mapFromRecipient?: boolean; instructions: string | null; area: string | null; deliveryMode: string; preferredTime: string | null; contactBeforeArrival: 'recipient' | 'sender'; senderPhone: string | null; photoConsent: boolean };
export type ShipmentDetail = { shipment: AdminShipment; quotes: ShipmentQuote[]; events: ShipmentEvent[]; preparation: PreparationTaskView[]; preparationComplete: boolean; riskCleared: boolean; recipient: ShipmentRecipient; deliveryCode: { issued: boolean; verified: boolean; attemptsLeft: number } };
export type CustomerShipment = { courier?: { name: string; status: string | null } | null; courierPin?: string | null; reference: string; state: string; deliveryMode: string; windowStart: string | null; windowEnd: string | null; deliveryCode: string | null; codeConfirmed: boolean; collectedAt: string | null; deliveredAt: string | null; verifiedAt: string | null };
export const customerShipment = (orderId: string) => request<{ shipment: CustomerShipment | null }>(`/api/logistics/orders/${encodeURIComponent(orderId)}`);
export type CourierOffer = { providerId: string; name: string; costKobo: number | null; costSource: 'live_estimate' | 'rate_card' | 'none'; approximate: boolean; durationMinutes: number | null; distanceKm: number | null; blockers: string[]; warnings: string[]; record: { verified: number; failed: number; incidents: number }; billingReady: boolean; booking: 'api' | 'manual'; eligible: boolean; score: number | null };
export type CourierComparison = { id: string; offers: CourierOffer[]; recommendedProviderId: string | null; reasons: string[]; createdAt: string; expired: boolean; selectedProviderId: string | null; selectedAt: string | null; selectionReason: string | null };
export type CombinableShipment = { id: string; reference: string; vendor: string | null; originArea: string | null; hasPoints: boolean };
export type RouteComparison = { provider: string; environment: string; approximate: boolean; separate: { totalKobo: number; longestMinutes: number | null; legs: { reference: string; from: string; feeKobo: number | null; durationMinutes: number | null }[] }; combined: { totalKobo: number; durationMinutes: number | null; pickupOrder: { reference: string; from: string }[] }; savingKobo: number; cheaper: 'combined' | 'separate' | 'same'; bookable: false; note: string };
export type ProviderSummary = { providerId: string; total: number; verified: number; failed: number; incidents: number; active: number; averageTransitMinutes: number | null; deliveryRevenueKobo: number; providerCostKobo: number; deliveryMarginKobo: number };
export type ShipmentCharge = { id: string; kind: string; amountKobo: number; basis: Record<string, unknown>; providerReference: string | null; reason: string; evidenceUploadIds: string[]; status: 'proposed' | 'approved' | 'rejected'; payer: string | null; decisionNote: string | null; createdAt: string };
export type IncidentEntry = { id: string; ledger: 'customer_refund' | 'provider_claim' | 'vendor_recovery'; entry: string; amountKobo: number; reference: string | null; note: string; createdAt: string };
export type Incident = { id: string; kind: string; status: 'open' | 'resolved' | 'closed'; description: string; evidenceUploadIds: string[]; claimCeilingKobo: number | null; resolution: string | null; version: number; createdAt: string; entries: IncidentEntry[];
  totals: { refundExpectedKobo: number; refundPaidKobo: number; claimExpectedKobo: number; claimReceivedKobo: number; recoveryExpectedKobo: number; recoveryReceivedKobo: number } };
export type ShipmentFinance = { charges: ShipmentCharge[]; incidents: Incident[] };
export type ReconcileIssue = { code: string; message: string; shipmentId?: string; lineId?: string; differenceKobo?: number };
export type InvoiceView = { invoice: { id: string; providerId: string; invoiceNumber: string; periodStart: string; periodEnd: string; totalKobo: number; receivedOn: string; dueOn: string; overdue: boolean; status: string; statusNote: string | null; paymentReference: string | null; paidOn: string | null; version: number };
  lines: { id: string; bookingReference: string | null; shipmentId: string | null; chargeId: string | null; amountKobo: number; description: string }[]; reconciliation: { linesTotalKobo: number; expectedKobo: number; issues: ReconcileIssue[]; clean: boolean } };
export type InvoiceSummary = { id: string; providerId: string; invoiceNumber: string; totalKobo: number; receivedOn: string; dueOn: string; status: string; lines: number; overdue: boolean };
export type MarginReport = { from: string; to: string; providers: { providerId: string; deliveries: number; deliveryRevenueKobo: number; providerCostKobo: number; chargesBilledKobo: number; chargesRecoveredKobo: number; marginKobo: number; marginBps: number | null }[];
  incidents: { refundsPaidKobo: number; claimsReceivedKobo: number; recoveriesReceivedKobo: number; refundsExpectedKobo: number; claimsExpectedKobo: number; netKobo: number } };
export type RetentionPreview = { purgeEnabled: boolean; retentionTerms: { providerId: string; months: number; status: string }[];
  eligible: { shipmentId: string; reference: string; providerId: string; closedAt: string; dueAt: string }[]; notDue: number;
  blocked: { shipmentId: string; reference: string; blockers: string[]; dueAt: string | null }[];
  holds: { id: string; shipmentId: string; reference: string; reason: string; placedAt: string }[] };
