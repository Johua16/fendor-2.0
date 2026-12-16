// Fendora vendor commission engine (pure, no database). Founder directive 14 Dec 2026:
//   ₦1,000 – ₦100,000 per product (inclusive): 10% Fendora commission
//   above ₦100,000 per product:                3% Fendora commission
//   below ₦1,000: no rate yet. The founder must decide; the sale is held, never guessed.
// Everything is integer kobo. Rates are basis points. Rounding is half-up to the kobo, per unit.
// The structure is deliberately NOT progressive: a ₦100,000 product costs the vendor ₦10,000,
// a ₦100,000.01 product costs ₦3,000. See docs/payouts/commission-and-accounting.md.

export type CommissionTier = { minUnitKobo: number; maxUnitKobo: number | null; rateBps: number };
export type CommissionSchedule = { id: string; version: number; tiers: CommissionTier[] };

/** Version 1, exactly as the founder set it. Seeded by migration 027; kept here for tests and display. */
export const FOUNDER_SCHEDULE_V1_TIERS: CommissionTier[] = [
  { minUnitKobo: 100_000, maxUnitKobo: 10_000_000, rateBps: 1000 },
  { minUnitKobo: 10_000_001, maxUnitKobo: null, rateBps: 300 },
];

/** Founder decision 16 Dec 2026 (migration 030): 10% also applies below ₦1,000. */
export const FOUNDER_SCHEDULE_V2_TIERS: CommissionTier[] = [
  { minUnitKobo: 1, maxUnitKobo: 10_000_000, rateBps: 1000 },
  { minUnitKobo: 10_000_001, maxUnitKobo: null, rateBps: 300 },
];

export type QuoteFacts = {
  quantity: number;
  /** What the customer was charged for the products, after any flash sale but before a promo code. */
  customerSubtotalKobo: number;
  /** Original list price per unit, if a flash sale applied. */
  listUnitPriceKobo?: number | null;
  flashSaleFundedBy?: 'vendor' | 'fendora' | null;
  promoDiscountKobo?: number;
  promoFundedBy?: 'vendor' | 'fendora' | null;
  packagingKobo?: number;
  deliveryKobo?: number;
};

export type UnitLine = { units: number; unitKobo: number; rateBps: number | null; commissionPerUnitKobo: number };
export type CommissionResult = {
  status: 'ok' | 'rate_undecided';
  quantity: number;
  /** The final agreed product selling price for all units: the vendor's price after vendor-funded discounts. */
  commissionBaseKobo: number;
  commissionKobo: number;
  vendorEarningsKobo: number;
  /** What the customer actually paid for the products (base minus Fendora-funded subsidies). */
  customerProductPaidKobo: number;
  vendorFundedDiscountKobo: number;
  fendoraFundedDiscountKobo: number;
  /** Packaging and delivery: separately itemised, never commissioned, never part of vendor earnings. */
  packagingKobo: number;
  deliveryKobo: number;
  lines: UnitLine[];
  undecidedReason?: string;
};

export class CommissionError extends Error {}

function int(value: unknown, field: string, min = 0): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min) throw new CommissionError(`${field} must be a whole number of kobo ≥ ${min}.`);
  return value;
}

export function validateTiers(tiers: CommissionTier[]) {
  if (!Array.isArray(tiers) || !tiers.length) throw new CommissionError('A commission schedule needs at least one tier.');
  const sorted = [...tiers].sort((a, b) => a.minUnitKobo - b.minUnitKobo);
  sorted.forEach((t, i) => {
    int(t.minUnitKobo, 'minUnitKobo', 1);
    if (t.maxUnitKobo !== null) int(t.maxUnitKobo, 'maxUnitKobo', t.minUnitKobo);
    int(t.rateBps, 'rateBps', 0);
    if (t.rateBps > 10_000) throw new CommissionError('A commission rate cannot exceed 100%.');
    const next = sorted[i + 1];
    if (next && (t.maxUnitKobo === null || next.minUnitKobo !== t.maxUnitKobo + 1)) throw new CommissionError('Commission tiers must not overlap or leave gaps.');
    if (!next && t.maxUnitKobo !== null) throw new CommissionError('The top commission tier must have no upper limit.');
  });
  return sorted;
}

/** Half-up rounding of unitKobo × rateBps / 10,000, in integers only. */
export function roundedCommission(unitKobo: number, rateBps: number) {
  const exact = BigInt(unitKobo) * BigInt(rateBps);
  return Number((exact + 5_000n) / 10_000n);
}

