# 12 — Feature availability and gaps

Audited commit: `0cd7d51` (17 Dec 2026). The full per-feature table is in `feature-availability-matrix.csv` and `01_COMPLETE_FEATURE_INVENTORY.md`. This file explains **what customers, vendors and admins may be told is available**, what is switched off, what is missing, and what management must confirm.

## 1. How to read the status

| Status in data files | Meaning (brief's class) | May videos present it as available? |
|---|---|---|
| `VERIFIED_LOCAL` (59) | **Implemented, runtime-verified** on a local build of the audited commit with fictional data; enabled in production config. Not re-verified on the live site in this audit. | Yes |
| `LIVE_REPORTED` (2) | **Verified operational** in production by earlier founder-approved live tests (₦300 and ₦5,200 Paystack payments; refund drill 15–16 Dec), recorded in project history. Not repeated in this audit. | Yes |
| `IMPLEMENTED` (15) | **Implemented but not runtime-verified** in this audit (e.g. needs email or Paystack keys); enabled by config. | Yes, with a light check before filming |
| `FLAGGED_OFF` (7) | **Feature-flagged**, off in production. | **No** — "coming soon" at most, and only with founder approval |
| `DISABLED` (2) | **Implemented but disabled** (test-only gates). | No |
| `PARTIAL` (3) | **Partial**: some parts exist. | Only the existing part |
| `PLACEHOLDER` (1) | **Placeholder** UI with no behaviour. | No |
| `NOT_IMPLEMENTED` (8) | **Planned / requested** in the brief or docs; no code. | No |
| `CONFIRM` (5) | **Needs confirmation** (depends on secrets or live data not visible to the audit). | No, until confirmed |
| `IN_REVIEW` (1) | Open PR, not merged (**Planned**). | No |

No feature was found to be **Deprecated** in the current code (older Neon/Netlify/Supabase hosting is retired infrastructure, not a user feature).

Totals: **103 features** (customer 47, vendor 27, admin 25, system 4).

## 2. Feature-flagged (off in production)

| ID | Feature | Switch(es) | What turns it on |
|---|---|---|---|
| C26 | SMS / WhatsApp order updates | `ORDER_MESSAGES_PROVIDER` (Termii or Twilio) + provider keys | Founder choice of provider; billable |
| C31 | Shipment progress + 6-digit recipient delivery code | `LOGISTICS_ENABLED` (Worker secret, set true 10 Dec for testing) **and** an active provider + rate card; `LOGISTICS_CHECKOUT_GATE` | JAM-Forte contract/API; activate provider in admin |
| V11 | Vendor parcel checklist | `LOGISTICS_ENABLED` | as above |
| V12 | Vendor pickup area | `LOGISTICS_ENABLED` | as above |
| A17 | Vendor payouts centre (paying vendors) | `PAYOUTS_ENABLED`, `PAYOUT_PROVIDER_ARRANGEMENT_APPROVED`, `PAYOUT_APPROVER_IDS` (set 17 Dec), `PAYOUT_FOUR_EYES`, `PAYOUT_RELEASE_HOURS` (48), `PAYOUT_AUTOMATED_TRANSFERS` | Founder + Paystack delayed-settlement confirmation |
| A18 | Logistics control centre | `LOGISTICS_ENABLED`; providers `fendora-own` and `jam-forte` are **inactive**; JAM-Forte has 13 unconfirmed terms and no rate card | Contract terms, then activation |
| S04 | Logistics data-retention purge | `LOGISTICS_RETENTION_PURGE` + typed "PURGE n" | Legal retention decision |

Production note: `LOGISTICS_ENABLED` was set as a Worker **secret** on 10 Dec for live testing (project history). The audit could not read production secrets, so the current value **needs confirmation**. Even if on, shipments cannot be opened while both providers are inactive (`PROVIDER_INACTIVE`, reproduced locally).

## 3. Disabled, partial, placeholder, needs confirmation

| ID | Feature | Status | Detail |
|---|---|---|---|
| C46 | Private review-access gate | Disabled | `/review-access` redirects home when `REVIEW_ACCESS_CODE` is unset |
| A24 | Simulated payment | Disabled | Only with `BETA_REVIEW_MODE`; returns `REVIEW_MODE_REQUIRED` otherwise |
| C42 | Product variations | Partial | `product_variants` table exists but each product has one default variant; no picker. Customers ask via chat |
| V23 | Vendor sees reviews of own products | Partial | API exists (`vendor/reviews`), no vendor screen |
| A25 | Reports and exports | Partial | Payout CSV export and vendor statement CSV exist; no order, customer or revenue exports |
| C07 | Newsletter "Subscribe" | Placeholder | Shows "You’re on the Fendora updates list." but stores nothing |
| C25 | Flutterwave and PayPal | Needs confirmation | Code present; only offered if keys are set and public checkout is on. Not seen configured. |
| C27 | Manual bank-transfer instructions | Needs confirmation | Shown only if `PAYMENT_BANK_NAME/ACCOUNT_NAME/NUMBER` are set |
| V16, V17, V18 | Vendor earnings page, payout bank account, accept vendor agreement | Needs confirmation | The vendor agreement was reported published on 17 Dec (project chat), and vendors can accept it in Settings. Accepting it only works when `PAYOUT_LEDGER_ENABLED` is on, so the earnings ledger is very likely on in production. Paying vendors (`PAYOUTS_ENABLED`) stays off. Confirm the ledger flag, then these three can be taught as available. |
| V25 | Verified tick + vendor Premium plans | In review | Open PR #108, not merged |

## 4. Not implemented (asked for in the brief or implied, but no code)

| ID | Feature |
|---|---|
| C43 | "Find this product for me" request |
| C44 | Location-based browsing / geolocation |
| C45 | Customer account suspension (vendors can be suspended; customers cannot) |
| C47 | Customer-chosen guaranteed delivery date |
| V19 | Vendor-initiated withdrawal / payout request |
| V24 | Vendor reliability score, response-time metrics, warnings |
| A20 | Admin customer list / search / account details |
| A21 | Category management and featured products (categories are a fixed list: flowers, cakes, hampers, personalised-gifts, fashion, home, other) |

Also absent: customer email change, account deletion self-service, cash on delivery, wallets, multi-currency display (all prices NGN), delivery outside Abuja.

## 5. Inconsistencies found

| # | Inconsistency | Where | Impact on videos |
|---|---|---|---|
| 1 | Product page says **"Verified listing: reviewed before publication"**, but vendors self-publish without per-product review (founder decision 1 Dec). | product page component | Don't film/narrate this line until fixed |
| 2 | **"Fendor"** spelling in server error messages ("Fendor must approve this listing…", "Assign a Fendor operator.") | `src/lib/server/*`, `server/src/*` | Visible in error toasts |
| 3 | `AGENTS.md` says offline payment needs admin verification before preparation; Paystack payments are verified automatically. Both paths exist; doc is out of date. | `AGENTS.md` | Narrate both paths correctly |
| 4 | Admin header **search box** does nothing (no handler). | admin layout | Don't show it in admin lessons |
| 5 | Notifications show **raw order UUIDs** and generic "View your order for the latest update" for events without specific text. | notifications | Avoid close-ups |
| 6 | Vendor "Awaiting delivery check" earnings row shows the bank-not-verified reason. | payouts UI | Flagged off anyway |
| 7 | `/vendor/analytics` renders the same dashboard as `/vendor/sales`. | vendor routes | Film only `/vendor/sales` |
| 8 | Quantity: UI maximum 10 per order, API accepts 1–1000. | product page vs API | Say "up to 10" |
| 9 | Vendor reviews API has no screen. | V23 | — |
| 10 | Commercial film arcs fly to **Lagos**; launch delivery area is **Abuja only**. | Remotion `fendora-commercial` | Fix before reuse |
| 11 | Three brand oranges: `#FE5A01`, `#FB4C01`, `#fd7a49`. | logo, film, tokens | Standardise |
| 12 | Logistics vendor checklist and recipient code exist in code but are behind flags; any "track your rider" message would overstate availability. | logistics | Don't promise tracking |
| 13 | `worker_health` row `brevo-controlled-pilot-20261129` is a leftover not written by code (earlier site check). | admin health | Minor |

## 6. Management confirmations required

1. Is `LOGISTICS_ENABLED` still set in production, and should vendor logistics screens appear in training?
2. JAM-Forte: contract terms (13 proposed terms), zone map origin, API availability; who pays extra charges; >₦100,000 parcels.
3. Payouts: when they start; Paystack delayed-settlement arrangement; release window (48 h default). (Vendor agreement already published 17 Dec.)
4. Are Flutterwave/PayPal or manual bank transfer offered to customers? (Videos currently say Paystack only.)
5. Delivery areas and prices to show on screen (Wuse ₦5,000; packaging "No packaging" ₦0, "Gift wrap" ₦2,000 were chosen provisionally).
6. Fix or keep the "reviewed before publication" copy.
7. Brand: master orange, video typeface, narrator voice and music licences, Remotion company licence.
8. Rights for existing film assets (CapCut voice-over, AKAI music, hamper photo, Naturalglim photos).
9. Where admin training videos will be hosted with staff-only access.
10. Languages for subtitles.
11. Should the curriculum include "coming soon" previews for payouts and logistics (lessons B12, B16, C14, C15) or hold them back?
