# Environment variables

Values are never committed. "Var" = non-secret `vars` in `apps/web/wrangler.jsonc`.
"Secret" = `wrangler secret put <NAME> --config apps/web/wrangler.jsonc`.
"GH" = GitHub Actions repository secret.

## Core

| Name | Where | Purpose / rule |
| --- | --- | --- |
| `APP_ORIGIN` | Secret or var per environment | Canonical HTTPS origin, no path. Pilot: the workers.dev pilot origin. Production: `https://fendoraworld.com` (apex, not www). Drives email links, Paystack callback, sitemap/robots/metadata, Origin check. |
| `DATABASE_PROVIDER` | Var | `cloudflare_hyperdrive` on Workers (fails closed without the binding). |
| `DATABASE_URL` | Local/CI only | Admin/migration connection; never on the Worker. |
| `DATABASE_SSL_CA_BASE64` | Local/CI | Base64 PEM CA to enforce verified TLS. |
| `OUTBOX_KEY` | Secret | 64 hex chars. Seals outbox payloads and private details. Must be the same key that sealed existing rows. Back it up offline; losing it makes sealed rows unrecoverable. |
| `CRON_SECRET` | Secret | ≥32 chars; bearer for `/api/internal/operations-worker`. |
| `MONITOR_TOKEN` | Secret + GH | ≥32 chars; bearer for `/api/internal/ops-status`. Absent = endpoint closed. |
| `RESERVATION_MINUTES`, `VENDOR_RESPONSE_MINUTES` | Var | 1–1440; readiness fails otherwise. |
| `NODE_ENV` | Build | `production` enables HSTS and HTTPS-only origin checks. |

## Payments

