# Claude engineering handoff — Objectives 1–3 and Objective 4 gates

Updated 30 November 2026. This document describes the protected Fendora pilot
on branch `codex/cloudflare-aws-pilot` / PR #47. It is not authorization to
merge, change public DNS, enable checkout or collect a payment.

## Architecture and live pilot

- Application: the existing Next.js App Router application in `apps/web`,
  packaged for Cloudflare Workers with OpenNext.
- Worker: `fendora-pilot`; protected preview hostname:
  `fendora-objective1-fendora-pilot-fendora-pilot.delematthewsjoshua.workers.dev`.
- Access: Cloudflare Access protects the marketplace and application APIs.
  Only `/api/payments/webhooks/paystack` has the provider-specific Access
  exception; the application still requires a valid Paystack signature.
- Database: private encrypted AWS RDS PostgreSQL `fendora-pilot-pg` in
  `us-east-1`, reached from Workers through Hyperdrive, Cloudflare Tunnel and
  the approved EC2 connector host. RDS is not publicly exposed.
- Email: the existing encrypted PostgreSQL outbox and Brevo transport from PR
  #42, processed by the five-minute Worker cron. Gmail SMTP remains the
  rollback transport.
- Payments: existing Paystack hosted checkout, server-side verification,
  durable webhook ledger and migration 012 safeguards. Public checkout and
  sandbox payment fallback both remain disabled.
- Legacy safety: Netlify, Neon and Supabase were not deleted or repointed.
  `fendoraworld.com` DNS remains unchanged.

## Objective status

### Objective 1 — Cloudflare + AWS pilot

Complete for the protected pilot. RDS is available and encrypted, the tunnel
host is online, `cloudflared` is active, Hyperdrive reaches PostgreSQL, and the
latest protected preview returns HTTP 200 from `/api/ready`. Customer, vendor,
admin and upload-focused pilot checks were completed earlier on this branch.
The AWS CLI session used for the final read-only health check resolves to the
account root identity; replace it with the intended restricted Fendora
operator identity before routine operations.

### Objective 2 — Brevo migration

The repository reuses the existing Brevo templates, encrypted outbox,
deduplication, retries, provider delivery tracking and signed webhook handler.
The Brevo API key, Brevo webhook secret, `OUTBOX_KEY` and `CRON_SECRET` are
encrypted Worker secrets. Old unrecoverable test-only outbox records were
quarantined/handled during Objective 2; they must not be reintroduced. The
scheduled processor and AWS outbox schema use migration 013. Preserve the
working Gmail SMTP fallback. Do not claim Gmail/Outlook inbox placement from
code checks alone; final deliverability evidence belongs in the release log.

### Objective 3 — Paystack migration and safety

- Paystack Live webhook `WHK_19626a97` targets
  `/api/payments/webhooks/paystack` and subscribes to `charge.success` and
  `charge.failed`.
- `PAYSTACK_SECRET_KEY`, `PAYSTACK_WEBHOOK_SECRET` and the single controlled
  tester allowlist are encrypted Worker secrets; values and customer
  identifiers are intentionally absent from Git.
- `PUBLIC_CHECKOUT_ENABLED=false` and `ALLOW_SANDBOX_PAYMENTS=false`.
- Commit `a5a9823` completed the Cloudflare payment migration. Commit
  `7636b62` added durable signed `charge.failed` handling.
- Modern Paystack signatures use the separate webhook signing secret, a
  timestamped HMAC-SHA512 check and a replay window. The legacy signature path
  remains compatible with Paystack's secret-key signature. Webhook and
  callback processing converge on locked, idempotent database records.
- Targeted payment tests: 19 passed. TypeScript and the Cloudflare build passed.
  An unsigned webhook probe returned HTTP 401. PR #47 CI is green.
- No live charge has been initialized or completed.

## Controlled live-payment preparation result

The protected marketplace was checked on 30 November and returned zero
approved public products. The approved tester also had no active application
session in the available browser. No order was fabricated, no authentication
was bypassed, no database-only shortcut record was inserted and no Paystack
checkout was opened. Consequently there is not yet a genuine order reference
or payable amount to approve.

Safe unblock:

1. Sign in to the protected pilot with the already allowlisted customer.
2. Create or select one real low-value product from an approved pilot vendor,
   with a real stock quantity. Admin must approve the listing.
3. Customer creates the request; vendor confirms/reserves the exact stock.
4. Add a valid Abuja recipient/delivery record, select an approved packaging
   option, calculate the server-side quote and accept that immutable total.
