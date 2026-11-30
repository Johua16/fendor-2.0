# Objective 3 → Objective 4 handoff — 30 November 2026

## Protected payment pilot

- Cloudflare Worker: `fendora-pilot`.
- Protected hostname: `fendora-objective1-fendora-pilot-fendora-pilot.delematthewsjoshua.workers.dev`.
- Public checkout remains disabled and sandbox payments remain disabled.
- Paystack API key, Paystack webhook signing secret and the single controlled-tester UUID are stored as encrypted Worker secrets. Their values are not recorded here.
- The exact Paystack webhook path is `/api/payments/webhooks/paystack`; Cloudflare Access bypasses only that route and the application verifies Paystack signatures.
- Paystack Live webhook `WHK_19626a97` sends `charge.success` and `charge.failed`.
- Commit `7636b62` handles both signed events. A failed event is independently verified with Paystack, recorded once and then closed rather than retried forever.
- No live transaction has been initiated.

## Verification completed

- Targeted payment tests: 19 passed.
- TypeScript check: passed.
- Cloudflare production-compatible build: passed.
- Unsigned webhook probe: HTTP 401.
- Anonymous marketplace request: redirected to Cloudflare Access.
- AWS RDS `fendora-pilot-pg`: available and encrypted.
- Cloudflare tunnel EC2 host: online; `cloudflared` active; established private PostgreSQL connections observed.

## Current blocker

The protected `/api/ready` endpoint returns `503 not_ready`. Do not authorize a live payment until the readiness failure is isolated and the endpoint returns `200 ready`. The failure may be database/runtime configuration or the fail-closed payment-secret format validation; secret values cannot be read back from Cloudflare and must not be logged.

AWS CLI access currently resolves to the account root identity. It was used only for the approved read-only verification and tunnel health check. Replace this with the intended restricted Fendora operator identity before routine operations.

## Domain state and safe cutover preparation

- `fendoraworld.com` is still authoritative on Namecheap nameservers.
- Apex currently resolves to Netlify (`75.2.60.5`).
- `www` currently aliases `fendor-beta.netlify.app`.
- Namecheap email-forwarding MX records and SPF are present. Brevo ownership/authentication records must be preserved.
- Production DNS must not be changed during the controlled payment test.

Objective 4 cutover order:

1. Resolve Worker readiness and complete the controlled low-value Paystack test.
2. Reconcile the current Neon production delta into the approved AWS dataset and verify a fresh backup/restore.
3. Establish a restricted AWS operator identity and validate the release runbook.
4. Add and verify the Cloudflare custom hostname without changing the authoritative public records.
5. Inventory and preserve every Namecheap MX, SPF, DKIM, DMARC and forwarding record.
6. Change `APP_ORIGIN`, Paystack callback/webhook configuration, Brevo links, canonical URLs and Access policy as one reviewed release.
7. Test authentication, verification/reset links, marketplace, payments and rollback on the official hostname.
8. Switch DNS only after explicit founder approval, then monitor and retain the Netlify rollback during the agreed observation period.

## Final approval gates

Separate founder approval is still required for:

1. initiating the single low-value live Paystack charge;
2. merging PR #47;
3. reconciling or modifying production data;
4. changing `fendoraworld.com` DNS or the primary production origin;
5. removing Cloudflare Access or enabling public checkout.
