// Plain words for a courier's own status. Shown beside Fendora's shipment state, never instead of it:
// only Fendora's checks complete a delivery.
const CUSTOMER: Record<string, string> = {
  INITIATED: 'Looking for a rider', AVAILABLE_FOR_PICKUP: 'Looking for a rider', ASSIGNED: 'A rider is on the way to collect the parcel', ACCEPTED: 'A rider is on the way to collect the parcel',
  IN_TRANSIT: 'The rider has the parcel', DELIVERED: 'The courier says it is delivered. Fendora is confirming.', CANCELLED: 'Fendora is arranging another rider',
};
const VENDOR: Record<string, string> = { ...CUSTOMER, INITIATED: 'Looking for a rider. Keep the parcel ready.', AVAILABLE_FOR_PICKUP: 'Looking for a rider. Keep the parcel ready.', ASSIGNED: 'A rider is coming to collect. Check the ID and reference first.', ACCEPTED: 'A rider is coming to collect. Check the ID and reference first.', CANCELLED: 'The rider was cancelled. Do not hand over the parcel; Fendora is arranging another.' };
/** Null for statuses without agreed wording (JAM-Forte's stay admin-only). */
export const courierStatusText = (status: string | null | undefined, audience: 'customer' | 'vendor') => (audience === 'vendor' ? VENDOR : CUSTOMER)[status ?? ''] ?? null;