export function rateFor(unitKobo: number, tiers: CommissionTier[]): number | null {
  const tier = tiers.find(t => unitKobo >= t.minUnitKobo && (t.maxUnitKobo === null || unitKobo <= t.maxUnitKobo));
  return tier ? tier.rateBps : null;
}

/**
 * Commission for one paid order line. The tier is chosen by the price of each product unit (a
 * "product sale"), not by the order total, so 2 × ₦60,000 is two 10% sales. Vendor-funded discounts
 * lower the agreed price (and can move a unit into another tier); Fendora-funded discounts do not
 * touch the vendor: Fendora pays the subsidy and charges commission on the vendor's agreed price.
 */
export function calculateCommission(schedule: Pick<CommissionSchedule, 'tiers'>, facts: QuoteFacts): CommissionResult {
  const tiers = validateTiers(schedule.tiers);
  const quantity = int(facts.quantity, 'quantity', 1);
  const customerSubtotal = int(facts.customerSubtotalKobo, 'customerSubtotalKobo', 1);
  const promo = int(facts.promoDiscountKobo ?? 0, 'promoDiscountKobo');
  if (promo >= customerSubtotal) throw new CommissionError('A discount cannot cover the whole product price.');
  if (promo > 0 && facts.promoFundedBy !== 'vendor' && facts.promoFundedBy !== 'fendora') throw new CommissionError('Every promo discount must say who funds it.');
  let agreedSubtotal = customerSubtotal, fendoraFunded = 0, vendorFunded = 0;
  if (facts.flashSaleFundedBy === 'fendora') {
    const list = int(facts.listUnitPriceKobo, 'listUnitPriceKobo', 1) * quantity;
    if (list < customerSubtotal) throw new CommissionError('A list price cannot be below the sale price.');
    fendoraFunded += list - customerSubtotal; agreedSubtotal = list;
  }
  if (promo && facts.promoFundedBy === 'vendor') vendorFunded += promo;
  if (promo && facts.promoFundedBy === 'fendora') fendoraFunded += promo;
  const base = agreedSubtotal - vendorFunded;
  const customerPaid = customerSubtotal - promo;
  if (customerPaid + fendoraFunded !== base) throw new CommissionError('Discount accounting does not balance.');
  // Spread the base over the units deterministically: the first (base mod qty) units carry one extra kobo.
  const floor = Math.floor(base / quantity), extra = base % quantity;
  const groups = [{ units: quantity - extra, unitKobo: floor }, { units: extra, unitKobo: floor + 1 }].filter(g => g.units > 0);
  let commission = 0, undecided = false;
  const lines: UnitLine[] = groups.map(g => {
    const rate = rateFor(g.unitKobo, tiers);
    if (rate === null) { undecided = true; return { ...g, rateBps: null, commissionPerUnitKobo: 0 }; }
    const per = roundedCommission(g.unitKobo, rate);
    commission += per * g.units;
    return { ...g, rateBps: rate, commissionPerUnitKobo: per };
  });
  return {
    status: undecided ? 'rate_undecided' : 'ok', quantity,
    commissionBaseKobo: base, commissionKobo: commission, vendorEarningsKobo: base - commission,
    customerProductPaidKobo: customerPaid, vendorFundedDiscountKobo: vendorFunded, fendoraFundedDiscountKobo: fendoraFunded,
    packagingKobo: int(facts.packagingKobo ?? 0, 'packagingKobo'), deliveryKobo: int(facts.deliveryKobo ?? 0, 'deliveryKobo'),
    lines,
    ...(undecided ? { undecidedReason: 'A product priced below ₦1,000 has no approved commission rate. The founder must decide before this sale can be paid out.' } : {}),
  };
}

/** Read the quote and order snapshot saved at checkout into commission facts. */
export function factsFromQuote(details: Record<string, unknown>, snapshot: Record<string, unknown>, quantity: number): QuoteFacts {
  const flash = snapshot.flashSale as { fundedBy?: string } | undefined;
  const num = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : undefined);
  return {
    quantity,
    customerSubtotalKobo: num(details.productSubtotalKobo) ?? (num(snapshot.unitPriceKobo) ?? 0) * quantity,
    listUnitPriceKobo: num(snapshot.listPriceKobo) ?? null,
    flashSaleFundedBy: flash?.fundedBy === 'fendora' ? 'fendora' : flash ? 'vendor' : null,
    promoDiscountKobo: num(details.discountKobo) ?? 0,
    promoFundedBy: details.promoFundedBy === 'fendora' ? 'fendora' : details.promoFundedBy === 'vendor' ? 'vendor' : null,
    packagingKobo: num(details.packagingKobo) ?? 0,
    deliveryKobo: num(details.deliveryKobo) ?? 0,
  };
}
