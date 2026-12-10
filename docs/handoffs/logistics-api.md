# Logistics API (PR 1: foundation)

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
| High-value parcels need a provider approval reference and a risk/insurance note | `approveRisk` |
| Restricted categories are blocked | `approveRisk`, risk class |
| Accepted price changes only by amendment (reason; pre-payment → provider re-acceptance; post-payment → provider cost only) | `amendQuote` |
| Dispatch (`rider_assigned`) needs payment, accepted quote for the current provider, preparation, declared value confirmation, cleared risk, booking reference and rider identity | state machine |
| Duplicate provider booking references rejected | `transition`, unique index |
| Rider's "delivered" only reaches `delivered_pending_verification`; verification needs recipient signature evidence or an admin-approved documented exception | state machine |
| Rider name/phone/ID sealed with `OUTBOX_KEY`; vendors never see recipient, price or rider phone | `transition`, `vendorView` |

PR 1 treats "preparation complete" as declared value + weight + dimensions recorded; PR 2 replaces
this with the vendor preparation checklist. OTP confirmation arrives in PR 4.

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
| POST | `…/transition` | `{version,to,reason?,evidenceUploadIds?,occurredAt?,bookingReference?,riderName?,riderPhone?,riderIdReference?,recipientConfirmation?:"signature",exceptionApproved?}` |
| GET | `/api/vendor/logistics/orders/:orderId` | – (own orders only) |
| POST | `/api/vendor/logistics/shipments/:id/transition` | `{version,to,reason?}` (`preparing_parcel`, `ready_for_pickup`) |

Evidence IDs are existing `uploads` rows with purpose `proof` (private, sealed, `no-store`).
