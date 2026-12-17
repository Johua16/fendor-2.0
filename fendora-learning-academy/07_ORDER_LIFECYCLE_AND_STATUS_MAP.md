# 07 — Order lifecycle and status map

Source of truth: `server/db/001-foundation.sql` and `007-operations.sql` (allowed states), `server/src/order.ts` (pure transition rules), `apps/web/src/lib/server/orders.ts`, `checkout.ts`, `online-payments.ts`, `fulfilment.ts`, `remedies.ts`, `refunds.ts`. Every transition was exercised locally with fictional data except `returned` and `refunded` (covered by `test/refunds.test.ts`).

**Important:** an "order" in Fendora is one *order request* for one product. A cart with three products becomes three separate requests, each with its own vendor, status, quote and payment.

## 1. Actual order states (14)

The brief listed many possible states. Only these exist in the database:

| State (database) | Customer sees | Vendor sees | Admin sees | Meaning |
|---|---|---|---|---|
| `draft` | — | — | — | Defined but never used by the app: requests are created directly in `checking_availability`. |
| `checking_availability` | "Checking availability" — "The vendor is checking the exact product and quantity." Next: *Tell us about your gift* | Checking Availability → **Confirm availability** / **Decline** | checking availability | Waiting for the vendor (deadline 60 min in production). |
| `reserved` | "Your product is available" → *Continue to checkout* | Reserved | reserved | Vendor confirmed; exact stock is held for 60 min. A quote may or may not exist yet. |
| `awaiting_payment` | "Ready for payment" — "Review your total and pay securely at checkout." | Awaiting Payment | awaiting payment | Customer accepted the exact quote; the hold is still active. |
| `confirmed` | "Your order is confirmed" | Confirmed → **Start preparation** | Paid · waiting for vendor | Payment verified (`payment_verified = true`); stock deducted. |
| `preparing` | confirmed / being prepared | Preparing → **Mark ready for collection** | Vendor preparing | Vendor started preparation. |
| `ready_for_dispatch` | ready for Fendora to arrange dispatch | Ready For Dispatch — "Awaiting Fendora collection and dispatch" | Ready for pickup | Vendor finished; Fendora arranges collection. |
| `out_for_delivery` | out for delivery | Out For Delivery — "Fendora is coordinating delivery" | Out for delivery | Admin recorded dispatch with operator + tracking reference. |
| `delivery_failed` | "Delivery could not be completed…" | Delivery Failed | Delivery failed | Attempt failed; admin re-dispatches or records a return. |
| `delivered` | Delivered — "The delivery was completed." | Delivered | Delivered (last 7 days on board) | Admin recorded delivery with an approved proof image. |
| `returned` | returned | Returned | Returned | Goods came back (proof required). |
| `unavailable` | "Need help with this request?" | Unavailable | unavailable | Vendor declined. |
| `cancelled` | cancelled | Cancelled | cancelled | Customer cancelled before payment. |
| `refunded` | refunded / closed | — | refunded | Paid order closed after an approved remedy and full refund. |

A database rule forbids `confirmed`, `preparing`, `ready_for_dispatch`, `out_for_delivery` and `delivered` unless `payment_verified` is true.

States from the brief that **do not exist** as order states: "new order", "pending availability confirmation" (= `checking_availability`), "awaiting payment" exists, "payment verification" (an action, not a state), "ready for pickup" (= `ready_for_dispatch`), "in transit" (only in the flagged shipment layer), "completed" (= `delivered`; there is no separate completion step), "failed order", "dispute" (only as a payout earning state, flagged).

## 2. Flags that sit beside the state

