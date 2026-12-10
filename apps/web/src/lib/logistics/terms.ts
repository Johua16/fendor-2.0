// Provider terms. Every value carries its contractual status so that unconfirmed
// contract terms are never treated as settled. Stored as versioned JSON rows
// (logistics_provider_terms); nothing here is a hardcoded business rule except
// the JAM-Forte *proposal* used to seed version 1.
import { rule } from './errors.ts';

export type TermStatus = 'proposed' | 'confirmed' | 'fendora_policy';
export type Term<T> = { value: T; status: TermStatus; note?: string };
export type Rounding = 'up' | 'down' | 'nearest';
export type TaxMode = 'inclusive' | 'exclusive' | 'exempt';
/** Margin percentage by gift price band; the last band has no upper bound (null). */
export type MarginTier = { upToGiftKobo: number | null; bps: number };
export type MarginBasis = 'delivery_fee' | 'gift_value';
export type ProviderTerms = {
  declaredValueLimitKobo: Term<number>;
  fallbackCompensationKobo: Term<number>;
  weightLimitGrams: Term<number>;
  dimensionLimitInches: Term<[number, number, number]>;
  freeWaitingMinutes: Term<number>;
  waitingBlockMinutes: Term<number>;
  waitingBlockFeeKobo: Term<number>;
  waitingRounding: Term<Rounding>;
  cancellationAfterDispatchBps: Term<number>;
  returnsPricing: Term<'quoted'>;
  additionalStopPricing: Term<'quoted'>;
  paymentTermDays: Term<number>;
  evidenceRetentionMonths: Term<number>;
  marginTiers: Term<MarginTier[]>;
  marginBasis: Term<MarginBasis>;
  highValueCeilingKobo: Term<number>;
  taxMode: Term<TaxMode>;
  taxRateBps: Term<number>;
  quoteValidityMinutes: Term<number>;
  reviewCategories: Term<string[]>;
  restrictedCategories: Term<string[]>;
};
export type TermKey = keyof ProviderTerms;

const p = <T,>(value: T, note?: string): Term<T> => ({ value, status: 'proposed', ...(note ? { note } : {}) });
const f = <T,>(value: T, note?: string): Term<T> => ({ value, status: 'fendora_policy', ...(note ? { note } : {}) });

/** JAM-Forte proposal from the 10 Dec 2026 directive. All contract values are "proposed" until the founder confirms them. */
export const JAM_FORTE_PROPOSED_TERMS: ProviderTerms = {
  declaredValueLimitKobo: p(100_000_00, 'Standard declared-value limit.'),
  fallbackCompensationKobo: p(20_000_00, 'Standard fallback compensation limit.'),
  weightLimitGrams: p(25_000),
  dimensionLimitInches: p([20, 18, 23]),
  freeWaitingMinutes: p(15),
  waitingBlockMinutes: p(10),
  waitingBlockFeeKobo: p(500_00),
  waitingRounding: p('up', 'Rounding not yet agreed: each started block is charged.'),
  cancellationAfterDispatchBps: p(5000, '50% of the delivery fee after rider dispatch.'),
  returnsPricing: p('quoted'),
  additionalStopPricing: p('quoted'),
  paymentTermDays: p(7, 'Seven calendar days, subject to contract.'),
  evidenceRetentionMonths: p(6, 'Held longer for active disputes, audits or claims.'),
  marginTiers: f([{ upToGiftKobo: null, bps: 0 }], 'Founder (10 Dec): a percentage margin that depends on the gift price. Bands and percentages not set yet.'),
  marginBasis: f('delivery_fee', 'Percentage applied to the delivery fee; switch to gift_value if the margin is a share of the gift price.'),
  highValueCeilingKobo: f(300_000_00, 'Recommended pilot ceiling: above this, the provider is not used without founder approval.'),
  taxMode: f('inclusive', 'Rates treated as VAT-inclusive until confirmed.'),
  taxRateBps: f(750, 'Nigerian VAT 7.5%.'),
  quoteValidityMinutes: f(120, 'How long a delivery quote stays valid for acceptance.'),
  reviewCategories: f(['fragile', 'perishable', 'electronics', 'high_value']),
  restrictedCategories: f(['restricted', 'hazardous', 'cash', 'documents_of_value']),
};

