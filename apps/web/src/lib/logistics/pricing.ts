// Delivery pricing engine: integer kobo arithmetic only.
import { rule } from './errors.ts';
import type { ProviderTerms } from './terms.ts';

export type RateZone = { code: string; name: string; feeKobo: number; areas?: string[] };
export type QuoteBreakdown = {
  source: 'zone' | 'route_override';
  zoneCode: string | null;
  baseKobo: number;
  marginBps: number; marginBasis: ProviderTerms['marginBasis']['value']; giftValueKobo: number | null; marginKobo: number;
  adjustmentKobo: number; adjustmentReason: string | null;
  taxMode: ProviderTerms['taxMode']['value']; taxRateBps: number; taxKobo: number;
  providerCostKobo: number;
  totalKobo: number;
  unconfirmedTerms: string[];
};

const safe = (v: number) => Number.isSafeInteger(v);
export function parseZones(input: unknown): RateZone[] {
  rule(Array.isArray(input) && input.length > 0 && input.length <= 50, 'INVALID_RATE_CARD', 'A rate card needs 1–50 zones.');
  const seen = new Set<string>();
  return input.map(z => {
    const zone = z as Record<string, unknown>;
    rule(zone && typeof zone.code === 'string' && /^[A-Za-z0-9-]{1,12}$/.test(zone.code), 'INVALID_RATE_CARD', 'Each zone needs a short code, e.g. 1A.');
    rule(typeof zone.name === 'string' && zone.name.trim().length >= 1 && zone.name.length <= 100, 'INVALID_RATE_CARD', 'Each zone needs a name.');
    rule(typeof zone.feeKobo === 'number' && safe(zone.feeKobo) && zone.feeKobo >= 0 && zone.feeKobo <= 1e10, 'INVALID_RATE_CARD', 'Each zone needs a fee in kobo.');
    const areas = zone.areas === undefined ? undefined : zone.areas;
    rule(areas === undefined || (Array.isArray(areas) && areas.length <= 80 && areas.every(a => typeof a === 'string' && a.trim().length >= 2 && a.length <= 60)), 'INVALID_RATE_CARD', 'Zone areas must be a list of place names.');
    const code = zone.code.toUpperCase();
    rule(!seen.has(code), 'INVALID_RATE_CARD', `Zone ${code} appears twice.`); seen.add(code);
    return { code, name: zone.name.trim(), feeKobo: zone.feeKobo, ...(areas ? { areas: (areas as string[]).map(a => a.trim()) } : {}) };
  });
}

/** Suggests a zone from a delivery-area name; an administrator still verifies the route. */
export function zoneForArea(zones: RateZone[], areaName: string | null | undefined): string | null {
  const name = (areaName ?? '').trim().toLowerCase();
  if (!name) return null;
  const hit = zones.find(z => z.areas?.some(a => a.toLowerCase() === name));
  return hit ? hit.code : null;
}
export function marginTierFor(terms: ProviderTerms, giftValueKobo: number | null) {
  const tiers = terms.marginTiers.value;
  if (tiers.length === 1) return tiers[0];
  rule(giftValueKobo !== null && Number.isSafeInteger(giftValueKobo) && giftValueKobo >= 0, 'GIFT_VALUE_REQUIRED', 'The gift price is needed to pick the margin band.');
  return tiers.find(t => t.upToGiftKobo === null || giftValueKobo <= t.upToGiftKobo)!;
}

/** JAM-Forte base rates from the directive (proposed until confirmed). */
export const JAM_FORTE_PROPOSED_ZONES: RateZone[] = [
  { code: '1A', name: 'Zone 1A', feeKobo: 1_700_00, areas: ['Kubwa', 'Dutse', 'Gado Nasko', 'Byazhin', 'Arab Road'] },
  { code: '1B', name: 'Zone 1B', feeKobo: 3_000_00, areas: ['Ushafa', 'Bwari Main', 'Dawaki', 'Gwarinpa', 'Kagini'] },
  { code: '2', name: 'Zone 2', feeKobo: 4_000_00, areas: ['Wuse', 'Maitama', 'Jabi', 'Utako', 'Garki', 'Central Area', 'Life Camp', 'Katampe', 'Jahi', 'Wuse 2', 'Wuye'] },
  { code: '3', name: 'Zone 3', feeKobo: 6_000_00, areas: ['Lugbe', 'Apo', 'Gudu', 'Karu', 'Nyanya', 'Asokoro', 'Guzape', 'Dei-Dei'] },
  { code: '4', name: 'Zone 4', feeKobo: 7_000_00, areas: ['Kuje', 'Gwagwalada', 'Kurudu', 'Mararaba', 'Suleja', 'Airport Road'] },
];

