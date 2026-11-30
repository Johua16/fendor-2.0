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

## Tooling only

| Name | Used by |
| --- | --- |
| `RECONCILE_SOURCE_URL`, `RECONCILE_TARGET_URL` | `npm run db:reconcile` (read-only roles). |
| `BACKUP_ENCRYPTION_PASSPHRASE`, `RESTORE_DATABASE_URL`, `ALLOW_DESTRUCTIVE_RESTORE_VERIFY` | `ops/portable-backup.sh`, `ops/verify-portable-backup.sh` (localhost restore only). |
| `MONITOR_BASE_URL`, `MONITOR_CF_ACCESS_CLIENT_ID`, `MONITOR_CF_ACCESS_CLIENT_SECRET`, `MONITOR_TOKEN` | GH secrets for `.github/workflows/pilot-monitor.yml`. |
| `SUPABASE_*`, `REVIEW_ACCESS_CODE`, `BETA_REVIEW_MODE`, `PORT` | Legacy pilot/review tooling. |
