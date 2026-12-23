# JAM-Forte API integration (logistics Phase 1)

Status, 18 Dec 2026: built and tested locally against **mocked** provider replies. It has never called the real JAM-Forte API: no credentials have been supplied yet, and nothing is deployed. Every production switch is off.

## 1. Repository audit (what already existed)

- **Logistics engine (PRs 84–89, migrations 022–026, live since 10 Dec with `LOGISTICS_ENABLED=true` for testing):**
  - Provider registry, versioned terms and rate cards.
  - A 17-state custody machine.
  - Verify-before-payment quotes.
  - An 8-task vendor parcel checklist with photo evidence.
  - Recipient and surprise plan, sealed with `OUTBOX_KEY`.
  - A 6-digit delivery code.
  - Charges, incidents, provider invoices and reconciliation.
  - Retention.
  - The admin control centre at `/admin/logistics`.
  - Booking was **manual only**. `providers.ts` had an adapter interface, but `adapterFor('api')` refused.
- **Reused unchanged:**
  - Checkout, Paystack, orders, payouts, notifications and auth.
  - The Cloudflare Worker, Hyperdrive and AWS RDS.
  - The webhook pattern: store first, process in `after()`, as the Paystack route does.
- **Conflicts found: none.** API booking is a separate path. It reuses the manual custody steps after booking: rider identity, pickup evidence, delivery code and admin verification.

## 2. What the JAM-Forte docs establish

These are the docs as read on 18 Dec. The snapshot summary is in `docs/handoffs/jamforte-partner-docs-2026-12-18.md`.

| Area | Documented | Gap (not assumed) |
|---|---|---|
| Auth | `x-api-key` header; Bearer JWT for the dashboard; the `POST /v1/orders` example puts `apiKey` and `merchantId` in the **body** | Which one the order endpoint really needs. The client sends **both**. |
| Pricing model | `GET /v1/partner/pricing`, with sample fields | Units are assumed to be **naira**, as in the sample (`baseFee: 1200`). |
| Quote | `POST /v1/orders/delivery-fee/quote`: "coordinates and item weights" | **No request or response schema.** The body mirrors the order fields. Only a `deliveryFee` reply is accepted; anything else is `PROVIDER_RESPONSE_UNRECOGNISED`. |
| Create order | `POST /v1/orders` request example | **No response schema.** The client reads `id`/`orderId`, `trackingNumber` and `paymentStatus` (names from the Socket.IO samples). Anything else is "outcome unknown". |
| Billing | PREPAID wallet and pickup-and-hold; POSTPAID invoices OPEN, DUE, OVERDUE, with `dispatchSuspended` | Wallet balance field name. `balance` or `availableBalance` is read. |
| Notifications | `GET/PATCH /v1/partner/settings/notifications` | — |
| Webhooks | `X-Jamforte-Signature` = HMAC-SHA256 of the raw body; 7 event names | **No payload schema, no timestamp or replay header, no hex/base64 statement.** Both encodings are accepted. |
| Tracking | Socket.IO `/partner-tracking` | — |
| Not documented | order lookup, cancellation, status values, idempotency keys, delivery photos or signature, sandbox host, rate limits, webhook retry policy | All handled by Fendora's manual workflow |

## 3. Architecture

- **`src/lib/logistics/providers.ts`:** `PROVIDER_ADAPTERS` capability flags. JAM-Forte is quote, booking, signed webhooks, Socket.IO and prepaid/postpaid billing. GoCaby and GIG have every capability false (no API docs yet). Capabilities that are false use the manual flow.
- **`src/lib/logistics/jamforte.ts`:** the HTTP client (injected `fetch`, timeout, no retries), URL joining (never `/v1/v1`), error mapping, redaction, documented request bodies, tolerant parsers, and webhook signature check and parse.
- **`src/lib/server/logistics-api.ts`:** the service:
  - Account check (pricing, billing, notifications, wallet), stored as a redacted snapshot.
  - Kill switch.
  - Route coordinates.
  - Live fee check.
  - Booking.
  - Resolving bookings whose outcome is unknown.
  - Webhook storage and processing.
  - Exception queue.
- **Migration `031-logistics-provider-api.sql`:** add-only.
  - `logistics_provider_api`: adapter, environment, kill switch and last check. JAM-Forte is seeded **sandbox and paused**.
  - Shipment columns: provider order id, tracking number, provider status and payment status, pickup and delivery points.
  - `shipment_api_bookings`: one open attempt per shipment, enforced by a unique index.
  - `logistics_webhook_events`: sealed body, dedupe key, outcome.
- **Routes:**
  - Listed in `http-logistics.ts`.
  - Webhook: `POST /api/logistics/webhooks/jamforte` (`src/app/api/logistics/webhooks/[provider]/route.ts`). It returns 404 while `LOGISTICS_ENABLED` is off.
