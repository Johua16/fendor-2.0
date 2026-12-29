# GoCaby ("GoApp") integration: handover (22 Dec 2026)

GoCaby is a second courier inside the existing logistics engine, beside JAM-Forte. **Nothing is
deployed, migration 033 is not applied, and no live call has been made.** Guide:
https://claude.ai/artifact/JjUtyU2NMLeBYpWUcxfevf

## 1. What is where

| Piece | File |
| --- | --- |
| API client, reply parsing, status rules | `apps/web/src/lib/logistics/gocaby.ts` |
| Capabilities and the go-live checklist items | `apps/web/src/lib/logistics/providers.ts` |
| Booking, cancel, webhook, sync, reconciliation (shared with JAM-Forte) | `apps/web/src/lib/server/logistics-api.ts` |
| Ranking rules (pure) | `apps/web/src/lib/logistics/compare.ts` |
| Comparison, choice, combined route, closer vendors | `apps/web/src/lib/server/logistics-compare.ts` |
| Approximate Abuja area centres | `apps/web/src/lib/logistics/areas.ts` |
| Guards against two couriers, live-price quotes | `apps/web/src/lib/server/logistics.ts` |
| Admin screens | `components/admin/courier-choice.tsx`, `logistics-api-panel.tsx` |
| Migration (additive) | `server/db/033-gocaby-provider.sql` |
| Tests | `apps/web/test/gocaby.test.ts` |

Routes are listed at the top of `apps/web/src/lib/server/http-logistics.ts`.

## 2. Rules

- **Several locks before a live booking.** Provider active, bookings unpaused (typing the environment),
  `LOGISTICS_API_BOOKINGS` and `GOCABY_BOOKINGS` both `true`, `GOCABY_ENVIRONMENT` equal to the
  database row, and all five "Before live bookings" items recorded with evidence. A sandbox GoCaby
  cannot be activated while `PUBLIC_CHECKOUT_ENABLED=true`.
- **One courier at a time.** The attempt row is saved before GoCaby is called, and a unique index
  allows one open attempt per shipment. A timeout becomes "outcome unknown" and is never retried.
  Changing courier, or recording a rider under another reference, is refused while a booking is open.
- **Webhooks are hints.** GoCaby does not sign them. A webhook only makes Fendora read the status from
  GoCaby, and that answer is recorded. The status in the webhook body is never used.
- **Missed webhooks recover.** The 5-minute worker rereads active shipments every 10 minutes.
- **A courier status never completes a delivery.** Custody, delivery verification and vendor earnings
  still need Fendora's own evidence, so "DELIVERED" from GoCaby cannot release a payout.
- **Cancelling** works only before a rider is assigned, and counts only once tracking says cancelled.
- **Prices.** Customer quotes use GoCaby's live price for the exact recorded points, at most 30 minutes
  old. Area-centre prices are labelled indicative and cannot be quoted. A booking is refused if the
  price has risen above the accepted cost.
- **Privacy.** The Vendor ID is never returned, logged or stored. GoCaby's PIN is sealed and shown only
  to the paying customer once a rider is recorded. The direction note never mentions a surprise.
- **Combined trips** are compared only; the result always says `bookable: false`. Scheduled booking is
  not offered.

## 3. How couriers are ranked

Couriers with a blocker are excluded: inactive, paused, suspended, restricted category, overweight or
oversize, no price, unfinished live checks, a surprise without confirmed receiver messages, or no
Nigerian number. The rest score on cost (50%), time (20%), delivery record with Fendora (20%, new
couriers start at 80%) and agreed billing (10%). Weights are in `compare.ts`. An admin can pick any
eligible courier; overriding needs a reason, and it is kept in the shipment history.

## 4. What the sandbox showed (22 Dec 2026, made-up data)

