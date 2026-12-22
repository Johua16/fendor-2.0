// Courier comparison. Pure: the service gathers the offers, this ranks them and explains why.
export type Offer = {
  providerId: string; name: string;
  costKobo: number | null; costSource: 'live_estimate' | 'rate_card' | 'none';
  /** True when the price came from area centres instead of checked coordinates: indicative only. */
  approximate: boolean;
  /** The exact route the price is for; a quote is refused if it has changed. */
  routeKey: string | null;
  durationMinutes: number | null; distanceKm: number | null;
  /** Reasons this courier cannot take the parcel. Any entry makes it ineligible. */
  blockers: string[];
  /** Things the admin should know; they do not exclude the courier. */
  warnings: string[];
  record: { verified: number; failed: number; incidents: number };
  billingReady: boolean;
  /** How a booking would be made right now. */
  booking: 'api' | 'manual';
};
export type RankedOffer = Offer & { eligible: boolean; score: number | null; reliability: number };
export type Comparison = { offers: RankedOffer[]; recommendedProviderId: string | null; reasons: string[] };

export const WEIGHTS = { cost: 0.5, duration: 0.2, reliability: 0.2, billing: 0.1 } as const;
/** Share of finished deliveries without trouble, starting from 80% so a new courier is neither praised nor punished. */
export function reliability(r: Offer['record']) { return (r.verified + 4) / (r.verified + r.failed + r.incidents + 5); }
const naira = (k: number) => `₦${(k / 100).toLocaleString('en-NG')}`;

export function compareOffers(offers: Offer[]): Comparison {
  const eligible = (o: Offer) => o.blockers.length === 0 && o.costKobo !== null;
  const pool = offers.filter(eligible);
  const minCost = Math.min(...pool.map(o => o.costKobo!)), times = pool.flatMap(o => o.durationMinutes ? [o.durationMinutes] : []), minTime = Math.min(...times);
  const ranked: RankedOffer[] = offers.map(o => {
    const rel = reliability(o.record);
    if (!eligible(o)) return { ...o, blockers: o.blockers.length ? o.blockers : ['No price available'], eligible: false, score: null, reliability: rel };
    const cost = o.costKobo === 0 ? 1 : minCost / o.costKobo!;
    // An unknown duration scores half, so it never beats a known quick courier on time.
    const duration = o.durationMinutes ? minTime / o.durationMinutes : 0.5;
    const score = WEIGHTS.cost * cost + WEIGHTS.duration * duration + WEIGHTS.reliability * rel + WEIGHTS.billing * (o.billingReady ? 1 : 0);
    return { ...o, eligible: true, score: Math.round(score * 1000) / 10, reliability: rel };
  }).sort((a, b) => Number(b.eligible) - Number(a.eligible) || (b.score ?? 0) - (a.score ?? 0) || (a.costKobo ?? Infinity) - (b.costKobo ?? Infinity) || a.providerId.localeCompare(b.providerId));
  const best = ranked[0]?.eligible ? ranked[0] : null;
  if (!best) return { offers: ranked, recommendedProviderId: null, reasons: ['No courier can take this parcel as it stands. See what is blocking each one.'] };
  const others = ranked.filter(o => o.eligible && o !== best), reasons: string[] = [];
  if (!others.length) reasons.push(ranked.length > 1 ? 'The only courier that can take this parcel now.' : 'The only courier set up.');
  else {
    const cheapest = Math.min(...others.map(o => o.costKobo!));
    reasons.push(best.costKobo! < cheapest ? `Cheapest: ${naira(best.costKobo!)}, ${naira(cheapest - best.costKobo!)} less than the next.` : best.costKobo! === cheapest ? `Same price as the next: ${naira(best.costKobo!)}.` : `Costs ${naira(best.costKobo! - cheapest)} more, but scores better overall.`);
    if (best.durationMinutes && others.every(o => !o.durationMinutes || o.durationMinutes > best.durationMinutes!)) reasons.push(`Expected in about ${best.durationMinutes} minutes${others.some(o => !o.durationMinutes) ? '; not every courier gives a time' : ', the quickest'}.`);
    if (others.every(o => best.reliability > o.reliability)) reasons.push('Best delivery record with Fendora so far.');
    if (best.billingReady && others.some(o => !o.billingReady)) reasons.push('Billing with them is already agreed.');
  }
  if (best.approximate) reasons.push('Price is indicative: record the exact pickup and delivery points for a firm one.');
  return { offers: ranked, recommendedProviderId: best.providerId, reasons };
}
