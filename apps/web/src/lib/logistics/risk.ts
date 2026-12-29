// Parcel risk classification against provider limits.
import type { ProviderTerms } from './terms.ts';

/** Reasons that only mean the vendor has not measured the parcel yet (normal before payment). */
export const MEASUREMENT_PENDING_REASONS = ['Weight not recorded', 'Dimensions not recorded'];
export const HIGH_VALUE_REASON = 'Declared value above the provider’s standard limit';
export type RiskClass = 'standard' | 'review' | 'blocked';
export type Parcel = { declaredValueKobo: number | null; weightGrams?: number | null; dimensionsMm?: [number, number, number] | null; categories?: string[] };
export type RiskResult = { riskClass: RiskClass; reasons: string[]; highValue: boolean; providerApprovalRequired: boolean };

export function classifyParcel(parcel: Parcel, terms: ProviderTerms): RiskResult {
  const reasons: string[] = [];
  const categories = new Set(parcel.categories ?? []);
  const restricted = terms.restrictedCategories.value.filter(c => categories.has(c));
  if (restricted.length) return { riskClass: 'blocked', reasons: [`Restricted category: ${restricted.join(', ')}`], highValue: false, providerApprovalRequired: false };
  if ((parcel.declaredValueKobo ?? 0) > terms.highValueCeilingKobo.value) return { riskClass: 'blocked', reasons: ['Declared value above Fendora’s high-value ceiling for this provider'], highValue: true, providerApprovalRequired: true };
  if (parcel.declaredValueKobo === null || !Number.isSafeInteger(parcel.declaredValueKobo) || parcel.declaredValueKobo <= 0) reasons.push('Declared value missing');
  const highValue = (parcel.declaredValueKobo ?? 0) > terms.declaredValueLimitKobo.value;
  if (highValue) reasons.push(HIGH_VALUE_REASON);
  if (parcel.weightGrams == null) reasons.push('Weight not recorded');
  else if (parcel.weightGrams > terms.weightLimitGrams.value) reasons.push('Weight above the standard limit');
  if (parcel.dimensionsMm == null) reasons.push('Dimensions not recorded');
  else {
    // Orientation does not matter: compare sorted sides.
    const sides = [...parcel.dimensionsMm].sort((a, b) => b - a), limit = terms.dimensionLimitInches.value.map(i => i * 25.4).sort((a, b) => b - a);
    if (sides.some((s, i) => s > limit[i])) reasons.push('Dimensions above the standard limit');
  }
  const special = terms.reviewCategories.value.filter(c => categories.has(c));
  if (special.length) reasons.push(`Needs acceptance checks: ${special.join(', ')}`);
  return { riskClass: reasons.length ? 'review' : 'standard', reasons, highValue, providerApprovalRequired: highValue };
}