| Finding | Effect |
| --- | --- |
| Every route costs ₦1,600 for "1 km, 17 min", even Abuja to Lagos | Sandbox prices and coverage prove nothing |
| Multi-stop estimate works with `stops: [{location:{...}}]`, not the plain form; ₦1,600 per leg | No saving visible in the sandbox |
| Security review points raised privately with the founder (not listed here: this repository is public) | Must be settled with GoCaby before live use |
| New shipments are `paymentMethod: "CASH"` | Riders might ask the recipient for cash |
| `FRAGILE` and `DOCUMENT` are refused (400) though documented | Sent as `OTHERS` with a note |
| Foreign receiver numbers are refused (400) | Cannot serve surprises whose sender is abroad |
| Cancelled shows as `CANCEL`; unknown code gives 400, not 404 | Handled |
| The list leaves some shipments out | Reconciliation looks missing ones up by tracking number |
| Times have no zone (UTC); an undocumented `idempotencyKey` field exists | Read as UTC; not relied on |
| The API gives a driver id, not a name or phone | An admin records the rider by hand |

All test shipments were cancelled.

## 5. Needed from GoCaby (partnerships@gocaby.com)

1. Production Vendor ID (they ask for vendor name, phone, location and webhook address).
2. Written confirmation that Abuja and its satellite towns are covered, with real prices.
3. Billing: how Fendora pays, and that riders never collect cash.
4. Weight, size and declared-value limits; loss and damage compensation; waiting and cancellation fees.
5. What is sent to the receiver's number, and when.
6. Answers to the security points sent privately by the founder.
7. Webhook signing, idempotency keys, rider name and phone in the API.
8. Whether a multi-stop or scheduled shipment can be booked, and how.
9. Why `FRAGILE`, `DOCUMENT` and foreign numbers are refused.

Do not go live before 1, 2, 3, 5 and 6.

## 5a. GoApp update, 23 Dec 2026

From GoApp's engineers (relayed by the founder) and the sandbox:

- **Multi-stop**: estimate and create accept `stops: [{ location, order, finalStop, note, tellNumber }]`.
  Fendora sends each extra vendor pickup in visiting order and the recipient as the final stop.
  Sandbox: a two-pickup create and estimate both returned ₦4,800 (stubbed price); the test shipment
  was cancelled. Used only for combined deliveries (`LOGISTICS_BUNDLES`).
- **Webhook management** (`x-auth-user` + `x-auth-token-key`): `PUT /webhooks`, `POST /webhooks/test`,
  `POST /webhooks/rotate-secret`, `GET /webhooks/deliveries`. The request and reply bodies are not
  documented; Fendora sends `{ url }` and reads a returned secret from `signingSecret`, `secret` or
  `webhookSecret`. If none comes back, copy it from GoApp into `GOCABY_WEBHOOK_SECRET`.
- **Signed deliveries**: headers `X-GoApp-Event`, `X-GoApp-Delivery`, `X-GoApp-Timestamp`,
  `X-GoApp-Signature: v1=<hex HMAC-SHA256 of "<timestamp>.<raw body>">`. Fendora verifies over the raw
  body in constant time, allows five minutes either way, dedupes on the delivery id, stores the event
  before replying (fast, well under 10 s), and still reads the status back from GoCaby. GoApp's test
  event is verified and recorded only.
- Admin > Courier API > GoCaby > *Webhook (signed)*: save the address, optionally rotate the secret,
  send a test and list recent deliveries.
- GoCaby stays **inactive** until the production Vendor ID and token are set and verified.

## 5b. Live account, 28 Dec 2026

- **Live host**: `prod-api.gocaby.com`. The guide's `api.gocaby.com` has no DNS record. The new host is
  the one GoApp's own vendor portal uses; GoCaby has not confirmed it in writing.
- **Vendor ID**: the live estimate accepts Fendora's ID. *Check account* now relies on the estimate,
  because that is the call that validates the ID.
- **Prices**: the live estimate returns distance-based prices for Abuja routes (figures are with the
  founder). It also calls Kubwa to Lagos available by bike, so a price is **not** proof of coverage.
