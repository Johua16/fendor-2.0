# Objective 4 — implementation report (30 November 2026)

Branch `claude/objective4-launch-prep`, based on `codex/cloudflare-aws-pilot`
at `1057520` (PR #47). Nothing in this report was deployed, and no DNS,
payment, database or AWS change was made. Objectives 1–3 were not rebuilt.

## 1. Implemented in the repository

| Area | Change |
| --- | --- |
| A/B Domain | `www.fendoraworld.com` and plain-HTTP apex now 308-redirect to `https://fendoraworld.com` (alongside the existing Netlify-host redirect); pilot workers.dev host never redirects. Tests: `test/domain-cutover.test.ts` (5). |
| A DNS | `docs/runbooks/dns-migration.md` (registrar vs DNS, record inventory, MX/SPF/DKIM/Brevo/DMARC rules, zone preparation, TLS, CAA, switch + rollback); `ops/dns-snapshot.sh` before/after diff tool (read-only). |
| B Production | `docs/runbooks/production-domain.md`: audit of APP_ORIGIN, cookies, Origin check, reset/verify links, Paystack callback + webhook, Brevo, canonical/sitemap, headers, CORS, Access separation, production Worker config (intentionally not committed). |
| C Reconciliation | `src/lib/server/reconciliation.ts` + `npm run db:reconcile`: read-only, snapshot-consistent, per-table PK + row-fingerprint comparison of 27 business tables; reports missing / extra / conflicting keys only (no PII); payment, quote, audit and outbox tables flagged manual-review; migration checksum comparison. Tests: `test/reconciliation.test.ts` (2). Runbook: `docs/runbooks/neon-aws-reconciliation.md`. Reports are git-ignored. |
| D AWS | `infra/aws/fendora-operator-policy.json` (least-privilege SSO permission set with explicit denies), `ops/aws-security-audit.sh` (read-only posture check), `docs/runbooks/aws-security.md` (Identity Center, DB roles, rotation, budget). |
| E Monitoring | `GET /api/internal/ops-status` (bearer `MONITOR_TOKEN`, fail-closed, counts only; 503 when degraded) covering worker staleness, email failures, Paystack webhook failures, stale payment attempts, financial holds, overdue vendor responses. Tests: `test/ops-status.test.ts`. `.github/workflows/pilot-monitor.yml` (every 3 h, skips until secrets exist, probes health/ready/ops-status and unsigned-webhook 401). Runbooks: monitoring/backup/recovery, incident/rollback. |
| F Docs | `CLAUDE.md`, `docs/architecture.md`, `docs/environment-variables.md`, `docs/runbooks/deployment-and-migrations.md`, README links. |

## 2. Verification performed

- `npm run typecheck` — pass.
- Targeted tests: domain-cutover 5/5, ops-status 1/1, reconciliation 2/2 — pass.
- `npm run build:cloudflare` — pass (OpenNext build complete; `/api/internal/ops-status` present).
- Full suite and E2E not run (no shared-foundation change; per testing strategy).

## 3. Not done, and why

| Item | Blocker |
| --- | --- |
| Live DNS audit | The engineering sandbox cannot resolve DNS / reach DoH resolvers. Use `ops/dns-snapshot.sh` locally and the Namecheap Advanced DNS panel. |
| Cloudflare zone creation, custom hostname, Access service token, `MONITOR_TOKEN` secret | No Cloudflare credentials in the session. |
| AWS identity/audit | No AWS credentials in the session. |
| Neon → AWS comparison run | No Neon/RDS access; Neon quota-blocked. |
| Deployment | No Cloudflare credentials; also not required for review. |

## 4. Founder approvals still required

1. First live controlled Paystack charge (named order + max amount), then refund drill.
2. Nameserver change at Namecheap; then attaching Worker custom domains (public cutover).
3. Changing Paystack (`WHK_19626a97`) and Brevo webhook URLs to the apex.
4. Importing reconciled Neon data into AWS (after reviewed report + backups).
5. Any billable resource (Neon plan increase for access, temporary restore instance, Multi-AZ).
6. Enabling public checkout; merging PR #47 / this PR into the release path.
7. Domain registrar transfer (optional, not needed).
8. Decommissioning Netlify, Neon or Supabase.

## 5. Remaining release checklist (gates in order)

- [ ] Review and merge this branch into `codex/cloudflare-aws-pilot` (PR #47).
- [ ] Deploy pilot; set `MONITOR_TOKEN`; create Access service token; add GH monitor secrets; first green monitor run.
- [ ] AWS: Identity Center operator, root keys removed, `ops/aws-security-audit.sh` all PASS (deletion protection, retention ≥7 d).
- [ ] Neon read access restored; Neon export taken; `db:reconcile` report reviewed; decisions recorded; approved import; clean re-run.
- [ ] Fresh RDS snapshot + portable backup + verified isolated restore.
- [ ] Namecheap DNS inventory complete; DMARC decision; Cloudflare zone prepared; `dns-snapshot` diff clean.
- [ ] Brevo Gmail/Outlook deliverability evidence (SPF/DKIM/DMARC pass).
- [ ] Real low-value product + order; approved controlled live charge; verification; approved refund drill.
- [ ] Comprehensive pilot test pass (authorised separately).
- [ ] Content-Security-Policy in report-only mode, then enforce.
- [ ] Nameserver switch (approval) → production Worker + custom domains (approval) → webhook URL moves → smoke tests → rollback rehearsal.
- [ ] Independent launch audit; enable public checkout only with approval.