5. Record the resulting order UUID and exact NGN total before calling
   `POST /api/orders/:id/pay`.
6. Obtain explicit founder approval naming that order and maximum amount.
7. Initialize exactly one Paystack checkout. After payment, verify one provider
   charge, one payment record, one order confirmation, one stock allocation,
   the signed webhook, and customer/vendor/admin notifications. Refund testing
   requires its own approval.

## Database migrations

The AWS pilot records migrations 001–013, which must remain applied exactly
once and in this repository order:

1. `001-foundation.sql`
2. `002-identity.sql`
3. `003-catalogue.sql`
4. `004-order-requests.sql`
5. `005-quotes-payments.sql`
6. `006-payment-refunds.sql`
7. `007-operations.sql`
8. `008-onboarding.sql`
9. `009-online-payments.sql`
10. `010-standard-pricing.sql`
11. `011-delivery-scheduling.sql`
12. `012-payment-safety.sql`
13. `013-email-delivery-monitoring.sql`

Do not reapply a migration whose recorded checksum matches. Take an encrypted
backup and complete an isolated restore check before any production migration.

## Neon-to-AWS reconciliation requirement

The AWS database began from the approved 9 November pilot snapshot. It is not
proof of parity with current Neon production. Before a production cutover,
recover and compare all later Neon changes, including users/roles, vendor
applications, product versions and images, inventory/reservations, orders,
quotes, payment evidence/refunds, delivery records, support cases, encrypted
outbox rows and audit events. Use deterministic counts and identifiers, resolve
conflicts explicitly, take a fresh encrypted AWS backup and prove an isolated
restore. Never overwrite Neon or silently treat the pilot snapshot as current.

## Domain and Cloudflare DNS migration plan

Current authoritative nameservers are Namecheap. The apex still resolves to
Netlify (`75.2.60.5`) and `www` aliases `fendor-beta.netlify.app`. Preserve all
Namecheap forwarding MX records, the existing SPF record, Brevo ownership and
DKIM records, and any forwarding configuration. A public DMARC TXT response
was not observed during the last audit; verify in Namecheap and add only one
compatible monitoring policy if absent.

Cutover order:

1. Complete the controlled payment and reconciliation/restore gates.
2. Create the restricted AWS operator identity and confirm rollback ownership.
3. Add/verify the Cloudflare custom hostname without changing public DNS.
4. Inventory the entire authoritative DNS zone and save a redacted backup.
5. In one reviewed release update `APP_ORIGIN`, authentication/reset links,
   Paystack callback/webhook settings, Brevo links, canonical/sitemap URLs,
   cookies/CORS and Access policy for `fendoraworld.com`.
6. Test customer/vendor/admin auth, email verification/reset, catalogue,
   controlled payments and rollback on the official hostname.
7. Only after explicit founder approval change DNS and the primary origin.
   Keep Netlify available for the agreed rollback observation period.

## Build and deployment

From the repository root, using Node 24 and the committed web lockfile:

```sh
npm ci --prefix apps/web
npm run typecheck --prefix apps/web
npm test --prefix apps/web
npm run build:cloudflare --prefix apps/web
npx wrangler deploy --config apps/web/wrangler.jsonc
```

For a minimal Objective 3 verification, the payment test file plus typecheck
and one Cloudflare build are sufficient; do not repeatedly run the entire suite
without a relevant shared change. Deploy only from the reviewed branch with
the existing Hyperdrive, Images, self-service binding, cron and encrypted
secret names intact. Verify `/api/health`, `/api/ready`, an anonymous Access
redirect, and an unsigned Paystack webhook rejection after deployment.

## Outstanding launch and security gates

1. Create the genuine low-value accepted order and obtain explicit approval
   before the first live charge.
2. Complete that charge, webhook/database/inventory/email verification and a
   separately approved refund/reconciliation drill.
3. Replace root AWS CLI use with least-privilege temporary operator access.
4. Reconcile Neon production to AWS and prove backup recovery.
5. Review final Brevo Gmail/Outlook deliverability and DMARC alignment.
6. Complete the official-domain staged cutover and rollback rehearsal.
7. Resolve any remaining admin operations, monitoring and incident ownership.
8. Obtain separate approvals to merge PR #47, modify production data, change
   DNS, remove Cloudflare Access, or enable public checkout.

## Non-negotiable controls

Do not commit or print credentials, customer contact details or payment data.
Do not infer payment success from a browser redirect. Do not enable public
checkout, change DNS, merge PR #47, delete Neon/Netlify/Supabase, or initiate a
live charge without the required explicit approval.
