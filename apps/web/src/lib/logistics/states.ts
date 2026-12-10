// Shipment chain-of-custody state machine. Pure: callers load facts from trusted storage.
import { rule } from './errors.ts';

export const SHIPMENT_STATES = [
  'awaiting_vendor_confirmation', 'awaiting_logistics_quotation', 'awaiting_logistics_acceptance', 'ready_for_payment', 'paid',
  'preparing_parcel', 'ready_for_pickup', 'rider_assigned', 'collected', 'in_transit',
  'delivered_pending_verification', 'delivery_verified', 'delivery_failed', 'return_requested', 'returned',
  'incident_under_investigation', 'cancelled',
] as const;
export type ShipmentState = typeof SHIPMENT_STATES[number];
export type ShipmentActorRole = 'admin' | 'vendor' | 'system';

export const SHIPMENT_STATE_LABELS: Record<ShipmentState, string> = {
  awaiting_vendor_confirmation: 'Awaiting vendor confirmation',
  awaiting_logistics_quotation: 'Awaiting logistics quotation',
  awaiting_logistics_acceptance: 'Awaiting logistics acceptance',
  ready_for_payment: 'Ready for payment',
  paid: 'Paid',
  preparing_parcel: 'Preparing parcel',
  ready_for_pickup: 'Ready for pickup',
  rider_assigned: 'Rider assigned',
  collected: 'Collected',
  in_transit: 'In transit',
  delivered_pending_verification: 'Delivered, pending verification',
  delivery_verified: 'Delivery verified',
  delivery_failed: 'Delivery failed',
  return_requested: 'Return requested',
  returned: 'Returned',
  incident_under_investigation: 'Incident under investigation',
  cancelled: 'Cancelled',
};

/** Facts the caller has checked in the database before asking for a transition. */
export type TransitionFacts = {
  orderReserved?: boolean;             // vendor confirmed stock (order reserved or later)
  quoteIssued?: boolean;               // a current, unexpired quote exists
  providerAccepted?: boolean;          // provider accepted the quote, declared value and window
  declaredValueConfirmed?: boolean;    // declared value + liability terms confirmed for this parcel
  riskCleared?: boolean;               // risk class standard, or review approved
  paymentVerified?: boolean;           // order payment verified by the existing payment flow
  preparationComplete?: boolean;       // all mandatory vendor preparation tasks satisfied
  bookingRecorded?: boolean;           // provider booking reference + rider identity recorded
  pickupEvidence?: boolean;            // sealed-parcel / condition evidence at pickup
  deliveryEvidence?: boolean;          // rider's delivery report with evidence (photo etc.)
  recipientConfirmation?: boolean;     // recipient OTP or signature recorded
  exceptionApproved?: boolean;         // admin-approved documented delivery exception
  returnEvidence?: boolean;            // evidence that the parcel is back with the vendor
  reason?: string;                     // free-text reason for exceptional transitions
};