- **Admin UI:**
  - The provider card shows an "API integration" section: credentials present, the bookings switch, the pause/allow switch, "Check account", billing and dispatch state, recipient SMS/email settings, and webhook counts.
  - The shipment panel has a "Courier API" section: coordinates, "Check live provider fee", "Book with courier API", the unknown-outcome resolution form, booking attempts and provider updates.

### Booking rules (`book`)

1. `LOGISTICS_API_BOOKINGS=true`, the provider row is unpaused, and the adapter can book.
2. The shipment is `ready_for_pickup`. That means stock was confirmed, payment verified and the vendor checklist completed. The state machine already enforced all three.
3. There is an accepted quote for this provider, the declared value is confirmed, and risk is cleared.
4. There is no booking yet and no unresolved attempt.
5. Coordinates and weight are recorded, and the recipient name, address and a phone number are present.
6. A **fresh** account check passes: billing mode known, dispatch not suspended. For PREPAID, the wallet balance must cover the fee. Otherwise the parcel would be picked up and held.
7. For a surprise, recipient SMS must be off and recipient email must not be on.
8. A **fresh** provider fee is not above the accepted provider cost. Otherwise `QUOTE_CHANGED`: amend the quote first.
9. Only then is `POST /v1/orders` sent, **once**.

### Duplicate protection

There are no documented idempotency keys. So an attempt row is committed **before** the call. A unique index allows one pending, uncertain or confirmed attempt per shipment.

- A timeout, network error, 5xx or unreadable reply makes the attempt **uncertain**. Nothing retries it, and new attempts are refused (`BOOKING_UNRESOLVED`) until an admin checks JAM-Forte's dashboard.
- The parcel is named `Fendora parcel FSH-XXXXXXXX`, so it can be found there.
- The admin then records "It was created" (with the order id or tracking number) or "It was not created". Only the second allows a new attempt.
- A webhook for an unknown order that mentions the reference of an uncertain shipment is flagged as a possible match. It is never applied automatically.
- Providers are never switched automatically.

### Webhooks

- The signature is verified on the raw body (constant-time).
- Events are stored once: the dedupe key is the event id, or else the SHA-256 of the body. The body is sealed.
- Processing happens after the reply.
- Processing records the provider's status and payment status on the shipment, and nothing else:
  - It **never** moves Fendora's custody state, which still needs evidence and an admin.
  - It **never** notifies customers or recipients, so a surprise is never revealed early.
  - Events older than the last applied one are ignored.
  - A provider delivery is never reversed.
- `billing.invoice_overdue` marks dispatch suspended.
- `billing.invoice_due` is recorded for the Invoices tab.
- Nothing pays, tops up or settles anything.

### Live GPS (not built, on purpose)

Socket.IO needs a long-lived upstream connection. Workers serve requests and cannot hold one open reliably, and the Free plan has a 10 ms CPU limit. Webhooks are the source of truth for now. Customers see Fendora's own tracker, which degrades gracefully: there is no map, only the step list.

The compatible design for later:

- One Durable Object (`TrackingRelay`) holds the Socket.IO client with the partner key.
- It subscribes per tracking number while a shipment is between rider-assigned and delivered.
- It keeps only the last location per order.
- It serves `GET /api/logistics/orders/:id/location` to that order's customer, rate-limited, coarse and time-limited.

This needs the Workers Paid plan ($5/month) and founder approval.

## 4. Tests

`node --test test/logistics-api.test.ts`: 10 tests. All provider replies are **mocks**. They show Fendora's handling, not JAM-Forte's real behaviour.

The tests cover:
- URL joining and the environment key choice
- the documented order body (no recipient email)
- redaction
- error mapping (401, 400 insufficient balance, 403, 5xx, timeout, unreachable)
- webhook HMAC
- a full sandbox booking, plus the second-attempt refusal
- the kill switch
- timeouts leaving an uncertain attempt and the resolve flow
- suspended dispatch, low prepaid wallet, a changed fee, a bad key, unrecognised and 5xx quote replies, and provider rejection
- the surprise-notification guard, with the rider calling the sender
- webhook dedupe, stale and out-of-order events, delivered never reversing, and billing suspension
- sealed bodies
- admin-only routes

Regression runs: `logistics.test.ts`, `checkout`, `online-payments` and `orders` all pass (56 tests in total). `tsc` is clean and `build:cloudflare` passes.

## 5. Sandbox instructions (once JAM-Forte sends test credentials)

