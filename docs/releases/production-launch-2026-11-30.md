# Production launch on fendoraworld.com — 30 November 2026

Founder-authorized cutover ("Founder authorization for Cloudflare production
launch"). Public checkout stays **disabled** (`PUBLIC_CHECKOUT_ENABLED=false`,
`ALLOW_SANDBOX_PAYMENTS=false`). No real payment was charged or refunded.

## What changed (live)

| Area | Change | Time (UTC) |
| --- | --- | --- |
| Nameservers | Namecheap → `lila.ns.cloudflare.com`, `miles.ns.cloudflare.com` (founder clicked save). Zone `fendoraworld.com` active on Cloudflare free plan. | 05:16 |
| RDS backup | Manual snapshot `fendora-pre-launch-2026-11-30` of `fendora-pilot-pg` (2.77 GiB, status Available). | 05:56 |
| DNS | Deleted `@ A 75.2.60.5` (Netlify) and `www CNAME fendor-beta.netlify.app` so Worker Custom Domains could own both names. Email records untouched. | ~06:05 |
| Worker | `fendora-pilot` deployed with Custom Domains `fendoraworld.com` + `www.fendoraworld.com` and Workers Logs enabled. Version `e0a083d9-e5c5-4e28-8648-45d6532c2c14`. | 06:07 |
| Secret | `APP_ORIGIN=https://fendoraworld.com` → version `8c6df87c-f303-4a48-a0e2-84fbb5a94472` (current). | 06:08 |
| Zone security | SSL Full (strict), Always Use HTTPS, min TLS 1.2, TLS 1.3, Automatic HTTPS Rewrites. | ~06:10 |
| Paystack | Live Callback URL `https://fendoraworld.com/api/payments/callback/paystack`, Live Webhook URL `https://fendoraworld.com/api/payments/webhooks/paystack` (both were empty before; test URLs empty). Verified after reload. | ~07:05 |
| Brevo | Outbound webhook "Fendora Transactional Email Webhook" (id 2704528) URL moved from the pilot workers.dev host to `https://fendoraworld.com/api/email/webhooks/brevo`. Headers (`x-fendora-webhook-secret`, CF-Access service-token pair) kept. Verified after reload. | ~07:15 |

Pre-change DNS export is kept outside the repository (it contains no secrets but
is operational data); the values needed for rollback are below.

## Verified on https://fendoraworld.com (from a browser, not the sandbox)

`/api/health` 200 · `/api/ready` 200 (migrations 001–013 recorded) ·
`www` → apex 308 with query preserved · `/shop`, `/login`, `/vendor`, `/admin`
pages 200 (data APIs require sign-in) · `/api/auth/me` 401 · login with wrong
credentials → `INVALID_CREDENTIALS` (Origin check passes on the apex) ·
`/api/admin/operations` 401 · unsigned Paystack and Brevo webhooks 401 ·
`/api/internal/ops-status` and operations worker 401 without token · HSTS and
`X-Frame-Options: DENY` present · sitemap/robots use the apex.

Cloudflare Access still protects the whole pilot workers.dev host. The public
domain has no Access application; admin/vendor surfaces are protected by
server-side role checks.

## Rollback (minutes)

1. Cloudflare → Workers → `fendora-pilot` → Domains: remove both custom domains.
2. DNS: recreate `@ A 75.2.60.5` and `www CNAME fendor-beta.netlify.app`
   (DNS only, TTL 300). Netlify is still deployed.
3. Optionally `wrangler rollback 97288478-eff3-4010-b704-92c95c6e57d5`
   (pre-launch version) and set `APP_ORIGIN` back to the pilot origin.
4. Brevo webhook URL back to the pilot workers.dev path; Paystack live URLs
   back to empty.

## Not done / still required

| Item | Status |
| --- | --- |
| Live checkout | Disabled. Needs a real low-value product, an approved controlled live charge (named order + max amount) and refund drill, then separate approval to enable. |
| Paystack webhook id | Handoff mentioned `WHK_19626a97`, but the dashboard Live Webhook URL was empty. Treat the dashboard as the source of truth. |
| Neon backup / reconciliation | Not run: Neon is quota-blocked. Existing records are test data per founder; nothing was archived or deleted. |
| RDS backup retention | Currently 1 day. Raise to ≥7 days (Modify → Backup retention). |
| Monitoring | `MONITOR_TOKEN` secret and GitHub monitor secrets not set, so `pilot-monitor.yml` skips. Point it at the apex once set. |
| Email | MX records still point to Namecheap eforward, which is no longer serving the domain, so inbound mail to `@fendoraworld.com` does not arrive. Use Cloudflare Email Routing if needed. DMARC is `p=none`; tighten after deliverability evidence. |
| AWS hardening | Identity Center operator, root key check and `ops/aws-security-audit.sh` not run (no AWS CLI credentials). |
| CSP | Not set; add report-only first. |
| Admin defence in depth | Optional Access app on `fendoraworld.com/admin*`. |
| Deploy workflow | `.github/workflows/deploy-production.yml` needs repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. |

## Follow-up, 1 December 2026

| Item | Result |
| --- | --- |
| Controlled live payment | ₦300 Paystack charge on order `b28a16f8` by the tester account (30 Nov, 19:36 UTC): attempt succeeded, `charge.success` webhook processed, payment record verified, order confirmed. Refund drill deferred by the founder. |
| Public checkout | Founder approved opening checkout to all customers. `PUBLIC_CHECKOUT_ENABLED=true` (production vars only; previews stay `false`). Rollback: set it to `false` and redeploy. |
| Manual receipts | Two mistaken manual bank receipts were removed on founder approval (30 Nov). Admins can now **Reject receipt** (kept as `discrepancy`, ignored by payment checks) and replace an accepted-but-unpaid quote. |
| Vendor selling window | Maximum raised from 7 to 90 days (founder decision). |
| CSP | `Content-Security-Policy-Report-Only` added; enforce after a quiet week of console reports. |
| Live updates | `/api/live` + `useLiveRefresh`: signed-in pages refresh themselves within ~5 s of a change. |
