// Logistics hooks called from the existing checkout, payment and delivery-details flows.
// Each runs inside the caller's transaction and does nothing while LOGISTICS_ENABLED is off.
// The checkout gate (payment waits for a provider-confirmed delivery price) additionally needs
// LOGISTICS_CHECKOUT_GATE=true. Payment that has already been taken is never refused here.
import { randomUUID } from 'node:crypto';
import type { Sql } from './database.ts';
import { fail } from './identity.ts';
import { logisticsEnabled } from './logistics.ts';
import { assertBundleQuote } from './logistics-bundles.ts';
import { PRE_PAYMENT_STATES, SHIPMENT_STATE_LABELS, type ShipmentState } from '../logistics/states.ts';

export function checkoutGateEnabled() { return logisticsEnabled() && process.env.LOGISTICS_CHECKOUT_GATE === 'true'; }

type GateRow = { id: string; reference: string; state: ShipmentState; version: number; provider_id: string; accepted_quote_id: string | null; quote_provider: string | null; total_kobo: string | null; expires_at: Date | null };
async function gateRow(t: Sql, orderId: string, lock: 'SHARE' | 'UPDATE') {
  return (await t.query<GateRow>(`SELECT s.id,s.reference,s.state,s.version,s.provider_id,s.accepted_quote_id,q.provider_id AS quote_provider,q.total_kobo,q.expires_at
    FROM shipments s LEFT JOIN shipment_quotes q ON q.id=s.accepted_quote_id WHERE s.order_id=$1 FOR ${lock} OF s`, [orderId])).rows[0] ?? null;
}

/** The provider-confirmed delivery price the customer may pay against, or a 409 saying why not yet. */
export async function confirmedDeliveryQuote(t: Sql, orderId: string, at: number) {
  const s = await gateRow(t, orderId, 'SHARE');
  if (!s || s.state !== 'ready_for_payment' || !s.accepted_quote_id || s.quote_provider !== s.provider_id || s.total_kobo === null || !s.expires_at)
    fail(409, 'LOGISTICS_QUOTE_PENDING', 'Fendora is confirming the delivery price with the courier. You can pay once it is confirmed; we will let you know.');
  if (new Date(s.expires_at).getTime() <= at) fail(409, 'LOGISTICS_QUOTE_EXPIRED', 'The confirmed delivery price has expired. Fendora is reconfirming it with the courier.');
  return { shipmentId: s.id, reference: s.reference, quoteId: s.accepted_quote_id, totalKobo: Number(s.total_kobo), expiresAt: new Date(s.expires_at) };
}

/** Before accepting a total or starting payment: the order's total must be built on the current confirmed delivery price. */
export async function assertPaymentGate(t: Sql, orderId: string, orderQuoteId: string | null, at: number) {
  // A gift in a combined delivery: its total must use the bundle's current price (and the gate's per-order quote does not apply).
  if (await assertBundleQuote(t, orderId, orderQuoteId, at)) return;
  if (!checkoutGateEnabled()) return;
  const confirmed = await confirmedDeliveryQuote(t, orderId, at);
  const details = orderQuoteId ? (await t.query<{ details: { logisticsQuoteId?: string } }>('SELECT details FROM order_quotes WHERE id=$1', [orderQuoteId])).rows[0]?.details : null;
  if (details?.logisticsQuoteId !== confirmed.quoteId) fail(409, 'LOGISTICS_QUOTE_CHANGED', 'The delivery price changed. Recalculate and review the new total before paying.');
}

async function systemEvent(t: Sql, s: GateRow, type: string, to: ShipmentState, note: string, at: number) {
  await t.query('UPDATE shipments SET state=$2,version=version+1,updated_at=now() WHERE id=$1', [s.id, to]);
  await t.query("INSERT INTO shipment_events(id,shipment_id,shipment_version,actor_id,actor_role,event_type,from_state,to_state,note,occurred_at) VALUES($1,$2,$3,NULL,'system',$4,$5,$6,$7,$8)",
    [randomUUID(), s.id, s.version + 1, type, s.state, to, note, new Date(at)]);
}

/**
 * Called where an order's payment becomes verified. Moves a pre-payment shipment to paid. If its
 * confirmed price had lapsed (or none was confirmed), the acceptance is cleared so an admin records
 * a post-payment quote before dispatch; the customer's price is never changed.
 */
export async function shipmentPaymentVerified(t: Sql, orderId: string, at: number, paymentStartedAt?: Date | null) {
  if (!logisticsEnabled()) return;
  const s = await gateRow(t, orderId, 'UPDATE');
  if (!s || !PRE_PAYMENT_STATES.has(s.state)) return;
  const held = s.state === 'ready_for_payment' && !!s.accepted_quote_id && s.quote_provider === s.provider_id && !!s.expires_at
    && new Date(s.expires_at).getTime() > (paymentStartedAt ? new Date(paymentStartedAt).getTime() : at);
  if (!held) await t.query('UPDATE shipments SET accepted_quote_id=NULL,provider_accepted_at=NULL,provider_accepted_by=NULL,provider_acceptance_reference=NULL WHERE id=$1', [s.id]);
  await systemEvent(t, s, 'payment_verified', 'paid', held ? 'Payment verified against the confirmed delivery price.'
    : `Payment verified while the shipment was "${SHIPMENT_STATE_LABELS[s.state]}". Record a provider quote and acceptance before dispatch; the customer price is unchanged.`, at);
}

/** The customer changed the delivery address or plan before payment: any confirmed delivery price no longer applies. */
export async function shipmentDeliveryChanged(t: Sql, orderId: string, zoneId: string, mode: 'standard' | 'scheduled' | 'surprise') {
  const s = await gateRow(t, orderId, 'UPDATE');
  if (!s || !PRE_PAYMENT_STATES.has(s.state)) return;
  await t.query('UPDATE shipments SET destination_zone_id=$2,destination_verified_at=NULL,destination_verified_by=NULL,delivery_mode=$3,accepted_quote_id=NULL,provider_accepted_at=NULL,provider_accepted_by=NULL,provider_acceptance_reference=NULL WHERE id=$1', [s.id, zoneId, mode]);
  const to: ShipmentState = ['awaiting_logistics_acceptance', 'ready_for_payment'].includes(s.state) ? 'awaiting_logistics_quotation' : s.state;
  await systemEvent(t, s, 'delivery_details_changed', to, 'The customer changed the delivery details. Verify the address and quote again.', Date.now());
}