export function computeQuote(input: {
  zones: RateZone[]; zoneCode: string | null; overrideFeeKobo?: number | null;
  terms: ProviderTerms; giftValueKobo?: number | null; adjustmentKobo?: number; adjustmentReason?: string | null;
  unconfirmedTerms?: string[];
}): QuoteBreakdown {
  const override = input.overrideFeeKobo ?? null;
  let base: number, zoneCode: string | null = null;
  if (override !== null) {
    rule(safe(override) && override >= 0, 'INVALID_AMOUNT', 'Route override must be a whole number of kobo.');
    base = override; zoneCode = input.zoneCode ? input.zoneCode.toUpperCase() : null;
  } else {
    rule(input.zoneCode, 'ZONE_REQUIRED', 'Choose the provider zone for this route.');
    const zone = input.zones.find(z => z.code === input.zoneCode!.toUpperCase());
    rule(zone, 'ZONE_UNKNOWN', `Zone ${input.zoneCode} is not on the active rate card.`);
    base = zone.feeKobo; zoneCode = zone.code;
  }
  const giftValueKobo = input.giftValueKobo ?? null, marginBasis = input.terms.marginBasis.value;
  const marginBps = marginTierFor(input.terms, giftValueKobo).bps, taxMode = input.terms.taxMode.value, taxRateBps = taxMode === 'exempt' ? 0 : input.terms.taxRateBps.value;
  if (marginBasis === 'gift_value' && marginBps > 0) rule(giftValueKobo !== null, 'GIFT_VALUE_REQUIRED', 'The gift price is needed for this margin.');
  const marginKobo = Math.round((marginBasis === 'gift_value' ? giftValueKobo ?? 0 : base) * marginBps / 10000);
  const adjustmentKobo = input.adjustmentKobo ?? 0;
  rule(safe(adjustmentKobo), 'INVALID_AMOUNT', 'Adjustment must be a whole number of kobo.');
  const adjustmentReason = adjustmentKobo !== 0 ? (input.adjustmentReason ?? '').trim() : null;
  rule(adjustmentKobo === 0 || (adjustmentReason && adjustmentReason.length >= 5), 'REASON_REQUIRED', 'Give a reason for the price adjustment.');
  const subtotal = base + marginKobo + adjustmentKobo;
  rule(subtotal >= 0, 'INVALID_AMOUNT', 'Adjustments cannot make the delivery price negative.');
  let taxKobo = 0, totalKobo = subtotal;
  if (taxMode === 'exclusive') { taxKobo = Math.round(subtotal * taxRateBps / 10000); totalKobo = subtotal + taxKobo; }
  else if (taxMode === 'inclusive') taxKobo = Math.round(subtotal * taxRateBps / (10000 + taxRateBps));
  rule(safe(totalKobo), 'INVALID_AMOUNT', 'Quote total is out of range.');
  return { source: override !== null ? 'route_override' : 'zone', zoneCode, baseKobo: base, marginBps, marginBasis, giftValueKobo, marginKobo, adjustmentKobo, adjustmentReason, taxMode, taxRateBps, taxKobo, providerCostKobo: base, totalKobo, unconfirmedTerms: input.unconfirmedTerms ?? [] };
}

/** Multi-vendor carts: one shipment (and quote) per vendor order; the customer pays the sum. */
export function splitShipmentTotal(quotes: { shipmentId: string; totalKobo: number }[]) {
  const ids = new Set(quotes.map(q => q.shipmentId));
  rule(ids.size === quotes.length, 'DUPLICATE_SHIPMENT', 'Each shipment can be priced once.');
  return quotes.reduce((sum, q) => sum + q.totalKobo, 0);
}
