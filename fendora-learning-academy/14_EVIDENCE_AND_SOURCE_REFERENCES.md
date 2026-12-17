# 14 — Evidence and source references

## 1. What was audited

| Item | Value |
|---|---|
| Repository | `Johua16/fendor-2.0` |
| Branch | `codex/cloudflare-aws-pilot` (release/pilot branch; `main` is behind it) |
| Commit | `0cd7d518853473b3d04f5c85bcd7e2c773441f7c` — 17 Dec 2026 19:55 +01:00, merge of PR #109 |
| Not included | Open, unmerged PRs #108 (verified tick + Premium plans), #79, #54, #45, #44, #42, #41, #40 |
| Audit date | 17–18 Dec 2026 (UTC) |
| Production | `fendoraworld.com` / `www` on Cloudflare Worker `fendora-pilot`. **Not accessed by this audit** (the sandbox cannot reach it, and the brief forbids changes). Production facts come from `wrangler.jsonc`, release docs and the project's recorded history, and are labelled as such. |

## 2. Methods

1. **Static reading** of docs (`AGENTS.md`, `docs/architecture.md`, `docs/product-decisions.md`, `docs/handoffs/api-contracts.md`, `docs/releases/*`, `docs/runbooks/*`), every `page.tsx`, the API dispatchers and domain modules listed below, and all 30 migrations.
2. **Automated tests:** `npm test` in `apps/web` → **225 passed, 0 failed** (95 s), against a local Postgres 16. (Run once, with the local-only database pool change described in §6.)
3. **Local runtime verification:** `next dev` on `localhost:3000` against a fresh local database migrated with all 30 migrations, seeded with **fictional** data only. Flags: `PUBLIC_CHECKOUT_ENABLED=false`, `LOGISTICS_ENABLED=true`, `PAYOUT_LEDGER_ENABLED=true` (to preview flagged screens). Payments used the **manual bank-receipt path** (admin records and verifies a fictional receipt); no Paystack call was made.
4. **Screenshots:** Playwright (Chromium) at 1440×900 desktop and 390×844 phone, light theme, for every screen; plus interactive states (drawers, tabs, forms).
5. **Founder's Mac:** a read-only listing of `/Users/mac/Claude Code/Remotion setup from scratch` for brand/motion assets (listing truncated at 2,000 entries). Nothing was copied or changed.

## 2b. Live read-only check (18 Dec 2026)

After the founder's go-ahead, production configuration was read through the founder's signed-in admin session in Chrome using GET requests only (`/api/logistics/status`, `/api/admin/payouts/overview`, `/api/admin/logistics/providers`, `…/zone-areas`, `/api/admin/logistics/shipments`, `/api/admin/activity`, `/api/health`, `/api/ready`) and by reading `/admin/pricing`. Nothing was changed. Results: `15_FOUNDER_DECISIONS_AND_LIVE_CHECK.md` Part 1. Money balances and personal data seen in responses are not recorded.

## 3. Runtime scenarios exercised (local, fictional)

12 orders driven through the real API: delivered · out for delivery · ready for dispatch · preparing · confirmed · awaiting payment · reserved with quote · checking availability · unavailable (vendor declined) · cancelled (customer, before payment) · confirmed with a cancellation request · delivery failed. Also: vendor application (submitted, approved, not started), product create/publish/pause, review after delivery, wishlist, buyer–vendor chat with vendor reply, support case, promo code `BLOOM10`, scheduled flash sale, vendor bank-account submission, notifications produced (81 events → 181 notifications), admin delivery verification with the **four-eyes rule** (same admin refused with `FOUR_EYES`; second admin succeeded; earning moved to `payout_on_hold`), opening a logistics shipment (refused `PROVIDER_INACTIVE`, as expected with inactive providers).

**Not exercised at runtime** (documented from code and tests only): Paystack checkout/callback/webhook (no keys; no live charges allowed), real email delivery, the `returned` and `refunded` transitions, remedy approval and refund recording, payout approval and transfer, logistics shipment lifecycle, restock alerts, the `/support/[id]` detail screen screenshot, the payouts "Bank accounts" tab screenshot.

## 4. Source map

**App routes** — 58 `page.tsx` files under `apps/web/src/app/` (public 20, customer 12, vendor 13, admin 13 in `screen-inventory.json`). **Cross-check:** all 58 routes map one-to-one to a screen entry (S-xxx); no screen lacks a route.

**API** — catch-all `apps/web/src/app/api/[...path]/route.ts` → `src/lib/server/http-identity.ts`, which handles identity routes and dispatches to `http-catalogue`, `http-orders`, `http-operations`, `http-chat`, `http-reviews`, `http-wishlist`, `http-logistics`, `http-payouts` (input rules in `http-input.ts`). Dedicated routes: `api/health`, `api/ready`, `api/internal/operations-worker`, `api/internal/ops-status`, `api/payments/callback/[provider]`, `api/payments/webhooks/[provider]`, `api/payments/transfer-approval/paystack`, `api/email/webhooks/brevo`, `review-access`. **Cross-check:** every endpoint family is attached to at least one feature in `feature-inventory.json` (`api` field). One endpoint has no screen: `GET /api/vendor/reviews` (feature V23, Partial).

