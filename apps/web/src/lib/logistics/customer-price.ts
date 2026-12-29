// What a customer pays when the courier gives a live price: the courier's price plus the founder's
// margin (10%, chosen 29 Dec 2026), rounded up to the next ₦100. The margin covers the difference
// between the area-to-area price shown at checkout and the exact trip booked later.
export const CUSTOMER_MARKUP_PERCENT = 10;
const ROUND_TO_KOBO = 100_00;
export function customerDeliveryKobo(courierKobo: number): number {
  if (!Number.isSafeInteger(courierKobo) || courierKobo <= 0) throw new RangeError('A courier price must be a positive whole number of kobo.');
  return Math.ceil((courierKobo * (100 + CUSTOMER_MARKUP_PERCENT)) / (100 * ROUND_TO_KOBO)) * ROUND_TO_KOBO;
}
