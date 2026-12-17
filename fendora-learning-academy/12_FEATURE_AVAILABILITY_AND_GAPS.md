# 12 — Feature availability and gaps

Audited commit: `0cd7d51` (17 Dec 2026). The full per-feature table is in `feature-availability-matrix.csv` and `01_COMPLETE_FEATURE_INVENTORY.md`. This file explains **what customers, vendors and admins may be told is available**, what is switched off, what is missing, and what management must confirm.

## 1. How to read the status

| Status in data files | Meaning (brief's class) | May videos present it as available? |
|---|---|---|
| `VERIFIED_LOCAL` (59) | **Implemented, runtime-verified** on a local build of the audited commit with fictional data; enabled in production config. Not re-verified on the live site in this audit. | Yes |
| `LIVE_REPORTED` (2) | **Verified operational** in production by earlier founder-approved live tests (₦300 and ₦5,200 Paystack payments; refund drill 15–16 Dec), recorded in project history. Not repeated in this audit. | Yes |
| `IMPLEMENTED` (22) | **Implemented but not runtime-verified** in this audit (e.g. needs email or Paystack keys); enabled by config. | Yes, with a light check before filming |
| `FLAGGED_OFF` (3) | **Feature-flagged**, off in production. | **No** — "coming soon" at most, and only with founder approval |
| `DISABLED` (2) | **Implemented but disabled** (test-only gates). | No |
| `PARTIAL` (3) | **Partial**: some parts exist. | Only the existing part |
| `PLACEHOLDER` (1) | **Placeholder** UI with no behaviour. | No |
| `NOT_IMPLEMENTED` (8) | **Planned / requested** in the brief or docs; no code. | No |
| `CONFIRM` (2) | **Needs confirmation** (depends on secrets or live data not visible to the audit). | No, until confirmed |
| `IN_REVIEW` (1) | Open PR, not merged (**Planned**). | No |

No feature was found to be **Deprecated** in the current code (older Neon/Netlify/Supabase hosting is retired infrastructure, not a user feature).

Totals: **103 features** (customer 47, vendor 27, admin 25, system 4).

## 2. Switched on, switched off (live check 18 Dec 2026)

Checked read-only on the live site (details in `15_FOUNDER_DECISIONS_AND_LIVE_CHECK.md`).

**Now on in production, but awaiting release for training** (status `IMPLEMENTED`):

| ID | Feature | Live state | Why lessons wait |
|---|---|---|---|
| C31 | Shipment progress + 6-digit recipient delivery code | `LOGISTICS_ENABLED` on; JAM-Forte active (manual booking) | 0 shipments so far; zone mapping 0; terms still "proposed" |
| V11 | Vendor parcel checklist | on | same |
| V12 | Vendor pickup area | on | pickup origins unconfirmed |
| A18 | Logistics control centre | on | same as C31 |
| V16, V17, V18 | Vendor earnings page, payout bank account, accept vendor agreement | ledger on; agreement published | Setup is live; payout itself is off |

**Still off** (status `FLAGGED_OFF`):

| ID | Feature | Switch(es) | What turns it on |
|---|---|---|---|
| C26 | SMS / WhatsApp order updates | `ORDER_MESSAGES_PROVIDER` (Termii or Twilio) + keys | Founder choice of provider; billable |
| A17 | Paying vendors (payouts centre money steps) | `PAYOUTS_ENABLED` off, `arrangementApproved` false, automated transfers off; approver set; four-eyes on; **release window 48 h** | Provider confirmation, founder switch-on, release window set to **24 h** |
| S04 | Logistics data-retention purge | `LOGISTICS_RETENTION_PURGE` + typed "PURGE n" | Legal retention decision |

`LOGISTICS_CHECKOUT_GATE` (whether payment waits for a confirmed logistics quote) is not visible from admin screens: confirm with whoever holds Cloudflare access.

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
| 14 | Payout release window in production is **48 h**; approved policy is **24 h after verified delivery**. | `PAYOUT_RELEASE_HOURS` | Never show 48 h; set to 24 before payout lessons |
| 15 | JAM-Forte terms in the system: payment term **7 days** vs signed **3 calendar days**; operating hours, 5 pm cut-off and incident deadlines not modelled; all terms and the rate card still "proposed". | Logistics providers | Publish terms v2 before logistics lessons |
| 16 | Three live delivery areas ("phase 2/3/4 · kubwa, abuja") have **no price**; customers who pick them cannot get a total. | `/admin/pricing` | Ops fix; videos use the Wuse demo area |
| 17 | Product page wording "Verified listing: reviewed before publication". Founder-approved replacement: **"Listed by an approved Fendora vendor."** | product page | Product improvement recommendation (app not changed by this project) |

## 6. Management confirmations

The founder answered the first round on 18 Dec 2026 (see `15_FOUNDER_DECISIONS_AND_LIVE_CHECK.md`). Still open:

1. `LOGISTICS_CHECKOUT_GATE` state in production.
2. JAM-Forte pickup origins, zone boundaries and API; terms v2 (3-day payment term) and agreed status of the rate card; whether fallback compensation (₦20,000), parcel dimensions and 6-month evidence retention in the system match the agreement.
3. A policy on extra logistics charges (absorbed by Fendora or passed on) before anyone is taught otherwise.
4. Set `PAYOUT_RELEASE_HOURS` to 24 and confirm the provider arrangement before payout lessons are released.
5. Final customer-facing prices (current ones are placeholders) and prices for the three unpriced Kubwa delivery areas.
6. Remotion company licence (1 Creators seat ≈ $25/month), voice talent and music budget.
7. Staff-only hosting choice for administrator videos (see `13_PRODUCTION_RECOMMENDATIONS.md` §8).
8. Rights documents for review-only assets, and the source/licence of the three home hero photos.
