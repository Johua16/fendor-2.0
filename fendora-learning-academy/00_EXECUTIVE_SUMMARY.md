# 00 — Executive summary

**Fendora Learning Academy: platform audit and instructional knowledge base**
Audited commit `0cd7d51` on `codex/cloudflare-aws-pilot` (17 Dec 2026, merge of PR #109). Read-only audit; nothing in production was touched.

## What Fendora is, as built

A diaspora-to-Nigeria gifting marketplace on Next.js 16 / Cloudflare Workers with a PostgreSQL database. Its defining rule is **confirm before pay**: a customer's request goes to the vendor, who has 60 minutes to confirm stock; stock is then held for 60 minutes while the customer calculates a quote (product − promo + packaging + delivery) and pays with Paystack (NGN). Fendora, not the vendor, coordinates dispatch and delivery, proves delivery, handles cancellations/returns through a review, and records refunds. Launch delivery area: Abuja only.

## Totals

| Measure | Count |
|---|---|
| Features catalogued | **103** — customer 47, vendor 27, admin 25, system 4 |
| Screens (routes) | **58** — public 20, customer 12, vendor 13, admin 13 (all `page.tsx` routes covered) |
| End-to-end workflows | **20** (each with initiator, steps, backend, DB, notifications, success/failure, exceptions) + 23 Mermaid diagrams |
| Order states | 14 (13 used by the app; `draft` unused) |
| Screenshots | **182** (customer 102, vendor 40, admin 40), desktop + phone, fictional data |
| Proposed lessons | **54**: A Customers 18 (≈48 min), B Vendors 18 (≈57 min), C Admins 18 (≈65 min) |
| Automated tests | 225 / 225 passing |

## Feature status

| Status | Count | Meaning |
|---|---|---|
| Verified (local runtime, enabled in prod config) | 59 | Safe to teach |
| Verified operational in production (earlier live tests) | 2 | Paystack payment; refund recording |
| Implemented, not runtime-verified here | 15 | Teach after a light check |
| Feature-flagged off | 7 | Logistics (shipments, parcel checklist, pickup area, control centre, purge), paying vendors (payouts centre), SMS/WhatsApp updates |
| Disabled | 2 | Review-access gate, simulated payment |
| Partial | 3 | Product variations, vendor review screen, reports/exports |
| Placeholder | 1 | Newsletter subscribe |
| Needs confirmation | 5 | Flutterwave/PayPal; manual bank-transfer instructions; vendor earnings page, payout bank account and agreement acceptance (agreement published 17 Dec, so the earnings ledger is likely on) |
| Planned (open PR) | 1 | Verified tick + vendor Premium (PR #108) |
| Not implemented | 8 | "Find this product for me", geolocation, customer suspension, chosen delivery date, vendor withdrawal requests, vendor reliability score, admin customer list, category management |

## Key findings

1. The **core order loop works end to end** (verified locally across 12 order scenarios) and is well protected: state machine with DB checks, idempotency, two-person rules (`SELF_REVIEW`, `FOUR_EYES`), payment mismatch → financial hold, chat blocks phone numbers.
2. **Only Paystack** is a confirmed customer payment method. Training must not mention other methods until confirmed.
3. **Paying vendors and logistics are built but switched off.** The vendor agreement is published (17 Dec) and earnings are likely being recorded, but no money is paid out yet. Vendor lessons on getting paid (B12) and parcels (B16) and admin lessons C14/C15 must wait.
4. **Copy issues visible on screen** should be fixed before filming: "Verified listing: reviewed before publication" (vendors self-publish), "Fendor" spelling in errors, raw IDs in notifications, a non-working admin search box.
5. **Brand inputs are incomplete**: a single SVG logo, three slightly different oranges, product in Arial vs films in Inter Tight/Instrument Serif; existing film assets include unlicensed music (AKAI, review-only), a CapCut voice-over and vendor photos needing permission; the commercial shows Lagos rather than Abuja.

## Recommended production order

Wave 1 (10 lessons, the first delivered gift): A00, A05, A07, A08, A09, B01, B04, B06, B07, C04. Wave 2: troubleshooting and remedies. Wave 3: growth features. Wave 4 (after founder switch-on): payouts and logistics. Details in `13_PRODUCTION_RECOMMENDATIONS.md`.

## Decisions needed from management

See `12_FEATURE_AVAILABILITY_AND_GAPS.md` §6 (11 items), chiefly: payment methods to teach, payouts/logistics timing, the product-page copy, brand master colour and type, music/voice/photo rights, Remotion licence, and staff-only hosting for admin videos.

## Limits of this audit

Production was not accessed; online payment and email were not run end to end here; flagged screens were previewed locally only. See `14_EVIDENCE_AND_SOURCE_REFERENCES.md` §6.
