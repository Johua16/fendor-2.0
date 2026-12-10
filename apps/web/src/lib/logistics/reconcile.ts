// Provider invoice reconciliation. Pure: the service loads lines and what Fendora expected to be billed.
export type InvoiceLine = { id: string; bookingReference: string | null; shipmentId: string | null; chargeId: string | null; amountKobo: number; description: string };
export type ExpectedShipment = { shipmentId: string; reference: string; bookingReference: string | null; state: string; providerCostKobo: number | null; approvedChargesKobo: number; chargeIds: string[] };
export type ReconcileIssue = { code: 'TOTAL_MISMATCH' | 'UNKNOWN_BOOKING' | 'AMOUNT_MISMATCH' | 'DUPLICATE_BILLING' | 'NOT_COMPLETED' | 'NO_AGREED_COST' | 'UNAPPROVED_CHARGE'; message: string; shipmentId?: string; lineId?: string; differenceKobo?: number };
const naira = (k: number) => `₦${(k / 100).toLocaleString('en-NG')}`;
const DONE = new Set(['delivery_verified', 'returned', 'cancelled', 'delivery_failed', 'return_requested']);

/**
 * Checks an invoice: line total vs invoice total, each billed shipment vs its agreed provider cost
 * plus approved charges, unknown booking references, charges not approved, and anything already billed
 * on another invoice (billedElsewhere: shipment or charge ids from other invoices).
 */
export function reconcileInvoice(input: { totalKobo: number; lines: InvoiceLine[]; expected: ExpectedShipment[]; billedElsewhere: { shipmentIds: Set<string>; chargeIds: Set<string> }; approvedChargeIds: Set<string> }) {
  const issues: ReconcileIssue[] = [];
  const linesTotal = input.lines.reduce((sum, l) => sum + l.amountKobo, 0);
  if (linesTotal !== input.totalKobo) issues.push({ code: 'TOTAL_MISMATCH', message: `Lines add up to ${naira(linesTotal)} but the invoice total is ${naira(input.totalKobo)}.`, differenceKobo: input.totalKobo - linesTotal });
  const byShipment = new Map<string, number>();
  const seenCharges = new Set<string>(), baseLines = new Map<string, number>();
  for (const l of input.lines) {
    if (!l.shipmentId) { issues.push({ code: 'UNKNOWN_BOOKING', message: `No shipment matches “${l.bookingReference ?? l.description}”.`, lineId: l.id }); continue; }
    byShipment.set(l.shipmentId, (byShipment.get(l.shipmentId) ?? 0) + l.amountKobo);
    if (!l.chargeId) baseLines.set(l.shipmentId, (baseLines.get(l.shipmentId) ?? 0) + 1);
    if (l.chargeId) {
      if (seenCharges.has(l.chargeId) || input.billedElsewhere.chargeIds.has(l.chargeId)) issues.push({ code: 'DUPLICATE_BILLING', message: 'This extra charge is billed more than once.', lineId: l.id, shipmentId: l.shipmentId });
      if (!input.approvedChargeIds.has(l.chargeId)) issues.push({ code: 'UNAPPROVED_CHARGE', message: 'This extra charge has not been approved.', lineId: l.id, shipmentId: l.shipmentId });
      seenCharges.add(l.chargeId);
    }
  }
  const expected = new Map(input.expected.map(e => [e.shipmentId, e]));
  let expectedKobo = 0;
  for (const [shipmentId, billed] of byShipment) {
    const e = expected.get(shipmentId);
    if (!e) continue;
    if ((baseLines.get(shipmentId) ?? 0) > 1 || (baseLines.has(shipmentId) && input.billedElsewhere.shipmentIds.has(shipmentId))) issues.push({ code: 'DUPLICATE_BILLING', message: `${e.reference} is billed more than once.`, shipmentId });
    if (!DONE.has(e.state)) issues.push({ code: 'NOT_COMPLETED', message: `${e.reference} is not finished yet (${e.state.replaceAll('_', ' ')}).`, shipmentId });
    if (e.providerCostKobo === null) { issues.push({ code: 'NO_AGREED_COST', message: `${e.reference} has no provider-accepted quote to compare with.`, shipmentId }); continue; }
    const want = e.providerCostKobo + e.approvedChargesKobo;
    expectedKobo += want;
    if (want !== billed) issues.push({ code: 'AMOUNT_MISMATCH', message: `${e.reference}: billed ${naira(billed)}, agreed ${naira(want)}.`, shipmentId, differenceKobo: billed - want });
  }
  return { linesTotalKobo: linesTotal, expectedKobo, issues, clean: issues.length === 0 };
}