| Name | Where | Rule |
| --- | --- | --- |
| `PUBLIC_CHECKOUT_ENABLED` | Var | **`false`** until founder approval. |
| `LOGISTICS_ENABLED` | Var | **`false`/unset** by default. `true` exposes the logistics admin/vendor APIs (`/api/admin/logistics/*`, `/api/vendor/logistics/*`). Needs migration 022 applied first. Does not change checkout. |
| `LOGISTICS_CHECKOUT_GATE` | Var | Unset by default. `true` (with `LOGISTICS_ENABLED=true`) makes the checkout total use the provider-confirmed delivery price, and payment wait for it. Keep unset until the founder approves after the pilot. Needs migration 024. |
| `PAYOUT_LEDGER_ENABLED` | Var | **Unset** by default. `true` records commission + vendor earnings when a payment is verified, keeps earning states in step with delivery/refunds, and runs the payout worker sweep. Moves no money. Needs migration 027. |
| `VENDOR_PLANS_ENABLED` | Var | **Unset** by default. `true` turns on the admin Vendor plans page (prices, free grants) and plan benefits. Needs migration 034. Vendors see nothing until checkout is also on. |
| `VENDOR_PLAN_CHECKOUT_ENABLED` | Var | **Unset** by default. With `VENDOR_PLANS_ENABLED=true`, shows vendors the Plans page and lets them pay through Paystack (FSUB- references, separate from order payments). Founder approval required, as for any live charge. |
| `PAYOUTS_ENABLED` | Var | **Unset** by default. `true` allows payouts to be created/approved. Founder approval required. |
| `PAYOUT_PROVIDER_ARRANGEMENT_APPROVED` | Var | **Unset** by default. Set `true` only after the payment provider confirms in writing that Fendora's delayed vendor payout arrangement is permitted on its account. Every payout step refuses without it. |
| `PAYOUT_APPROVER_IDS` | Var | Comma-separated user ids of the founder/finance officers who may approve payouts and publish the vendor agreement. Empty = nobody can (fail closed). |
| `PAYOUT_AUTOMATED_TRANSFERS` | Var | **Unset** by default (manual bank transfers recorded by finance). `true` sends approved payouts through Paystack Transfers and enables `/api/payments/transfer-approval/paystack`. Separate founder authorisation. |
| `PAYOUT_FOUR_EYES` | Var | Default on. `false` lets one person both create and approve a payout, and mark delivered and verify delivery (only if Fendora has a single operator). |
| `PAYOUT_RELEASE_HOURS` | Var | Hours after verified delivery before earnings become payable. Default `48` (founder decision pending). |
| `PAYOUT_SANDBOX` | Var | Tests/local only: in-memory payout bank. Refused when `NODE_ENV=production`. |
| `LOGISTICS_DEFAULT_PROVIDER` | Var | Optional. Provider id (e.g. `jam-forte`) used when checkout opens a shipment. If unset, the only active provider is used, or the only one with a rate card. |
| `LOGISTICS_RETENTION_PURGE` | Var | Unset by default. `true` allows an admin to purge logistics evidence past the retention period (typed confirmation, legal holds respected). Irreversible: set only with founder approval, after a snapshot, and unset again afterwards. Needs migration 026. |
| `LOGISTICS_API_BOOKINGS` | Var | Unset by default. `true` lets admins book a courier through a provider API (JAM-Forte) from the shipment panel. Also needs the provider's API row unpaused (kill switch in Providers & pricing). Needs migration 034. Founder approval required before setting in production. |
| `JAMFORTE_ENVIRONMENT` | Var | `sandbox` (default) or `live`. Must equal the environment stored for the provider (`logistics_provider_api.environment`); otherwise no API call is made. |
| `JAMFORTE_BASE_URL` | Var | Optional. Default `https://dev.jamfortelogistics.com/v1` in sandbox, `https://api.jamfortelogistics.com/v1` in live (the client never doubles `/v1`). |
| `JAMFORTE_TEST_API_KEY` | Secret | JAM-Forte test (sandbox) partner key. Server-only. |
| `JAMFORTE_API_KEY` | Secret | JAM-Forte live partner key (`jf_live_...`). Server-only. Only read when `JAMFORTE_ENVIRONMENT=live`. |
| `JAMFORTE_MERCHANT_ID` | Secret | JAM-Forte merchant id (sent with orders and quotes). |
| `JAMFORTE_WEBHOOK_SECRET` | Secret | Optional. Pins the secret that verifies `X-Jamforte-Signature` on `POST /api/logistics/webhooks/jamforte`. Normally unset: admin "Register webhook" generates a secret, sends it to JAM-Forte and keeps it sealed in the database. With neither, every webhook is refused (401). |
| `JAMFORTE_TIMEOUT_MS` | Var | Optional, default 10000. A booking that times out is marked "outcome unknown" and never retried automatically. |
| `GOCABY_BOOKINGS` | Var | Unset by default. `true`, together with `LOGISTICS_API_BOOKINGS=true`, lets admins book GoCaby by API. Separate because `LOGISTICS_API_BOOKINGS` is already set in production for JAM-Forte. Needs migration 033 and founder approval. |
| `GOCABY_ENVIRONMENT` | Var | `sandbox` (default) or `live`. Must equal `logistics_provider_api.environment` for `gocaby`; otherwise no API call is made. |
| `GOCABY_TEST_VENDOR_ID` | Secret | Vendor ID for GoCaby's sandbox. Server-only. |
| `GOCABY_VENDOR_ID` | Secret | Fendora's production Vendor ID, sent as `x-auth-user`. Server-only, read only when `GOCABY_ENVIRONMENT=live`. Treat it as a password. |
| `GOCABY_WEBHOOK_TOKEN` | Secret | 32 or more random characters. GoCaby's webhook address is `/api/logistics/webhooks/gocaby?token=<this>`. Without it every GoCaby webhook is refused (401); the 5-minute worker still syncs statuses. |
| `GOCABY_TIMEOUT_MS` | Var | Optional, default 10000. |
| `LOGISTICS_LIVE_PRICES` | Var | Unset by default. `true` (with `LOGISTICS_ENABLED=true`) prices a customer's delivery from GoCaby's live estimate between the vendor's area and the recipient's area, plus 10%, rounded up to ₦100. The fixed area price is used whenever GoCaby is off, paused, slow or cannot take the parcel, or an area has no map point. Books nothing. Ignored while `LOGISTICS_CHECKOUT_GATE` is on. |
| `LOGISTICS_AUTO_DISPATCH` | Var | Unset by default; founder approval needed, because it spends real money. `true` lets the 5-minute worker open a shipment for each newly paid order and book the GoCaby rider once the vendor marks the parcel ready. Needs migration 036 and every GoCaby booking switch on. See `docs/handoffs/gocaby-integration.md`, section 6. |
| `LOGISTICS_AUTO_DAILY_LIMIT` | Var | Most automatic bookings in any 24 hours. Default 10; `0` stops them. |
| `LOGISTICS_NEARBY_VENDORS` | Var | Unset by default. `true` shows "Where is this going?" on product pages with similar gifts from closer vendors (approximate distances; no vendor address or area). Needs `LOGISTICS_ENABLED=true`. |
| `LOGISTICS_BUNDLES` | Var | Unset by default. `true` (with `LOGISTICS_ENABLED=true`) lets a customer ask for several gifts to one recipient to travel together, and lets admins price them with one courier-confirmed multi-stop fee split across the orders. Needs migration 035. Founder approval required. |
| `GOCABY_API_KEY` | Secret | Fendora's production GoCaby API key, sent as `X-API-Key` with the Vendor ID. GoCaby requires it for prices, bookings, lists and cancellations since 29 Dec 2026 (public tracking does not need it). Read only when `GOCABY_ENVIRONMENT=live`. |
| `GOCABY_TEST_API_KEY` | Secret | The same key for GoCaby's sandbox. |
| `GOCABY_API_TOKEN` | Secret | GoApp `x-auth-token-key` for the production webhook-management endpoints (`PUT /webhooks`, `POST /webhooks/test`, `POST /webhooks/rotate-secret`, `GET /webhooks/deliveries`). Read only when `GOCABY_ENVIRONMENT=live`. Bookings do not need it. |
| `GOCABY_TEST_API_TOKEN` | Secret | The same token for GoCaby's sandbox. |
| `GOCABY_WEBHOOK_SECRET` | Secret | Optional. GoApp webhook signing secret (`X-GoApp-Signature: v1=<hex HMAC-SHA256 of "timestamp.raw body">`). If unset, admin "Rotate secret" stores the secret GoApp returns, sealed in the database. Once either exists, unsigned GoCaby webhooks are refused and the URL token is no longer enough. |
| `ALLOW_SANDBOX_PAYMENTS` | Var | **`false`** in every Cloudflare environment. |
| `PAYSTACK_SECRET_KEY` | Secret | Live key; requires HTTPS `APP_ORIGIN`. |
| `PAYSTACK_WEBHOOK_SECRET` | Secret | Modern signing secret for webhook `WHK_19626a97`. |
| `CONTROLLED_LIVE_PAYMENT_TESTER_IDS` | Secret | Comma-separated user UUIDs allowed to pay while checkout is closed. |
| `FLUTTERWAVE_*`, `PAYPAL_*`, `PAYMENT_BANK_*`, `PAYMENT_ACCOUNT_*` | Secret | Legacy/alternative providers and offline transfer details; unused on the pilot unless approved. |