**Domain modules** (`apps/web/src/lib/server/`): orders/checkout `orders.ts`, `checkout.ts`, `fulfilment.ts`, `remedies.ts`, `refunds.ts`, `reconciliation.ts`; payments `online-payments.ts`, `payment-providers.ts`; catalogue `catalogue.ts`, `stores.ts`, `vendor-profile.ts`, `vendor-store-status.ts`, `uploads.ts`, `webp-sanitizer.ts`; people `identity.ts`, `security.ts`, `support.ts`, `policy-acceptance.ts`; engagement `chat.ts`, `reviews.ts`, `wishlist.ts`, `promotions.ts`, `notifications.ts`, `order-messages.ts`, `mail*.ts`, `email-provider.ts`, `brevo-webhook.ts`; money to vendors `commission.ts`, `payout-ledger.ts`, `payouts.ts`, `payout-providers.ts`, `vendor-sales.ts`; logistics `logistics*.ts` + `src/lib/logistics/{states,pricing,providers,terms,risk,preparation,charges,reconcile,errors}.ts`; operations `worker.ts`, `activity.ts`, `ops-status.ts`, `config.ts`, `migrations.ts`. Core state machine: `server/src/order.ts`.

**Migrations** (`server/db/`): 001 foundation · 002 identity · 003 catalogue · 004 order requests · 005 quotes/payments · 006 refunds · 007 operations · 008 onboarding · 009 online payments · 010 standard pricing · 011 delivery scheduling · 012 payment safety · 013 email monitoring · 014 store branding · 015 wishlists/restock · 016 reviews · 017 order tracking messages · 018 promotions · 019 chat · 020 product gallery · 021 store story · 022–026 logistics · 027 vendor payouts · 028 policy acceptances · 029 vendor open/closed · 030 commission schedule v2.

**Tests** (`apps/web/test/`, 44 test files) used as evidence: `orders`, `checkout`, `online-payments`, `refunds`, `reconciliation`, `payment-display`, `standard-pricing`, `catalogue`, `stores`, `vendor-store-status`, `vendor-sales`, `identity`, `auth-client`, `onboarding-client`, `chat`, `reviews`, `wishlist`, `promotions`, `policies`, `payouts`, `logistics`, `order-tracking-messages`, `live-updates`, `activity`, `ops-status`, `seo`, `installable-app`, `review-access`, `brevo-email`, `mail-recipient-guard`, and client tests.

**Configuration:** `apps/web/wrangler.jsonc` (production vars: `PUBLIC_CHECKOUT_ENABLED=true`, `ALLOW_SANDBOX_PAYMENTS=false`, `RESERVATION_MINUTES=60`, `VENDOR_RESPONSE_MINUTES=60`, cron `*/5 * * * *`; preview `PUBLIC_CHECKOUT_ENABLED=false`); `docs/environment-variables.md` (names only).

**Per-item evidence:** each feature in `feature-inventory.json` lists `routes`, `api`, `code`, `tests`; each screen in `screen-inventory.json` lists API calls and screenshot files; each workflow step in `workflow-inventory.json` lists screen, backend call, DB change and notifications.

## 5. Tools shipped with this folder

- `tools/generator/` — `build.py` and `data_*.py` regenerate the JSON, CSV and the generated markdown files (01, 05, 06, 10). They expect to run from a folder containing the `data_*.py` files; adjust the two paths at the top of `build.py`.
- `tools/demo-data/` — the Node scripts used to create fictional images, accounts, catalogue and orders and to take screenshots. They talk to a **local** `next dev` server only. Credentials come from environment variables (`DEMO_PASSWORD`, `DEMO_DATABASE_URL`); none are stored. Paths inside are the audit sandbox's and need adjusting. Never point them at production.

## 6. Limitations (read before relying on this audit)

1. **Production was not inspected.** Availability claims for production rely on `wrangler.jsonc`, release docs and project history (e.g. ₦300 and ₦5,200 live Paystack tests, refund drill), not on fresh checks. Worker secrets (e.g. whether `LOGISTICS_ENABLED` is still set) could not be read.
2. **Online payment** was not run end to end in this audit; it is covered by `online-payments.test.ts` and earlier live tests.
3. **Email** was not delivered; only notification records were produced.
4. To make local `next dev` work, the shared database pool cache in `src/lib/server/database.ts` was disabled **locally**. This change was reverted and is not part of this branch. The 225/225 test run used that local change; it does not affect test logic but is noted for completeness.
5. Screens were captured in the **light theme** only; dark theme exists but was not photographed.
6. Phone screenshots were taken at a 390 px viewport in desktop Chromium, not on a real device.
7. Some flagged screens were previewed locally with flags turned on; they are **not** available in production.
8. The Remotion folder listing was truncated; asset rights statements come from notes in those projects and need the founder's confirmation.
9. Feature counting is a judgement: features are grouped at the level a lesson would teach, so totals are indicative, not a code metric.

## 7. Safety statement

- No production code, data, accounts, flags or deployed services were changed. Work is on branch `claude/project-thread-sctdx9` as documentation only (`fendora-learning-academy/`).
- No payments, refunds or emails were sent.
- All people, stores, products, orders and images in screenshots and data files are **fictional** (`@demo.fendora.test`). No real customer or vendor information, password, token, key or connection string is included.
- Administrator material (04, C-programme, admin screenshots) is internal and should be shared with authorised staff only.