type Rule = { roles: ShipmentActorRole[]; check?: (f: TransitionFacts) => void };
const reason = (f: TransitionFacts) => rule((f.reason ?? '').trim().length >= 5, 'REASON_REQUIRED', 'Give a reason for this change.');
const dispatchReady = (f: TransitionFacts) => {
  rule(f.paymentVerified, 'PAYMENT_REQUIRED', 'Payment must be verified before dispatch.');
  rule(f.quoteIssued, 'QUOTE_REQUIRED', 'Record a provider-accepted delivery quote for the current provider before dispatch.');
  rule(f.preparationComplete, 'PREPARATION_INCOMPLETE', 'Vendor preparation tasks are not complete.');
  rule(f.declaredValueConfirmed, 'DECLARED_VALUE_UNCONFIRMED', 'Confirm the declared value and liability terms before dispatch.');
  rule(f.riskCleared, 'RISK_REVIEW_REQUIRED', 'This parcel needs an approved risk review before dispatch.');
};
// Payment verified by the payment flow. Money already taken is never refused here: a shipment that was
// not ready (gate off, or its quote expired mid-payment) moves to paid and gets a post-payment quote.
const paidCheck = (f: TransitionFacts) => rule(f.paymentVerified, 'PAYMENT_REQUIRED', 'Payment is not verified.');
const T: Partial<Record<ShipmentState, Partial<Record<ShipmentState, Rule>>>> = {
  awaiting_vendor_confirmation: {
    awaiting_logistics_quotation: { roles: ['admin', 'system'], check: f => rule(f.orderReserved, 'VENDOR_CONFIRMATION_REQUIRED', 'The vendor has not confirmed stock yet.') },
    paid: { roles: ['system'], check: paidCheck }, // payment never waits on logistics once money is taken
    cancelled: { roles: ['admin', 'system'], check: reason },
  },
  awaiting_logistics_quotation: {
    awaiting_logistics_acceptance: { roles: ['admin', 'system'], check: f => rule(f.quoteIssued, 'QUOTE_REQUIRED', 'Issue a delivery quote first.') },
    paid: { roles: ['system'], check: paidCheck }, // payment never waits on logistics once money is taken
    cancelled: { roles: ['admin', 'system'], check: reason },
  },
  awaiting_logistics_acceptance: {
    ready_for_payment: { roles: ['admin', 'system'], check: f => {
      rule(f.quoteIssued, 'QUOTE_EXPIRED', 'The delivery quote expired. Issue a new one.');
      rule(f.providerAccepted, 'PROVIDER_ACCEPTANCE_REQUIRED', 'Record the provider’s acceptance first.');
      rule(f.declaredValueConfirmed, 'DECLARED_VALUE_UNCONFIRMED', 'The provider must accept the declared value.');
      rule(f.riskCleared, 'RISK_REVIEW_REQUIRED', 'This parcel needs an approved risk review.');
    } },
    awaiting_logistics_quotation: { roles: ['admin', 'system'], check: reason },
    paid: { roles: ['system'], check: paidCheck }, // payment never waits on logistics once money is taken
    cancelled: { roles: ['admin', 'system'], check: reason },
  },
  ready_for_payment: {
    paid: { roles: ['system', 'admin'], check: paidCheck },
    awaiting_logistics_quotation: { roles: ['admin', 'system'], check: reason },
    cancelled: { roles: ['admin', 'system'], check: reason },
  },
  paid: {
    preparing_parcel: { roles: ['vendor', 'admin'], check: f => rule(f.paymentVerified, 'PAYMENT_REQUIRED', 'Payment is not verified.') },
    incident_under_investigation: { roles: ['admin'], check: reason },
    cancelled: { roles: ['admin'], check: reason },
  },
  preparing_parcel: {
    ready_for_pickup: { roles: ['vendor', 'admin'], check: f => rule(f.preparationComplete, 'PREPARATION_INCOMPLETE', 'Complete every mandatory preparation task first.') },
    incident_under_investigation: { roles: ['admin'], check: reason },
    cancelled: { roles: ['admin'], check: reason },
  },
  ready_for_pickup: {
    rider_assigned: { roles: ['admin', 'system'], check: f => { dispatchReady(f); rule(f.bookingRecorded, 'BOOKING_REQUIRED', 'Record the provider booking reference and rider identity.'); } },
    preparing_parcel: { roles: ['admin'], check: reason },
    incident_under_investigation: { roles: ['admin'], check: reason },
    cancelled: { roles: ['admin'], check: reason },
  },
  rider_assigned: {
    collected: { roles: ['admin', 'system'], check: f => { dispatchReady(f); rule(f.pickupEvidence, 'PICKUP_EVIDENCE_REQUIRED', 'Record pickup evidence (sealed parcel and condition).'); } },
    ready_for_pickup: { roles: ['admin', 'system'], check: reason },  // rider unavailable / reassigned
    incident_under_investigation: { roles: ['admin'], check: reason },
    cancelled: { roles: ['admin'], check: reason },
  },
  collected: {
    in_transit: { roles: ['admin', 'system'] },
    incident_under_investigation: { roles: ['admin'], check: reason },
  },
  in_transit: {
    delivered_pending_verification: { roles: ['admin', 'system'], check: f => rule(f.deliveryEvidence, 'DELIVERY_EVIDENCE_REQUIRED', 'Record the rider’s delivery evidence.') },
    delivery_failed: { roles: ['admin', 'system'], check: reason },
    incident_under_investigation: { roles: ['admin'], check: reason },
  },
  delivered_pending_verification: {
    // A rider's report alone never verifies a delivery.
    delivery_verified: { roles: ['admin'], check: f => rule(f.recipientConfirmation || f.exceptionApproved, 'VERIFICATION_REQUIRED', 'Needs recipient OTP/signature or an approved documented exception.') },
    delivery_failed: { roles: ['admin'], check: reason },
    incident_under_investigation: { roles: ['admin'], check: reason },
  },
  delivery_failed: {
    rider_assigned: { roles: ['admin'], check: f => { rule(f.bookingRecorded, 'BOOKING_REQUIRED', 'Record the redelivery booking.'); reason(f); } },
    return_requested: { roles: ['admin'], check: reason },
    incident_under_investigation: { roles: ['admin'], check: reason },
  },
  return_requested: {
    returned: { roles: ['admin'], check: f => rule(f.returnEvidence, 'RETURN_EVIDENCE_REQUIRED', 'Record evidence that the parcel was returned.') },
    incident_under_investigation: { roles: ['admin'], check: reason },
  },
  incident_under_investigation: {
    in_transit: { roles: ['admin'], check: reason },
    delivered_pending_verification: { roles: ['admin'], check: reason },
    delivery_verified: { roles: ['admin'], check: f => { reason(f); rule(f.recipientConfirmation || f.exceptionApproved, 'VERIFICATION_REQUIRED', 'Needs recipient OTP/signature or an approved documented exception.'); } },
    delivery_failed: { roles: ['admin'], check: reason },
    returned: { roles: ['admin'], check: f => { reason(f); rule(f.returnEvidence, 'RETURN_EVIDENCE_REQUIRED', 'Record evidence that the parcel was returned.'); } },
    cancelled: { roles: ['admin'], check: reason },
  },
  delivery_verified: {
    incident_under_investigation: { roles: ['admin'], check: reason }, // e.g. damage reported after delivery
  },
  returned: {
    incident_under_investigation: { roles: ['admin'], check: reason },
  },
};

