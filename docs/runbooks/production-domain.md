# Production domain preparation — https://fendoraworld.com

Status (30 Nov 2026): **live.** See `docs/releases/production-launch-2026-11-30.md` for what changed, verification and rollback. Decision: the existing Worker `fendora-pilot` serves production through Custom Domains, so every existing encrypted secret and the Hyperdrive binding are reused without copying secret values. Its `APP_ORIGIN` secret becomes `https://fendoraworld.com`. The Access-protected workers.dev preview stays private; login there no longer works once `APP_ORIGIN` is the apex, which is intended. The separate-Worker design below is kept as the longer-term option.
Canonical origin is the apex `https://fendoraworld.com`; `www` and the legacy
Netlify host 308-redirect to it (`apps/web/src/lib/official-origin.ts`, tests in
`apps/web/test/domain-cutover.test.ts`).

## Readiness audit (30 Nov 2026)

| Area | How it works | Status / action at cutover |
| --- | --- | --- |
| `APP_ORIGIN` | Validated origin, HTTPS required in production (`lib/server/config.ts`). | Set to `https://fendoraworld.com` on the production Worker only. |
| Auth redirects | Relative app paths; review-access disabled. | No change. |
| Session cookie | `fendor_session`, HttpOnly, SameSite=Lax, Secure, host-only. | Sessions do not carry across hosts: pilot sessions never become production sessions (intended). Users on `www` are redirected to apex before login. |
| CSRF / Origin | Identity POSTs require `Origin === APP_ORIGIN`. | Works only on the apex, which is why www→apex redirect is required. |
| Password reset / verification links | `${APP_ORIGIN}/reset-password#token=…`, sealed into the outbox at queue time. | Drain the outbox (no pending rows) before switching `APP_ORIGIN`; any link queued earlier points at the old origin. Tokens expire in 1 h / 24 h. |
| Paystack callback | `${APP_ORIGIN}/api/payments/callback/paystack`, sent per transaction. | Follows `APP_ORIGIN` automatically. |
| Paystack webhook | Dashboard URL for `WHK_19626a97` → pilot path. | ⛔ At cutover, change the dashboard webhook URL to `https://fendoraworld.com/api/payments/webhooks/paystack`. Only one webhook URL per Paystack mode, so this moves the pilot off live webhooks; do it in the same window. |
| Brevo links / webhook | Links built from `APP_ORIGIN`; webhook authenticated by `x-fendora-webhook-secret`. | Update the Brevo transactional webhook URL to the apex. Keep the secret. |
| Canonical / metadata | `metadataBase` from `APP_ORIGIN` (default apex). | Correct once `APP_ORIGIN` is apex. |
| Sitemap / robots | From `APP_ORIGIN`; disallows `/api`, account, admin, vendor. | Correct. Submit sitemap in Google Search Console after cutover. |
| Security headers | nosniff, Referrer-Policy, X-Frame-Options DENY, Permissions-Policy, HSTS (1 y, includeSubDomains) in production. | Adequate. A Content-Security-Policy is **not** set yet; add in report-only mode first (release checklist item). Do not enable HSTS preload until all subdomains are HTTPS. |
| CORS | No `Access-Control-Allow-*` headers are emitted: APIs are same-origin only. | Keep. Do not add wildcard CORS. |
| Admin endpoints | Role-checked server-side; `/api/internal/*` require bearer secrets. | At public launch, optionally keep `/admin*` behind a Cloudflare Access application as defence in depth (free for ≤50 users). |

## Cloudflare Access separation

- **Pilot** (`fendora-pilot`, workers.dev): keeps its Access application for
  the whole site, with the exact-path bypass for
  `/api/payments/webhooks/paystack` (and, if used, `/api/email/webhooks/brevo`).
  Add a **service token** policy for the GitHub monitor.
- **Production**: a separate Worker name (recommended `fendora-production`)
  with its own secrets, so pilot and production cannot share sessions,
  `CRON_SECRET` or `MONITOR_TOKEN`. Public pages have no Access app; optional
  Access app on `fendoraworld.com/admin*` only.
- Both Workers may use the same Hyperdrive/RDS **only** if the founder decides
  the pilot database becomes production after reconciliation. Otherwise the
  production Worker gets its own Hyperdrive ID.

## Production Worker configuration (to create at cutover ⛔, not committed)

Create `apps/web/wrangler.production.jsonc` in the cutover PR as a copy of
`wrangler.jsonc` with:

```jsonc
"name": "fendora-production",
"services": [{ "binding": "WORKER_SELF_REFERENCE", "service": "fendora-production" }],
"routes": [
  { "pattern": "fendoraworld.com", "custom_domain": true },
  { "pattern": "www.fendoraworld.com", "custom_domain": true }
],
"vars": { "PUBLIC_CHECKOUT_ENABLED": "false", "ALLOW_SANDBOX_PAYMENTS": "false", ... }
```

It is deliberately not committed now: a custom-domain route on an active zone
would take over the public site on the first `wrangler deploy`. Custom Domains
also issue the edge certificate automatically (requires the zone to be active
on Cloudflare, i.e. after DNS §4).

## Cutover order (summary)

1. DNS runbook §1–4 complete (zone active, site still on Netlify).
2. Deploy `fendora-production` without routes; set secrets; run migrations
   check; `/api/ready` 200 via `wrangler dev --remote` or a preview URL.
3. Drain outbox; ⛔ attach custom domains; update Paystack + Brevo webhook URLs.
4. Smoke: `/api/health`, `/api/ready`, `www` → apex 308, Netlify host → apex
   308, signup/verify/reset email links on apex, unsigned webhook → 401.
5. Keep Netlify deployed ≥14 days for rollback (`incident-rollback.md`).
