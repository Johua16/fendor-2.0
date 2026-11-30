# Monitoring, backup and recovery

Principle: reuse what exists (admin operations console, outbox monitoring,
webhook ledger, worker lease) and add one free external observer.

## Signals and where to see them

| Signal | Source | Visible in | Alerting |
| --- | --- | --- | --- |
| Worker process up | `GET /api/health` | monitor | GitHub monitor (fail → email) |
| Config + DB + migrations | `GET /api/ready` (503 on failure) | monitor | GitHub monitor |
| Cron/outbox worker last success | `worker_health` | Admin → operations; `/api/internal/ops-status` | ops-status `workerSuccessAgeMinutes > 20` |
| Email failures (5 attempts) / provider bounces & complaints | `email_outbox` | Admin → mail failures | ops-status `mailFailed`, `mailProviderFailures24h` |
| Paystack webhook processing failures | `payment_webhook_events.status='failed'` | Admin → operations | ops-status `webhookFailures` |
| Stale payment attempts (expired while pending) | `payment_attempts` | Admin → operations | ops-status `stalePaymentAttempts` |
| Reconciliation exceptions / financial holds | `order_requests.financial_hold` | Admin → finance | ops-status `financialHolds` |
| Vendor response overdue | `order_requests` | Admin → operations | ops-status `overdueAvailability > 5` |
| Webhook auth intact | unsigned POST → 401 | monitor | GitHub monitor |
| Worker exceptions / logs | Cloudflare Workers Logs + `console.error` JSON events (`scheduled_worker_failed`, `ops_status_failed`) | Cloudflare dashboard → Workers → Logs | Optional: Cloudflare Notifications (free) for Worker error rate |
| RDS CPU, storage, connections | CloudWatch | AWS console | Optional CloudWatch alarm on `FreeStorageSpace` (first 10 alarms free) |
| Deployment | `wrangler deployments list` | Cloudflare | n/a |

`/api/internal/ops-status` returns only counts and ages, HTTP 200 when every
signal is within threshold and 503 when degraded; thresholds are in
`apps/web/src/lib/server/ops-status.ts`.

## Enabling the external monitor (one-time, free)

1. `openssl rand -hex 32` → `wrangler secret put MONITOR_TOKEN --config apps/web/wrangler.jsonc`.
2. Cloudflare Zero Trust → Access → Service Auth → create service token
   `fendora-monitor`; add a **Service Auth** policy to the pilot Access app.
3. GitHub → Settings → Secrets → Actions: `MONITOR_BASE_URL` (pilot origin,
   no trailing slash), `MONITOR_CF_ACCESS_CLIENT_ID`,
   `MONITOR_CF_ACCESS_CLIENT_SECRET`, `MONITOR_TOKEN`.
4. Actions → "Pilot health monitor" → Run workflow; confirm green. It then
   runs every 3 hours. GitHub emails the owner on failure.

## Backups

| Layer | What | Frequency | Verify |
| --- | --- | --- | --- |
| RDS automated backups | PITR within retention (≥7 days) | continuous | `ops/aws-security-audit.sh` checks retention + latest snapshot |
| RDS manual snapshot | `fendora-<purpose>-<date>` | before every migration, reconciliation import or cutover | listed in release log |
| Portable encrypted logical backup | `ops/portable-backup.sh` (pg_dump → SQL → AES-256 + manifest) | weekly and before releases | `ops/verify-portable-backup.sh` restores into **localhost** Postgres and checks counts |
| Neon export | `pg_dump --format=custom` once read access returns | once, before reconciliation | restore to scratch DB |
| Secrets | `OUTBOX_KEY`, backup passphrase | offline copy in password manager | annual check |

Portable backup of RDS from a workstation (SSM port forward to 5432):
```sh
DATABASE_URL='postgres://fendora_admin:…@127.0.0.1:5432/<db>?sslmode=verify-full' \
BACKUP_ENCRYPTION_PASSPHRASE='…' ops/portable-backup.sh
RESTORE_DATABASE_URL=postgres://postgres:pw@127.0.0.1:55432/restore \
ALLOW_DESTRUCTIVE_RESTORE_VERIFY=true BACKUP_ENCRYPTION_PASSPHRASE='…' \
ops/verify-portable-backup.sh backups/portable/<file>.sql.enc
```
(`verify-full` against 127.0.0.1 requires `PGSSLROOTCERT` for the RDS CA and
a hostname override; alternatively run from the connector host via SSM.)

## Restore procedures

- **Point-in-time / snapshot restore**: always restore to a **new** RDS
  instance (`fendora-restore-<date>`), verify `/api/ready` with a preview
  Worker pointed at a new Hyperdrive config, then switch the Hyperdrive
  binding. The original instance is kept until the founder approves deletion.
  (A temporary restored instance is billable — approve duration first.)
- **Logical restore**: `verify-portable-backup.sh` into an empty database only.
- Never restore over the live instance.