export const TERMINAL_STATES: ReadonlySet<ShipmentState> = new Set(['cancelled']);
export const PRE_PAYMENT_STATES: ReadonlySet<ShipmentState> = new Set(['awaiting_vendor_confirmation', 'awaiting_logistics_quotation', 'awaiting_logistics_acceptance', 'ready_for_payment']);
/** States where the provider has (or may have) a rider on the job; reassignment is no longer a simple swap. */
export const RIDER_ENGAGED_STATES: ReadonlySet<ShipmentState> = new Set(['rider_assigned', 'collected', 'in_transit', 'delivered_pending_verification']);

export function isShipmentState(value: unknown): value is ShipmentState {
  return typeof value === 'string' && (SHIPMENT_STATES as readonly string[]).includes(value);
}
export function allowedNext(from: ShipmentState, role: ShipmentActorRole): ShipmentState[] {
  return Object.entries(T[from] ?? {}).filter(([, r]) => r.roles.includes(role)).map(([to]) => to as ShipmentState);
}
export function assertTransition(from: ShipmentState, to: ShipmentState, role: ShipmentActorRole, facts: TransitionFacts = {}) {
  const r = T[from]?.[to];
  rule(r, 'INVALID_TRANSITION', `A shipment cannot move from “${SHIPMENT_STATE_LABELS[from]}” to “${SHIPMENT_STATE_LABELS[to]}”.`);
  rule(r.roles.includes(role), 'FORBIDDEN', 'Your role cannot make this shipment change.');
  r.check?.(facts);
}
