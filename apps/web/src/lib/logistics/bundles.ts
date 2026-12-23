// Multi-vendor gift bundles: pure rules (no database). See server/logistics-bundles.ts.

/** Off unless both switches are on. */
export const bundlesEnabled = () => process.env.LOGISTICS_ENABLED === 'true' && process.env.LOGISTICS_BUNDLES === 'true';
export const BUNDLE_MIN_ORDERS = 2, BUNDLE_MAX_ORDERS = 5;
export const BUNDLE_STATES = ['awaiting_quote', 'quoted', 'booked', 'split', 'cancelled'] as const;
export type BundleState = typeof BUNDLE_STATES[number];
export const LIVE_BUNDLE_STATES: readonly BundleState[] = ['awaiting_quote', 'quoted', 'booked'];

export const BUNDLE_STATE_TEXT: Record<BundleState, string> = {
  awaiting_quote: 'Fendora is asking the courier for one price to collect every gift',
  quoted: 'One delivery price is ready. Pay for each gift to confirm',
  booked: 'One courier trip is booked to collect every gift',
  split: 'Delivered separately',
  cancelled: 'Cancelled',
};

/**
 * Splits a combined amount across n orders in kobo: equal shares, the remainder on the first (lead) order.
 * The shares always add up to the total exactly.
 */
export function allocate(totalKobo: number, n: number): number[] {
  if (!Number.isSafeInteger(totalKobo) || totalKobo < 0 || !Number.isInteger(n) || n < 1) throw new Error('allocate: bad input');
  const base = Math.floor(totalKobo / n), rest = totalKobo - base * n;
  return Array.from({ length: n }, (_, i) => base + (i === 0 ? rest : 0));
}

type Plan = { recipientName?: string; phone?: string; address?: string; city?: string; deliveryMode?: string };
const norm = (v: string | undefined) => (v ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Two orders can travel together only to the same person at the same address and area, in the same way. */
export function recipientKey(zoneId: string, plan: Plan) {
  if (!plan.recipientName || !plan.address) return null;
  return [zoneId, norm(plan.recipientName), norm(plan.address), norm(plan.city ?? 'abuja'), (plan.phone ?? '').replace(/\D/g, '').slice(-10), plan.deliveryMode ?? 'standard'].join('|');
}

/** A combined price is worth offering only when it saves money, unless an admin says why. */
export function combinedWorthIt(combinedKobo: number, separateKobo: number | null) {
  return separateKobo === null || combinedKobo < separateKobo;
}
