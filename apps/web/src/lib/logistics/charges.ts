// Additional charge calculators (waiting, cancellation). Approval and evidence live in the service layer.
import { rule } from './errors.ts';
import type { ProviderTerms, Rounding } from './terms.ts';

function blocks(minutes: number, size: number, rounding: Rounding) {
  const raw = minutes / size;
  return rounding === 'up' ? Math.ceil(raw) : rounding === 'down' ? Math.floor(raw) : Math.round(raw);
}
export function waitingCharge(minutesWaited: number, terms: ProviderTerms) {
  rule(Number.isSafeInteger(minutesWaited) && minutesWaited >= 0 && minutesWaited <= 1440, 'INVALID_INPUT', 'Waiting time must be whole minutes.');
  const billable = Math.max(0, minutesWaited - terms.freeWaitingMinutes.value);
  const count = billable === 0 ? 0 : blocks(billable, terms.waitingBlockMinutes.value, terms.waitingRounding.value);
  return { billableMinutes: billable, blocks: count, amountKobo: count * terms.waitingBlockFeeKobo.value };
}
export function cancellationCharge(deliveryFeeKobo: number, riderDispatched: boolean, terms: ProviderTerms) {
  rule(Number.isSafeInteger(deliveryFeeKobo) && deliveryFeeKobo >= 0, 'INVALID_AMOUNT', 'Delivery fee must be whole kobo.');
  if (!riderDispatched) return { amountKobo: 0 };
  return { amountKobo: Math.round(deliveryFeeKobo * terms.cancellationAfterDispatchBps.value / 10000) };
}