## Email

| Name | Where | Rule |
| --- | --- | --- |
| `EMAIL_PROVIDER` | Var/secret | `brevo` (primary) or `smtp` (Gmail fallback). |
| `BREVO_API_KEY`, `BREVO_WEBHOOK_SECRET` | Secret | Brevo transport and webhook header `x-fendora-webhook-secret`. |
| `SMTP_URL` | Secret | Gmail SMTP fallback. |
| `EMAIL_FROM_ADDRESS`, `EMAIL_FROM_NAME`, `MAIL_FROM`, `MAIL_REPLY_TO`, `MAIL_SUPPORT_REPLY_TO` | Var/secret | Sender identity; must be on the authenticated `fendoraworld.com` domain. |
| `EMAIL_DAILY_LIMIT`, `EMAIL_DAILY_RESERVE` | Var | Brevo free-plan quota guard (default 300/day). |

## Customer order text updates (SMS / WhatsApp)

Off unless `ORDER_MESSAGES_PROVIDER` is set **and** its keys are present. Apply
migration `017-order-tracking-messages.sql` before turning it on. While off,
nothing touches the message tables.

| Name | Where | Rule |
| --- | --- | --- |
| `ORDER_MESSAGES_PROVIDER` | Var | `termii` (SMS) or `twilio` (SMS and/or WhatsApp). Unset = off. |
| `ORDER_MESSAGES_DAILY_LIMIT` | Var | Cost cap on texts sent per UTC day (default 200). Extra texts wait for the next day. |
| `TERMII_API_KEY` | Secret | Termii API key. |
| `TERMII_SENDER_ID` | Var | Approved Termii sender ID (e.g. `Fendora`). |
| `TERMII_SMS_CHANNEL`, `TERMII_BASE_URL` | Var | Optional; default `dnd` and `https://v3.api.termii.com` (use the base URL shown in the Termii dashboard). |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | Secret | Twilio account credentials. |
| `TWILIO_SMS_FROM` or `TWILIO_MESSAGING_SERVICE_SID` | Var | Enables SMS through Twilio. |
| `TWILIO_WHATSAPP_FROM`, `TWILIO_WHATSAPP_CONTENT_SID` | Var | Enables WhatsApp. The content SID is a Meta-approved utility template with three variables: `{{1}}` order reference, `{{2}}` status sentence, `{{3}}` tracking link, e.g. "Fendora update: your order {{1}} {{2}} Track it here: {{3}}". |

## Tooling only

| Name | Used by |
| --- | --- |
| `RECONCILE_SOURCE_URL`, `RECONCILE_TARGET_URL` | `npm run db:reconcile` (read-only roles). |
| `BACKUP_ENCRYPTION_PASSPHRASE`, `RESTORE_DATABASE_URL`, `ALLOW_DESTRUCTIVE_RESTORE_VERIFY` | `ops/portable-backup.sh`, `ops/verify-portable-backup.sh` (localhost restore only). |
| `MONITOR_BASE_URL`, `MONITOR_CF_ACCESS_CLIENT_ID`, `MONITOR_CF_ACCESS_CLIENT_SECRET`, `MONITOR_TOKEN` | GH secrets for `.github/workflows/pilot-monitor.yml`. |
| `SUPABASE_*`, `REVIEW_ACCESS_CODE`, `BETA_REVIEW_MODE`, `PORT` | Legacy pilot/review tooling. |
