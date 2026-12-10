# JAM-Forte logistics: pilot readiness report (10 Dec 2026)

**Status: code complete for a controlled pilot, nothing switched on.** Six stacked pull requests
(#84 → #89) add a provider-independent logistics layer beside orders. Every screen and API is
behind `LOGISTICS_ENABLED` (off). Payment waits for a confirmed courier price only with
`LOGISTICS_CHECKOUT_GATE` (off). Evidence purging works only with `LOGISTICS_RETENTION_PURGE`
(off). No migration has been applied, and nothing has been deployed.

## What the pull requests deliver

| PR | Scope | Migration |
| --- | --- | --- |
| #84 | Providers (JAM-Forte and Fendora-owned, manual booking), versioned terms, rate cards with Joshua's zone areas, route prices, shipments with a 17-state custody machine, immutable quotes and amendments, risk classes, provider acceptance | 022 |
| #85 | Vendor pickup area and the 8-step parcel checklist with private photos | 023 |
| #86 | Admin control centre: shipments, providers & pricing, performance | none |
| #87 | Checkout gate, recipient plan (landmark, scheduled or surprise delivery, who the rider calls, photo consent), 6-digit delivery codes | 024 |
| #88 | Extra charges, incidents with three ledgers, provider invoices and reconciliation, margin report | 025 |
| #89 | Evidence retention with legal holds and a confirmed purge, operations runbook, this report | 026 |

## Directive coverage

| Section | Status |
| --- | --- |
| 1 Protect existing systems | Every flag is off by default. With the flags off, checkout, payments and delivery details behave exactly as today (existing suites pass). Payment already taken is never refused. |
| 2 Provider abstraction | Done for manual booking. The adapter interface is ready for a JAM-Forte API when they have one. Providers can be reassigned before dispatch. |
| 3 Pricing engine | Zones, route overrides, percentage margin bands by gift price, VAT mode, quote expiry and versioned rate cards are done. Accepted quotes change only through an amendment. One shipment per order: a multi-vendor cart already makes one order per item. |
| 4 Verify before payment | Done behind the checkout gate: route check, provider acceptance of price, declared value and window. |
| 5 Parcel risk | Declared value on every parcel (defaults to the gift price), ₦100k limit, 25 kg, 20×18×23 in, review and restricted categories. High-value parcels need provider approval and insurance. |
| 6 Vendor preparation | 8 mandatory steps with photos. Readiness must be confirmed after every other step. |
| 7 Chain of custody | 17 states, an insert-only event log, custodian on each step, booking references unique per provider. |
| 8 Proof of delivery | Delivery code or signature. Exceptions need an admin, evidence and a reason. A rider's report alone never verifies delivery. |
| 9 Recipients and surprises | Recipient plan fields. Surprise deliveries call the sender, and the vendor gets a discreet-parcel note. Recipient photos need consent. |
| 10 Extra charges | Waiting and cancellation charges are calculated from the terms. Other charges are quoted. Duplicates are refused. Approval needs evidence and an explicit payer. |
| 11 Incidents and claims | Done. The liability ceiling comes from the terms. Customer refund, provider claim and vendor recovery are kept as separate ledgers. Refunds still go through the existing founder-approved flow. |
| 12 Invoices and reconciliation | Done: due date from the payment terms, line matching, six reconciliation checks, documented override, payment recorded by bank reference. |
| 13 Data protection and retention | Evidence purge after the retention period, with legal holds and blockers. Admin-triggered only, and off by default. See the gaps below. |
| 14 Admin control centre | Five tabs: shipments, providers & pricing, invoices, performance & margin, data retention. |
| 15 Tests, flags, pilot, rollback | 17 logistics tests plus the existing suites. Flags as above. Runbooks: `logistics-rollback.md` (enable and roll back) and `logistics-operations.md` (daily work). |

## Contract terms: confirmed vs proposed

Nothing from the JAM-Forte agreement is confirmed yet. All of these are stored as **proposed**
provider terms, so they can be changed in the admin without a code change:

- declared-value limit ₦100,000
- fallback compensation ₦20,000
- 25 kg and 20×18×23 in
- 15 minutes free waiting, then ₦500 per started 10 minutes
- 50% cancellation charge after dispatch
- returns and extra stops quoted
- payment within 7 days
- evidence kept for 6 months
- zone prices 1A ₦1,700, 1B ₦3,000, 2 ₦4,000, 3 ₦6,000, 4 ₦7,000 (rate card *proposed*)

While these terms are proposed:
- accepting a quote that relies on the liability terms needs a recorded override reason;
- a purge relying on the retention term needs a recorded override reason.

**Fendora policies (ours to set):**
- margin bands: one band at 0% until Joshua sets them;
- prices treated as VAT-inclusive at 7.5%;
- quotes valid for 120 minutes;
- review and restricted categories;
- high-value ceiling ₦300,000 (recommendation below).

## Recommendation: parcels over ₦100,000

Accept parcels up to **₦300,000** declared value, and only when all of these hold:
- JAM-Forte approves the parcel in writing;
- the insurance or self-insurance of the excess above ₦100k is recorded;
- an admin approves the risk review.

Refuse anything above ₦300,000 for now: the vendor delivers it directly, or Fendora uses its own
delivery. Both numbers are settings and can change without code.

## Go / no-go for the pilot

**Before switching anything on:**
- [ ] Joshua reviews and merges #84–#89 in order.
- [ ] Take an RDS snapshot (`fendora-pre-022-…`), then apply migrations 022–026 together.
- [ ] Deploy with all three flags unset; confirm `/api/ready`.
- [ ] Sign the JAM-Forte agreement, and a data-sharing agreement covering recipient names, phones
      and addresses (NDPA 2023).

**Pilot, with `LOGISTICS_ENABLED=true` and the gate still off:**
- [ ] Confirm or edit the terms, mark the rate card, activate JAM-Forte and check the zone map.
- [ ] Vendors set their pickup area.
- [ ] Run 5–10 real Abuja orders end to end: quote, provider acceptance, checklist, booking,
      code, verification.
- [ ] Review charges and incidents.
- [ ] Reconcile JAM-Forte's first invoice.

**Before the checkout gate:**
- [ ] Joshua approves `LOGISTICS_CHECKOUT_GATE=true`.
- [ ] Price confirmations come back within the quote validity time.
- [ ] Confirm customers see the "confirming delivery price" message rather than an error.

## Decisions still needed from Joshua

1. Margin bands: the percentage for each gift-price band.
2. Who pays extra charges by default. Each charge is decided by hand until then.
3. Confirm the ₦300k high-value ceiling.
4. The origin of the zone map. It looks Kubwa-centred; vendors elsewhere may need route prices.
5. JAM-Forte's booking channel and the proof we keep: a WhatsApp export or screenshots.
6. The retention period, and when purging may be switched on.

## Known gaps and risks

- **No SMS or WhatsApp.** Texting is paused, so the delivery code is only on the customer's
  order page. The customer passes it to the recipient.
- **Recipient details** live in the existing order delivery record. Logistics retention purges
  photos, rider details and codes, but not order addresses. Order data retention needs its own
  decision.
- **Cancelled or expired orders.** Their shipments are not cancelled automatically. An admin
  cancels them; they show in the *Active* list.
- **Hosting cost.** The admin pages make a few extra queries per view, and checkout with the gate
  on adds about 3 queries. That is small against the Hyperdrive free limit, but the Workers Free
  10 ms CPU limit remains a risk at peak (see the Dec 6 incident).
- **Live rehearsal.** Screens were checked on a local copy with seeded test data only. No live
  logistics, payment or delivery test has been done.
