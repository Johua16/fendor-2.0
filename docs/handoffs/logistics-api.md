# Logistics API (PR 1: foundation, PR 2: vendor preparation, PR 3: admin control centre, PR 4: checkout gate and recipients)

Status: implemented behind `LOGISTICS_ENABLED` (default off). With the flag off every
path below answers 404 and nothing else in the app reads the logistics tables.
Plan and audit: see the "Fendora logistics (JAM-Forte): audit and implementation plan" doc.

## Model

- **Provider** (`logistics_providers`): `jam-forte` (external) and `fendora-own` (internal) are
  seeded **inactive**. Booking mode is `manual` (admin books by phone/WhatsApp and records the
  reference). An `api` adapter can be added behind `LogisticsProviderAdapter` (`src/lib/logistics/providers.ts`).
- **Terms** (`logistics_provider_terms`, insert-only, versioned): every term has
  `status: proposed | confirmed | fendora_policy`. Liability terms (declared-value limit,
  fallback compensation) that are still `proposed` need a recorded override reason before a
  provider acceptance is accepted. JAM-Forte v1 holds the 10 Dec 2026 proposal, all `proposed`.
- **Rate cards** (`logistics_rate_cards`): versioned zone fees; one `active` card per provider;
  draft → active → retired. Card `contract_status` is carried into each quote's `unconfirmedTerms`.
- **Zone area lists** (founder, 10 Dec 2026) are stored on each rate-card zone (`areas`). A quote's
  zone comes from, in order: the admin's choice, the zone map, then a case-insensitive match of the
  delivery-area name against these lists (`breakdown.zoneSource`). The lists look Kubwa-centred; the
  distance origin is not confirmed, so the admin verifies each route and can add a route override.
- **Margin** (`marginTiers`, `marginBasis`): a percentage chosen by gift-price band (founder, 10 Dec
  2026: margin depends on the gift price; bands not set yet, so one 0% band). Applied to the delivery
  fee by default; `gift_value` applies it to the gift price instead.
- **High-value ceiling** (`highValueCeilingKobo`, Fendora policy, ₦300,000 recommended): parcels above
  it are `blocked` for that provider. Between the declared-value limit and the ceiling they need provider
  approval and a risk/insurance note.
- **Zone map** entries map a Fendora delivery area to a provider zone code (a suggestion only).
  **Route overrides** price a specific pickup area → delivery area pair.
- **Shipment** (`shipments`): one per order. 17 states (`src/lib/logistics/states.ts`).
- **Quotes** (`shipment_quotes`) and **events** (`shipment_events`) are insert-only (DB trigger).

## Rules enforced

| Rule | Where |
| --- | --- |
| Quote needs verified pickup origin and recipient destination | `issueQuote` |
| Zone price is not assumed: zone comes from the admin, the zone map, or a route override | `issueQuote` |
| Quote expiry (terms `quoteValidityMinutes`); expired quotes cannot be accepted | `recordProviderAcceptance` |
| Provider must accept the declared value; delivery window required | `recordProviderAcceptance` |
| Before payment, a parcel whose only open risk reasons are "weight/dimensions not recorded" can still get provider acceptance (vendors measure during preparation); dispatch still needs risk fully cleared | `riskCleared(…,'acceptance')` |
| High-value parcels need a provider approval reference and a risk/insurance note | `approveRisk` |
| Restricted categories are blocked | `approveRisk`, risk class |
| Accepted price changes only by amendment (reason; pre-payment → provider re-acceptance; post-payment → provider cost only) | `amendQuote` |
| Dispatch (`rider_assigned`) needs payment, accepted quote for the current provider, preparation, declared value confirmation, cleared risk, booking reference and rider identity | state machine |
| Duplicate provider booking references rejected | `transition`, unique index |
| Rider's "delivered" only reaches `delivered_pending_verification`; verification needs recipient signature evidence or an admin-approved documented exception | state machine |
| Rider name/phone/ID sealed with `OUTBOX_KEY`; vendors never see recipient, price or rider phone | `transition`, `vendorView` |

**Vendor preparation (PR 2, migration 023).** Eight mandatory tasks (`src/lib/logistics/preparation.ts`):
product inspection (note), product photos, serial numbers (or not applicable with a reason), packaging
condition (note + photo), sealed parcel photo, weight and dimensions (also updates the shipment and
re-runs risk; a change clears an earlier risk approval), shipment reference (vendor retypes the `FSH-…`
reference written on the parcel), and readiness confirmation. Entries are insert-only; the latest entry
per task is current, and readiness only counts if it is newer than every other task, so any later change
needs readiness again. `ready_for_pickup` and dispatch require the checklist complete. Photos are
`uploads` with purpose `parcel`: vendor-only upload, visible only to the owner and Fendora admins,
refused while the flag is off. Shipments default their declared value to the gift's price at order time
and their pickup origin to the vendor's pickup area (`vendor_pickup_areas`; the full address stays
sealed in the vendor profile). OTP confirmation arrives in PR 4.

## Endpoints

All admin routes require an admin session; POSTs need `Origin == APP_ORIGIN` and JSON. Unknown
fields → 400 `UNKNOWN_FIELD`. Stale `version` → 409 `STALE_VERSION`.

