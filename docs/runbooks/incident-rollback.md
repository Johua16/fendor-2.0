# Incident handling and rollback

## Severity and first response

| Sev | Examples | Response |
| --- | --- | --- |
| 1 | Payments wrong/duplicated, data exposure, site down at launch | Founder notified immediately; freeze deploys; contain within 30 min |
| 2 | Email delivery stopped, webhook failures, worker stale > 1 h | Same day |
| 3 | Single-user issue, cosmetic | Next working day |

Steps: (1) record start time and symptom in the incident log; (2) contain;
(3) preserve evidence (Cloudflare logs, `payment_webhook_events`, outbox
rows — ids only); (4) fix or roll back; (5) verify with the monitor; (6) write
a short post-incident note in `docs/releases/`.

## Containment switches (reversible)

| Problem | Switch |
| --- | --- |
| Any payment anomaly | Keep/put `PUBLIC_CHECKOUT_ENABLED=false`; clear `CONTROLLED_LIVE_PAYMENT_TESTER_IDS`; redeploy. Webhooks keep recording so evidence is not lost. Refunds only via the manual runbook with approval. |
| Bad email content / loop | `EMAIL_PROVIDER=smtp` (Gmail fallback) or temporarily remove `BREVO_API_KEY`; outbox retains messages for retry. |
| Suspected credential leak | Rotate per `aws-security.md` §4; revoke Access sessions in Zero Trust. |
| Pilot exposure | Cloudflare Access → app → require approval / remove all allow rules. |

## Deployment rollback (Worker)

```sh
npx wrangler deployments list --config apps/web/wrangler.jsonc
npx wrangler rollback <deployment-id> --config apps/web/wrangler.jsonc
```
Rollback restores code + vars, not secrets or database schema. Migrations are
additive; a code rollback must remain compatible with the newer schema (keep
new columns nullable / defaulted). Verify `/api/health`, `/api/ready`,
unsigned webhook 401.

## Data-migration rollback

Before any migration or import: RDS manual snapshot + verified portable
backup. Rollback = restore snapshot to a **new** instance, repoint Hyperdrive,
verify, keep the original for forensics. Never `DROP` or re-run edited
migrations.

## DNS rollback

- After nameserver switch (`dns-migration.md` §4): Namecheap → Nameservers →
  Namecheap BasicDNS. Old records remain there. Up to 48 h propagation.
- After website switch (§5): remove Worker custom domains; recreate
  `@ A 75.2.60.5` and `www CNAME fendor-beta.netlify.app` (DNS only, TTL 300).
  Minutes. Revert Paystack and Brevo webhook URLs to the previous values
  recorded in the release log
  (`docs/releases/production-launch-2026-11-30.md`: Brevo → pilot workers.dev
  path; Paystack live URLs → empty).
- Netlify stays deployed and untouched until the observation period ends and
  the founder approves decommissioning.