1. Snapshot RDS, then apply migration 031 (add-only).
2. Set the Worker secrets `JAMFORTE_TEST_API_KEY`, `JAMFORTE_MERCHANT_ID` and `JAMFORTE_WEBHOOK_SECRET`, and the var `JAMFORTE_ENVIRONMENT=sandbox`.
3. Give JAM-Forte the webhook URL `https://fendoraworld.com/api/logistics/webhooks/jamforte`.
4. In /admin/logistics, go to Providers & pricing, then JAM-Forte, then "Check account". Confirm the billing mode, that dispatch is not suspended, and that recipient SMS and email are **off**.
5. Ask JAM-Forte for the missing schemas below. Compare one real quote reply and one real order reply with the parsers in `jamforte.ts`, and adjust the parsers if the field names differ.
6. With founder approval, set `LOGISTICS_API_BOOKINGS=true`, type `sandbox` to allow bookings, and book one TEST shipment. Then pause again.

## 5a. Sandbox results, 19 Dec 2026

Run from the build container against `https://dev.jamfortelogistics.com/v1` with the test key:

- `GET /partner/pricing`: works. Merchant "Fendora-dev"; no custom pricing (inherited default: base ₦1,000, ₦250/km). Billing POSTPAID, WEEKLY, 3 grace days, dispatch not suspended.
- `GET /partner/notifications`: receiver email ON, sender email ON, receiver SMS OFF. Fendora never sends a recipient email, so receiver email reaches nobody; ask JAM-Forte to turn it off anyway.
- `GET /partner/billing`: works (no invoices).
- `POST /partner/quote` Kubwa to Wuse 2, 2 kg: HTTP 201, distance 25.4 km, `totalDeliveryFee` ₦7,095 (distance pricing). The contract Zone 2 rate is ₦4,000, so every booking is refused with QUOTE_CHANGED until JAM-Forte loads the contract rates on the account.
- `POST /orders`: one TEST order created (tracking TRK-1797678478368-5023, recipient "TEST Fendora sandbox - do not dispatch"). Undocumented requirements found: `merchantName` and `merchantPhone` (pickup contact) are required; `paymentType` accepts only PREPAID or COD. The reply includes `pickupPin`, `deliveryPin` and proof photo fields; these are redacted from stored excerpts.
- Webhooks: not tested (no webhook secret yet).

## 5b. JAM-Forte update, 19 Dec 2026 (afternoon)

- **Webhooks.** Registered from admin (Providers & pricing, JAM-Forte, "Register webhook"). Fendora generates the signing secret, sends it with `PUT /v1/partner/webhook` (the docs allow passing `webhookSecret`), and stores it sealed with OUTBOX_KEY in `logistics_provider_api.webhook_secret_sealed`. Nobody handles the secret by hand. A `JAMFORTE_WEBHOOK_SECRET` Worker secret, if set, takes precedence and blocks re-registration.
- **Signature check.** `t=<unix>,v1=<hex>` over `<t>.<raw body>`, constant-time, refused outside a 5-minute window (replay protection). Dedupe on the event `id`.
- **Events.** `order.delivered` and `order.delivery_pin_verified` (or status DELIVERED) record the provider's delivery; CANCELLED, FAILED and RETURNED are flagged for an admin (also listed in `GET api-exceptions` under `courier`). Custody state never moves from a webhook.
- **Without webhooks.** "Check status with courier" on a booked shipment reads `GET /v1/partner/orders/:id` and records the status. "Search provider orders" on an uncertain attempt lists `GET /v1/partner/orders` and matches our FSH reference in the item name.
- **Wallet.** `GET /v1/partner/wallet` (`availableBalance`), used only for PREPAID accounts.

## 5c. Final integration, 23 Dec 2026 (live onboarding complete)

Checked against the partner docs (dev.jamfortelogistics.com/partner-docs) and the sandbox on 23 Dec:

- **Cancel**: `POST /v1/partner/orders/:id/cancel` with `x-api-key`; allowed while the order is
  `CREATED`, `CONFIRMED`, `ASSIGNED`, `ACCEPTED` or `IN_FULFILLMENT`; the reply is the order with
  `status: CANCELLED`. Fendora reads the order first, refuses other statuses without calling, and
  frees the booking only after the reply or a read-back says `CANCELLED`. No answer leaves the booking
  standing (shown as "unconfirmed"). Tried once in the sandbox on a test order (HTTP 200, CANCELLED).
- **Billing**: `GET /v1/partner/billing` returns the billing profile, unpaid prepaid orders and
  `invoices[]` (amounts in naira). Orders carry `deliveryFee` and `settlementInvoiceId`.
  Admin > Courier API > *Check courier invoices* compares each invoice with the order list and
  Fendora's bookings (total, count, orders booked outside Fendora, fee differences, cancelled but
  still booked, OVERDUE, PAID but not recorded). *Record closed invoices* copies non-OPEN invoices
  into Invoices once, with their lines, for the usual approve/pay workflow. Fendora **never** calls
  the settle endpoint; paying stays a manual, approved step.