- **Webhook**: added in the GoApp portal, `GOCABY_WEBHOOK_SECRET` set by the founder, portal test
  delivery answered 200. `GOCABY_WEBHOOK_TOKEN` is not needed for signed deliveries.
- **API token**: the portal describes it as an "External Orders" token. It is not needed for shipments
  or for a webhook managed in the portal, so `GOCABY_API_TOKEN` stays unset.
- No live shipment has been created, tracked or cancelled.

## 6. Activation (each step needs founder approval)

1. Merge, take an RDS snapshot, apply 033, then deploy. Apply it **before** deploying: this build's
   evidence purge and courier sync use its columns. No flag changes, so behaviour is unchanged.
2. Agree the terms, then publish them in Providers & pricing (they are placeholders now).
3. Set the Worker secrets `GOCABY_VENDOR_ID` and `GOCABY_API_KEY` (sent as `X-API-Key`, required since
   29 Dec 2026 although the guide does not say so) and `GOCABY_ENVIRONMENT=live`. The webhook is done (5b).
4. `UPDATE logistics_provider_api SET environment='live' WHERE provider_id='gocaby'` (one row).
5. Admin: *Check account*, then record the readiness items with their evidence. An item the founder
   decides to go live without is saved with *Accept the risk for now*. It stays labelled "Not
   confirmed, risk accepted", is audited as `logistics_readiness_risk_accepted`, and never opens
   surprise gifts, which still need a real answer on receiver messages.
6. With the founder's written approval for one test parcel, record that approval under the
   "controlled live test" item with *Accept the risk for now* (bookings stay refused without it). Set `GOCABY_BOOKINGS=true`,
   activate GoCaby and allow bookings by typing `live`.
7. Book one low-value parcel between two Fendora-controlled addresses, then **pause again**. Check
   the price charged, messages received, PIN, webhook and reconciliation. Resume only if all are right.

## 7. Turning it off

Pause new bookings in Providers & pricing (instant; existing parcels are still tracked), or unset
`GOCABY_BOOKINGS`. Roll code back with `wrangler rollback`; leave migration 033 in place.

## 8. Not verified

- Real prices, coverage and rider behaviour: the sandbox does not simulate them.
- A webhook from GoCaby itself: none has been received, so the shape comes from the guide.
- The booking and cancel calls were tried against the sandbox by hand. The finished client was then
  run there for tracking and error handling only; its other calls are tested against recorded shapes.

## 6. Automatic delivery (29 Dec 2026, off by default)

`LOGISTICS_AUTO_DISPATCH=true` turns on `lib/server/logistics-auto.ts`, run by the 5-minute worker:

1. A newly paid order gets its shipment, so the vendor sees the parcel checklist.
2. When the vendor marks the parcel ready, Fendora records both map points, asks GoCaby for its price,
   accepts it and books once.

It books only standard deliveries, between 08:00 and 17:00 in Lagos, up to `LOGISTICS_AUTO_DAILY_LIMIT` a day,
and never above what the customer paid for delivery. It needs the vendor's exact pickup location (Settings).
The recipient's (delivery form) is optional: without it the pin is the middle of the area and the rider is
told to use the written address and call (founder decision, 29 Dec 2026). The customer can also send the recipient a signed link
(`/share-location#<token>`, `recipient-location.ts`): one tap stores the phone's position as that pin. It ends after
14 days, when the recipient's phone, address or area changes, or once a booking may exist. It is not offered for
surprises, and the customer only sees that a location arrived. Everything else goes to an admin with the reason: a missing location, a
higher price, a parcel over the limits, an unclear answer. It never makes a second attempt once a booking
request may have reached GoCaby.

Still done by a person: recording the rider's name and phone, and confirming delivery with the code.

Order to switch on: database snapshot, migration 036, deploy, then the variable. **Apply 036 before deploying**:
the pickup-area form reads a new column. To stop: unset the variable, or pause GoCaby in admin.
