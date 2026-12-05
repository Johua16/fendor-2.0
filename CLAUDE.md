# Fendora — instructions for AI coding agents

Fendora is a diaspora-to-Nigeria gifting marketplace (verified vendors, stock
confirmation before payment, quoted delivery/packaging, coordinated delivery).
It is not a generic shop. Read these before changing behaviour:

1. `AGENTS.md` (shared rules) and `apps/web/AGENTS.md` (Next.js version notes).
2. `docs/architecture.md` — what runs where.
3. The latest file in `docs/releases/` — current objective, status and gates.
4. `docs/product-decisions.md` and `docs/handoffs/api-contracts.md` before
   touching business rules or APIs.

## Approval boundaries (never cross without explicit founder approval)

- No live Paystack charge or refund without founder approval. Public checkout
  was opened by the founder on 2026-12-01 after a verified ₦300 live payment
  (`PUBLIC_CHECKOUT_ENABLED=true` for production only; previews stay `false`).
  `ALLOW_SANDBOX_PAYMENTS=false` stays. Turning checkout off again is a safe
  rollback; never disable payment verification.
- No change to `fendoraworld.com` nameservers, public DNS records or registrar.
- No merge of the release PR; no removal of Cloudflare Access from the pilot.
- No destructive or irreversible database operation (DROP, TRUNCATE, bulk
  DELETE/UPDATE, restore over a live database) and no deleting Neon, Netlify or
  Supabase resources.
- No new materially billable infrastructure.
- Never fabricate orders/payments, bypass authentication, or claim a deployment,
  payment test, DNS migration or reconciliation happened when it did not.

## Secrets

Never commit or print API keys, passwords, connection strings, webhook secrets,
`OUTBOX_KEY`, customer contact details, payment data or reconciliation reports.
Secrets live in Cloudflare Worker secrets / GitHub Actions secrets only.
`docs/environment-variables.md` lists names and where each is set.

## Working conventions

- Active app: `apps/web` (Next.js 16 App Router on Cloudflare Workers via
  OpenNext). Domain SQL: `server/db/NNN-*.sql`, applied once in order by
  `npm run db:migrate`; never edit an applied migration (checksums are
  enforced) — add a new numbered file.
- Branch from the current release branch, open a PR, keep Codex/other agents'
  work intact.
- Conserve CI/compute: run the targeted test file(s) you touched
  (`node --test test/<file>.test.ts` from `apps/web`), `npm run typecheck`, and
  one `npm run build:cloudflare` when runtime code changes. Run the whole suite
  only for shared-foundation changes.
- `npm ci` in this sandbox may need `--ignore-scripts` (a dev dependency
  downloads rclone in postinstall).

## Runbooks

`docs/runbooks/` — deployment and migrations, DNS migration, production
domain, Neon→AWS reconciliation, AWS security, monitoring/backup/recovery,
incident and rollback, search and SEO (Search Console, noindex rules).