- **Sync**: the 5-minute operations worker re-reads active JAM-Forte bookings every 10 minutes, so
  statuses arrive even when a webhook is lost.
- **Live activation** (founder approval for each step):
  1. Deploy this release (migration 035 first, after a snapshot).
  2. Joshua sets `JAMFORTE_API_KEY` (live key) and, if it differs, the live `JAMFORTE_MERCHANT_ID`
     as Worker secrets, and `JAMFORTE_ENVIRONMENT=live`.
  3. `UPDATE logistics_provider_api SET environment='live' WHERE provider_id='jam-forte'` (one row).
  4. Admin: *Check account*, then *Register webhook* again (the live account has its own webhook).
  5. One controlled live booking only with written approval: it is a real, invoiced delivery.
  Until step 2 the live environment makes no API call at all (live never falls back to the test key).

## 6. Missing documentation and credentials checklist

- [x] Test API key (received 19 Dec, kept out of the repo). Still needed: live API key, webhook secret. Merchant id read from the sandbox pricing reply.
- [x] Sandbox host: separate, `https://dev.jamfortelogistics.com/v1` (live is `api.`)
- [x] Quote reply: `totalDeliveryFee` in naira (seen in sandbox). Expiry still unknown.
- [x] Order-create reply: `id`, `trackingNumber`, `status`, `paymentStatus` (seen in sandbox)
- [x] Order lookup with the API key: JAM-Forte enabled `GET /v1/partner/orders`, `/v1/partner/orders/:id`, `/:id/track` on 19 Dec (tested in sandbox)
- [x] Wallet balance with the API key: `GET /v1/partner/wallet` (tested in sandbox)
- [x] Webhook format (19 Dec docs): `x-jamforte-signature: t=<unix>,v1=<hex HMAC-SHA256 of "t.raw_body">`; payload `{id, event, occurredAt, merchantId, data:{orderId, trackingNumber, status, merchantStatus, ...}}`
- [ ] Contract zone rates loaded on the account (JAM-Forte says still being finalised)
- [ ] Order status values and their meaning
- [ ] Webhook payload schema, event id, timestamp, retry policy, signature encoding (hex or base64)
- [ ] Order lookup endpoint (to reconcile unknown outcomes), cancellation endpoint
- [ ] Idempotency support, or confirmation there is none
- [ ] Proof of delivery: photos, signature, OTP via the API?
- [ ] Rate limits
- [ ] PREPAID or POSTPAID for Fendora (Fendora prefers postpaid), settlement cycle, grace days. The contract says daily invoices payable in 3 days, while the API offers WEEKLY, MONTHLY or CUSTOM_DAYS: align them.
- [ ] Approved pickup origins and definitive zone boundaries (still unconfirmed)
- [x] GoCaby API documents (see `gocaby-integration.md`)
- [ ] GIG API documents

## 7. Security assessment

- Keys are only in Worker secrets and only read server-side (`jamforte.ts`). Nothing goes into `NEXT_PUBLIC_*` or the client bundle.
- Admin responses report only "credentials configured: yes/no".
- Stored excerpts and account snapshots go through `redact()`, which removes credentials and personal fields. Tests assert the key never appears in stored rows.
- Webhook bodies (which may hold recipient details) are sealed with `OUTBOX_KEY`.
- Webhooks get an HMAC check before anything is stored, a 256 KB cap, dedupe, and are processed off the request path.
- Sandbox and live are separated two ways. The environment env var and the database row must match, and a live config never falls back to the test key.
- Every admin action needs an admin session, and `POST` requests pass the existing origin check. The webhook route is outside `/api/[...path]`, so it is signature-checked only.
- No automatic money movement: no wallet top-ups, no invoice settlement, no `POST .../pay`.
- Residual risks:
  - The signature has no timestamp, so dedupe is the only replay defence.
  - The parsers rely on guessed field names until JAM-Forte confirms them.

## 8. Production activation and rollback checklist

Activation (each step needs founder approval):
1. Merge the PR, snapshot RDS, apply 031, deploy. Flags stay unset, so behaviour is unchanged.
2. Set the sandbox secrets and run section 5.
3. Confirm the parsers against real replies, and record the evidence here.
4. Set the live secrets with `JAMFORTE_ENVIRONMENT=live`. Set `UPDATE logistics_provider_api SET environment='live'` (a single-row update, with founder approval).
5. Set `LOGISTICS_API_BOOKINGS=true`. Allow bookings by typing `live`. Book one low-value parcel.

Rollback:
- Pause new bookings (admin switch), or unset `LOGISTICS_API_BOOKINGS`. This is instant, and webhooks keep tracking existing parcels.
- Unset `LOGISTICS_ENABLED` to hide everything. Webhooks then return 404, and JAM-Forte retries them per its own policy.
- The code rolls back via `wrangler rollback`. Migration 031 is add-only and safe to leave in place.