/** Fendora-owned delivery: no contract, every value is Fendora policy. */
export const FENDORA_OWN_TERMS: ProviderTerms = Object.fromEntries(
  Object.entries(JAM_FORTE_PROPOSED_TERMS).map(([k, t]) => [k, { value: t.value, status: 'fendora_policy' }]),
) as ProviderTerms;

const STATUSES: TermStatus[] = ['proposed', 'confirmed', 'fendora_policy'];
const int = (min: number, max: number) => (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const words = (v: unknown) => Array.isArray(v) && v.length <= 30 && v.every(s => typeof s === 'string' && /^[a-z_]{2,40}$/.test(s));
const VALIDATORS: Record<TermKey, (v: unknown) => boolean> = {
  declaredValueLimitKobo: int(1, 1e12), fallbackCompensationKobo: int(0, 1e12), weightLimitGrams: int(1, 1e6),
  dimensionLimitInches: v => Array.isArray(v) && v.length === 3 && v.every(int(1, 500)),
  freeWaitingMinutes: int(0, 1440), waitingBlockMinutes: int(1, 1440), waitingBlockFeeKobo: int(0, 1e9),
  waitingRounding: v => v === 'up' || v === 'down' || v === 'nearest',
  cancellationAfterDispatchBps: int(0, 10000), returnsPricing: v => v === 'quoted', additionalStopPricing: v => v === 'quoted',
  paymentTermDays: int(0, 365), evidenceRetentionMonths: int(1, 120),
  marginTiers: v => Array.isArray(v) && v.length >= 1 && v.length <= 10 && v.every((t, i) => t && typeof t === 'object' && int(0, 10000)(t.bps)
    && (i === v.length - 1 ? t.upToGiftKobo === null : int(1, 1e12)(t.upToGiftKobo) && (i === 0 || t.upToGiftKobo > v[i - 1].upToGiftKobo))),
  marginBasis: v => v === 'delivery_fee' || v === 'gift_value', highValueCeilingKobo: int(1, 1e12),
  taxMode: v => v === 'inclusive' || v === 'exclusive' || v === 'exempt', taxRateBps: int(0, 10000),
  quoteValidityMinutes: int(5, 10080), reviewCategories: words, restrictedCategories: words,
};
export const TERM_KEYS = Object.keys(VALIDATORS) as TermKey[];

export function parseTerms(input: unknown): ProviderTerms {
  rule(input && typeof input === 'object' && !Array.isArray(input), 'INVALID_TERMS', 'Terms must be an object.');
  const source = input as Record<string, unknown>;
  rule(Object.keys(source).every(k => (TERM_KEYS as string[]).includes(k)), 'INVALID_TERMS', 'Unknown term in provider terms.');
  const out: Record<string, Term<unknown>> = {};
  for (const key of TERM_KEYS) {
    const term = source[key] as Term<unknown> | undefined;
    rule(term && typeof term === 'object' && STATUSES.includes(term.status) && VALIDATORS[key](term.value), 'INVALID_TERMS', `Check the “${key}” term.`);
    rule(term.note === undefined || (typeof term.note === 'string' && term.note.length <= 500), 'INVALID_TERMS', `Check the “${key}” note.`);
    out[key] = { value: term.value, status: term.status, ...(term.note ? { note: term.note } : {}) };
  }
  return out as ProviderTerms;
}

/** Reads a term; with requireSettled, a still-proposed contract term needs an explicit admin override. */
export function termValue<K extends TermKey>(terms: ProviderTerms, key: K, options: { requireSettled?: boolean; overrideReason?: string } = {}): ProviderTerms[K]['value'] {
  const term = terms[key];
  if (options.requireSettled && term.status === 'proposed') {
    rule((options.overrideReason ?? '').trim().length >= 10, 'TERM_UNCONFIRMED', `The “${key}” term is not contractually confirmed. Confirm it, or record an override reason.`);
  }
  return term.value as ProviderTerms[K]['value'];
}
export function unconfirmedTerms(terms: ProviderTerms): TermKey[] {
  return TERM_KEYS.filter(k => terms[k].status === 'proposed');
}