| Method | Path | Body |
| --- | --- | --- |
| GET | `/api/admin/logistics/providers` | – |
| POST | `/api/admin/logistics/providers` | `{id,name,kind}` |
| POST | `/api/admin/logistics/providers/:id/active` | `{active,version,reason}` (needs terms + active rate card) |
| POST | `/api/admin/logistics/providers/:id/terms` | `{terms,note,baseVersion}` |
| GET/POST | `/api/admin/logistics/providers/:id/rate-cards` | `{zones:[{code,name,feeKobo}],contractStatus,note}` |
| GET | `/api/admin/logistics/summary` | – (per-provider counts, average transit, verified delivery revenue/cost/margin) |
| GET | `/api/admin/logistics/providers/:id/zone-areas` | – (delivery area → zone map) |
| POST | `/api/admin/logistics/providers/:id/zone-areas` | `{deliveryZoneId,zoneCode}` |
| POST | `/api/admin/logistics/rate-cards/:id/activate` | `{}` |
| POST | `/api/admin/logistics/rate-cards/:id/overrides` | `{originArea,destinationZoneId,feeKobo,reason}` |
| POST | `/api/admin/logistics/route-overrides/:id/deactivate` | `{}` |
| GET | `/api/admin/logistics/shipments?bucket=active\|pending_quotes\|awaiting_pickup\|in_delivery\|verified\|exceptions\|high_value\|all` | – |
| POST | `/api/admin/logistics/orders/:orderId/shipment` | `{providerId}` (idempotent) |
| GET | `/api/admin/logistics/shipments/:id` | – (shipment, quotes, events) |
| POST | `/api/admin/logistics/shipments/:id/parcel` | `{version,declaredValueKobo?,weightGrams?,dimensionsMm?,categories?,originArea?,deliveryMode?}` |
| POST | `…/verify-route` | `{version,originChecked?,destinationChecked?,note?}` |
| POST | `…/quote` | `{version,zoneCode?,adjustmentKobo?,adjustmentReason?}` |
| POST | `…/risk-approval` | `{version,note,providerApprovalReference?,insuranceNote?}` |
| POST | `…/provider-acceptance` | `{version,quoteId,providerReference,declaredValueAccepted:true,windowStart,windowEnd,termsOverrideReason?}` |
| POST | `…/amend-quote` | `{version,reason,totalKobo?,providerCostKobo?}` |
| POST | `…/reassign` | `{version,providerId,reason}` |
| POST | `…/delivery-code` | `{version,code}` → `{matched,attemptsLeft}` (5 tries; wrong tries are recorded) |
| GET | `/api/logistics/orders/:orderId` | customer, own order → `{shipment}` with state, window and the delivery code once a rider is booked |
| POST | `…/transition` | `{version,to,reason?,evidenceUploadIds?,occurredAt?,bookingReference?,riderName?,riderPhone?,riderIdReference?,recipientConfirmation?:"signature"|"code",exceptionApproved?,includesRecipientPhoto?}` |
| GET | `/api/logistics/status` | – → `{enabled}` (no database access; used by the UI) |
| GET | `/api/vendor/logistics/orders/:orderId` | – (own orders only; includes the checklist) |
| GET/POST | `/api/vendor/logistics/pickup-area` | `{area,version?}` |
| POST | `/api/vendor/logistics/shipments/:id/preparation` | `{version,task,note?,serials?,notApplicable?,reason?,weightGrams?,dimensionsMm?,reference?,confirmed?,uploadIds?}` (admins: same body on `/api/admin/logistics/shipments/:id/preparation`) |
| POST | `/api/vendor/logistics/shipments/:id/transition` | `{version,to,reason?}` (`preparing_parcel`, `ready_for_pickup`) |

Evidence IDs are existing `uploads` rows with purpose `proof` (private, sealed, `no-store`).

**Admin control centre (PR 3, no migration).** `/admin/logistics`, linked from the admin sidebar only
while `LOGISTICS_ENABLED` is on. Three tabs: *Shipments* (bucket counts, open a shipment for an order,
list, and a detail panel with every action above, preparation evidence, quotes and the custody
timeline), *Providers & pricing* (activate/deactivate with reason, terms editor that publishes a new
version and labels each term proposed/confirmed/Fendora policy, rate cards and new drafts, zone map,
route prices), and *Performance & margin*. `GET /api/logistics/status` answers before any database
connection is opened.

**Checkout gate, recipients and delivery codes (PR 4, migration 024).** Hooks in
`src/lib/server/logistics-checkout.ts` run inside the existing checkout/payment transactions and
do nothing while `LOGISTICS_ENABLED` is off.
- *Gate* (`LOGISTICS_CHECKOUT_GATE=true`): `auto-quote` first opens a shipment (customer-owned
  order, reserved, delivery saved) and then refuses with `LOGISTICS_QUOTE_PENDING` until the
  shipment is `ready_for_payment`; the order quote's `deliveryKobo` is the accepted shipment quote
  (`pricingSource: logistics_quote`, `logisticsQuoteId`). `accept-quote`, online payment start
  and review-mode payment check the same quote is current (`LOGISTICS_QUOTE_CHANGED`) and unexpired
  (`LOGISTICS_QUOTE_EXPIRED`).
- *Payment verified* (any of the three paths): a pre-payment shipment moves to `paid` (system
  event). If its accepted price was missing or had expired when payment started, the acceptance is
  cleared and an admin records a post-payment quote; the customer's price never changes.
- *Delivery details changed* before payment: destination verification and any provider acceptance
  are cleared and the shipment returns to `awaiting_logistics_quotation`.
- *Recipient plan* (sealed with the delivery details; optional fields): `landmark`, `deliveryMode`
  (`standard` | `scheduled` with `preferredTime` | `surprise`), `contactBeforeArrival`
  (`recipient` | `sender`; surprise forces `sender`), `senderPhone`, `photoConsent`. Admins see it
  in the shipment detail; vendors see only `discreet: true` for surprises.
- *Delivery code*: generated (sealed) when the shipment moves to `rider_assigned`; shown only to
  the ordering customer until confirmed; never returned to admins or vendors. Admins check the code
  the rider reports (`delivery-code`), then verify with `recipientConfirmation: "code"`.
  `includesRecipientPhoto: true` is refused without the sender's recorded consent.