| Flag / record | Effect |
|---|---|
| `stock_held` + `reservation_expires_at` | Exact stock reserved. Expiry sends the request back to `checking_availability`. |
| `quote_id` / `accepted_quote_id` | Current quote and the one the customer accepted. Any change to gift details, delivery or packaging clears them. |
| `payment_verified` | Order confirmed. |
| `financial_hold` | Payment problem or correction: blocks preparation, dispatch and new quotes until an admin reconciles. |
| `order_remedies` (requested / approved / rejected / closed) | Paid-order cancellation or return review. An open remedy blocks fulfilment. |
| `payment_attempts` (initializing / pending / succeeded / failed / cancelled) | Online checkout sessions (30-minute life). |
| `payment_records` (under_review / verified / discrepancy) | Receipts (online ones are verified automatically). |

## 3. State machine

```mermaid
stateDiagram-v2
  [*] --> checking_availability: customer sends request
  checking_availability --> reserved: vendor confirms (stock held 60 min)
  checking_availability --> unavailable: vendor declines
  reserved --> awaiting_payment: customer accepts quote
  awaiting_payment --> reserved: admin replaces quote
  reserved --> checking_availability: hold expired
  awaiting_payment --> checking_availability: hold expired
  reserved --> unavailable: vendor declines
  awaiting_payment --> unavailable: vendor declines
  checking_availability --> cancelled: customer cancels
  reserved --> cancelled: customer cancels
  awaiting_payment --> cancelled: customer cancels
  unavailable --> cancelled: customer cancels
  awaiting_payment --> confirmed: payment verified
  confirmed --> preparing: vendor
  preparing --> ready_for_dispatch: vendor
  ready_for_dispatch --> out_for_delivery: admin dispatch
  out_for_delivery --> delivered: admin + proof
  out_for_delivery --> delivery_failed: admin
  delivery_failed --> out_for_delivery: admin re-dispatch
  delivery_failed --> returned: admin + proof
  out_for_delivery --> returned: admin + proof
  delivered --> returned: admin + proof
  confirmed --> refunded: remedy closed
  preparing --> refunded: remedy closed
  ready_for_dispatch --> refunded: remedy closed
  returned --> refunded: remedy closed
```

(Also in [diagrams/order-state-machine.mmd](diagrams/order-state-machine.mmd).)

## 4. Every permitted transition

| From | To | Who | Screen / button | API | Conditions enforced in code | Automated? |
|---|---|---|---|---|---|---|
| (none) | checking_availability | Customer | /orders/new "Send N availability request(s)" | `POST /api/orders` | Signed-in customer; product live; vendor approved and has vendor role; vendor open; qty 1–1000; idempotent `clientRequestId` | No |
| checking_availability | reserved | Vendor | /vendor/orders **Confirm availability** | `POST /api/vendor/orders/:id/reserve` | Product version unchanged; product live; free stock ≥ qty; no recorded funds; RESERVATION_MINUTES configured (1–1440) | No |
| reserved / awaiting_payment | reserved | Vendor | (re-confirm) | same | Same as above; clears quote | No |
| checking / reserved / awaiting_payment | unavailable | Vendor | **Decline** | `…/decline` | Releases held stock | No |
| reserved | reserved (quote) | Customer | /checkout **Calculate my total** | `POST /api/orders/:id/auto-quote` | Hold active; packaging active; delivery area with a price; promo valid; no pending payment attempt; no recorded funds | No |
| reserved / awaiting_payment | reserved (quote) | Admin | drawer **Send quote** | `POST /api/admin/orders/:id/quote` | Fulfilment checked; plan 10–2000 chars; delivery saved; hold active | No |
| reserved | awaiting_payment | Customer | **Accept this quote** | `…/accept-quote` | Quote id and total must match the current quote; hold active; logistics gate (if on) | No |
| awaiting_payment | confirmed | System (Paystack) | Paystack return / webhook | callback + webhook | Exact reference, amount, NGN; hold active; quote unchanged; vendor/product/delivery OK; no remedy; no hold; stock available. Otherwise **financial hold** instead | **Yes** |
| awaiting_payment | confirmed | Second admin | drawer **Verify against bank** | `…/verify-payment` | Bank receipt checked; net received = accepted total; not the order's customer/vendor (SELF_REVIEW) | No |
| reserved / awaiting_payment | checking_availability | System | — | worker `expireBatch` / lazy | Hold expiry passed | **Yes** |
| checking / reserved / awaiting / unavailable | cancelled | Customer | **Cancel request** | `POST /api/orders/:id/cancel` | Not paid | No |
| confirmed | preparing | Vendor | **Start preparation** | `…/prepare` {note 5–1000} | Paid; no financial hold; no open remedy | No |
| preparing | ready_for_dispatch | Vendor | **Mark ready for collection** | `…/ready` | Same | No |
| ready_for_dispatch / delivery_failed | out_for_delivery | Admin | drawer dispatch form | `…/dispatch` | Operator (admin user) + tracking ref 3–100; zone active; attempts +1 | No |
| out_for_delivery | delivery_failed | Admin | drawer | `…/delivery-failed` | Note | No |
| out_for_delivery | delivered | Admin | drawer | `…/delivered` | Approved proof upload + "proof checked" | No |
| out_for_delivery / delivery_failed / delivered | returned | Admin | drawer | `…/returned` | Approved proof + checked | No |
| confirmed / preparing / ready_for_dispatch / returned | refunded | Admin | drawer **close remedy** | `…/close-remedy` | Approved remedy; all funds refunded (net 0); returns must be `returned`; stock inspected; restock 0–qty | No |

