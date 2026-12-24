# 00 — Executive summary

> **Phase two (18 Dec 2026):** the founder answered the open questions and authorised production planning. New files 15–21 and `scripts/` hold the decisions, the live configuration check, the final 48-lesson curriculum with release readiness, full voice-over scripts and storyboards, the motion design system, the VFX/SFX plan, the asset and licence manifest, the Remotion licence assessment and the demo-data bible. Where this summary's phase-one figures differ, files 15–21 win.
>
> **Phase-two headline numbers:** 48 lessons (A 16, B 16, C 16), ≈96 minutes; 40 ready to produce, 2 ready after a live check (A02 email, A08 checkout), 6 awaiting release (A16, B10, B14, C13, C14, C15). Live check: logistics **on** (JAM-Forte active, 0 shipments), earnings ledger **on**, vendor agreement **published**, paying vendors **off**, payout release window **48 h vs approved 24 h**. Remotion: company licence needed (6 people) — 1 Creators seat ≈ **$25/month**; no renders until approved.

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
| Lessons | **48** final (A 16, B 16, C 16; ≈96 min) — replaces the 54-lesson draft |
| Automated tests | 225 / 225 passing |

## Feature status

| Status | Count | Meaning |
|---|---|---|
| Verified (local runtime, enabled in prod config) | 59 | Safe to teach |
| Verified operational in production (earlier live tests) | 2 | Paystack payment; refund recording |
| Implemented, not runtime-verified here | 22 | Includes logistics (C31, V11, V12, A18) and earnings setup (V16–V18), on in production since the 18 Dec check but **awaiting release** for training |
| Feature-flagged off | 3 | Paying vendors (A17), SMS/WhatsApp updates (C26), logistics data purge (S04) |
| Disabled | 2 | Review-access gate, simulated payment |
| Partial | 3 | Product variations, vendor review screen, reports/exports |
| Placeholder | 1 | Newsletter subscribe |
| Needs confirmation | 2 | Flutterwave/PayPal; manual bank-transfer instructions (founder: not to be taught until verified) |
| Planned (open PR) | 1 | Verified tick + vendor Premium (PR #108) |
| Not implemented | 8 | "Find this product for me", geolocation, customer suspension, chosen delivery date, vendor withdrawal requests, vendor reliability score, admin customer list, category management |

## Key findings

1. The **core order loop works end to end** (verified locally across 12 order scenarios) and is well protected: state machine with DB checks, idempotency, two-person rules (`SELF_REVIEW`, `FOUR_EYES`), payment mismatch → financial hold, chat blocks phone numbers.
2. **Only Paystack** is a confirmed customer payment method. Training must not mention other methods until confirmed.
3. **Paying vendors and logistics are built but switched off.** The vendor agreement is published (17 Dec) and earnings are likely being recorded, but no money is paid out yet. Vendor lessons on getting paid (B12) and parcels (B16) and admin lessons C14/C15 must wait.
4. **Copy issues visible on screen** should be fixed before filming: "Verified listing: reviewed before publication" (vendors self-publish), "Fendor" spelling in errors, raw IDs in notifications, a non-working admin search box.
5. **Brand inputs are incomplete**: a single SVG logo, three slightly different oranges, product in Arial vs films in Inter Tight/Instrument Serif; existing film assets include unlicensed music (AKAI, review-only), a CapCut voice-over and vendor photos needing permission; the commercial shows Lagos rather than Abuja.

## Recommended production order

Wave 1 (15 lessons, the first gift delivered seen from all three sides): A01, A02, A05, A06, A07, A08, A09, B01, B02, B05, B07, B08, C01, C04, C05 — see the exact list and filming order in `16_FINAL_CURRICULUM_AND_RELEASE_READINESS.md`. Wave 2: things going wrong and support. Wave 3: growth and reference. Wave 4: awaiting release (payouts, logistics handover).

## Decisions needed from management

First round answered 18 Dec (`15_FOUNDER_DECISIONS_AND_LIVE_CHECK.md`). Remaining items (8) are in `12_FEATURE_AVAILABILITY_AND_GAPS.md` §6: logistics checkout gate, JAM-Forte terms v2 and zone mapping, extra-charge policy, 24 h payout setting, final prices, Remotion/voice/music budget, staff hosting, asset rights.

## Limits of this audit

Production was not accessed; online payment and email were not run end to end here; flagged screens were previewed locally only. See `14_EVIDENCE_AND_SOURCE_REFERENCES.md` §6.
