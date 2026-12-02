# Deployment and database migrations

## Build and verify (Node 24, from repository root)

```sh
npm ci --prefix apps/web
npm run typecheck --prefix apps/web
node --test apps/web/test/<changed>.test.ts      # targeted; full suite only for shared changes
npm run build:cloudflare --prefix apps/web
```
CI (`.github/workflows/foundation.yml`) runs typecheck, full tests against
Postgres 17 and `next build` on every PR.

## Deploy the protected pilot

Only from the reviewed branch, with bindings intact (Hyperdrive, Images,
`WORKER_SELF_REFERENCE`, cron) and `PUBLIC_CHECKOUT_ENABLED`/`ALLOW_SANDBOX_PAYMENTS`
both `"false"`:
```sh
npx wrangler deploy --config apps/web/wrangler.jsonc
```
Post-deploy checks: `/api/health` 200, `/api/ready` 200, anonymous browser
gets Access login, unsigned `POST /api/payments/webhooks/paystack` → 401,
ops-status 200 (with token).

New secrets introduced by Objective 4: `MONITOR_TOKEN` (optional; without
it `/api/internal/ops-status` returns 401 to everyone).

## Migrations

- Files: `server/db/NNN-name.sql`, applied in lexical order by
  `npm run db:migrate --prefix apps/web` using `DATABASE_URL` (admin role,
  never the Worker). The runner takes an advisory lock, wraps all pending
  files in one transaction and records a SHA-256 checksum per file.
- A changed checksum aborts the run: never edit an applied file; add a new
  numbered one. `/api/ready` returns 503 until 001–014 are recorded
  (`lib/server/migrations.ts#checkDatabase`); add each new migration name there.
- Write migrations additive and backward compatible (nullable/defaulted
  columns, new tables, `CREATE INDEX` on small tables) so a Worker rollback
  keeps working.
- Before a production migration: RDS manual snapshot + verified portable
  backup; run against a restored copy first; then apply; then `/api/ready`.