## 5. Time limits (production values)

| Timer | Value | Source | What happens |
|---|---|---|---|
| Vendor response | 60 min | `VENDOR_RESPONSE_MINUTES` (wrangler.jsonc) | Reminder to vendor 5 min before; at the deadline admins get "Vendor response overdue" and the customer is told Fendora has been alerted. The request is **not** cancelled automatically. |
| Stock hold | 60 min | `RESERVATION_MINUTES` | Request returns to `checking_availability`; quote cleared; vendor told to check again. |
| Payment attempt | 30 min (+15 min if still pending) | `online-payments.ts` | Expired attempt is checked with Paystack before a new one starts. |
| Worker cycle | every 5 min | `triggers.crons` | Expiry, webhooks, notifications, emails. |
| Payout release window | 48 h default | `PAYOUT_RELEASE_HOURS` | Earnings become payable after delivery verification (flagged). |

## 6. Inventory rules

- Stock has two numbers: `stock_quantity` and `reserved_quantity`. Available = stock − reserved.
- Confirming availability adds to reserved; declining, cancelling or expiry releases it.
- Payment verification deducts both stock and reserved together. If that is impossible the payment goes to review (`STOCK_REVIEW_REQUIRED` for manual, financial hold for online).
- Closing a remedy can return items to stock (`restockQuantity`) after an inspection tick.

## 7. Customer-visible progress steps

The order page always shows four steps: **Request received** → **Vendor availability** ("The vendor checks the exact item without receiving your private details.") → **Checkout and payment** ("Choose packaging, save delivery details and approve the total.") → **Preparation and delivery** ("Preparation starts only after Fendora verifies payment."). The summary repeats: "No payment is requested until availability and the complete quote are confirmed."

## 8. Shipment states (separate layer, switched off)

When `LOGISTICS_ENABLED=true`, each paid order also gets a shipment with 17 states (`apps/web/src/lib/logistics/states.ts`): Awaiting vendor confirmation, Awaiting logistics quotation, Awaiting logistics acceptance, Ready for payment, Paid, Preparing parcel, Ready for pickup, Rider assigned, Collected, In transit, Delivered pending verification, Delivery verified, Delivery failed, Return requested, Returned, Incident under investigation, Cancelled. See [diagrams/W18.mmd](diagrams/W18.mmd). Not available in production.

## 9. Vendor earning states (separate layer, flagged)

`earnings_pending → delivery_verified → payout_eligible → payout_processing → payout_paid`, with side states `payout_on_hold`, `payout_failed`, `payout_reversed`, `order_cancelled`, `refund_pending`, `disputed`. See [diagrams/W17.mmd](diagrams/W17.mmd).
