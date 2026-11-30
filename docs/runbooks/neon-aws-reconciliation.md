# Neon → AWS data reconciliation

Status: **tool implemented and tested; not run against real data** (no Neon or
RDS access from the engineering session, and Neon is quota-blocked).

AWS `fendora-pilot-pg` was restored from the 9 November snapshot. Neon may hold
newer records. Nothing is assumed in sync until this procedure produces a
clean, reviewed report.

## Safety rules

- Both databases are read with read-only roles, `default_transaction_read_only=on`
  and `READ ONLY` transactions. The tool cannot write.
- Reports contain table names, counts and primary keys only — no names,
  emails, addresses, amounts or sealed payloads. Still treat them as
  confidential; they are git-ignored (`**/reconciliation/*.json`).
- Never overwrite Neon. Never apply differences automatically. Payment,
  quote, audit and outbox tables are always manual-review.
- Before any approved write to AWS: fresh RDS snapshot **and** a verified
  portable backup + isolated restore (`monitoring-backup-recovery.md`).

## 1. Obtain read access to Neon

Neon is quota-blocked. Options, cheapest first:
1. Wait for the monthly compute quota reset, or temporarily raise the plan
   (⛔ billable — founder decision).
2. Ask Neon support for a one-off read/export of the branch.
Then create a read-only role on Neon:
```sql
CREATE ROLE fendora_reconcile LOGIN PASSWORD '<generated>';
GRANT CONNECT ON DATABASE <db> TO fendora_reconcile;
GRANT USAGE ON SCHEMA public TO fendora_reconcile;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO fendora_reconcile;
ALTER ROLE fendora_reconcile SET default_transaction_read_only = on;
```
Create the same role on RDS (via the tunnel / SSM port forward, admin role).
Also take a Neon logical export (`pg_dump --format=custom`) and store it
encrypted, so Neon's state at reconciliation time is preserved independently.

## 2. Run the comparison

From a trusted workstation with access to both (SSM port-forward to RDS):
```sh
cd apps/web
RECONCILE_SOURCE_URL='postgres://fendora_reconcile:…@<neon-host>/<db>?sslmode=verify-full' \
RECONCILE_TARGET_URL='postgres://fendora_reconcile:…@127.0.0.1:5432/<db>?sslmode=verify-full' \
npm run db:reconcile -- reconciliation/report-$(date -u +%Y%m%d).json
```
Exit 0 = identical, 2 = differences, 1 = error. The console shows per-table
counts; the JSON holds the keys. Tables covered: users, roles, vendor
applications/profiles/review events, products/variants/events, uploads
(images), packaging, delivery zones, orders/events/quotes/acceptances,
deliveries, remedies, payment attempts/records/webhook events/refunds/
corrections, support cases/messages, notifications, email outbox, operation
audit. Excluded by design: sessions, identity tokens, auth limits (re-issued,
not copied), worker lease and `schema_migrations` (compared separately).

## 3. Classify every difference

| Finding | Meaning | Default resolution |
| --- | --- | --- |
| `onlyInSource` | Created in Neon after 9 Nov | Candidate to import into AWS, in dependency order. |
| `onlyInTarget` | Created on the AWS pilot (test data) | Keep; label as pilot data; decide keep/quarantine before launch. |
| `conflicting` | Same key, different content | Manual decision per row; Neon is usually newer for production rows; pilot edits are test activity. Record the decision. |
| `schemaMatches=false` | Different migration level | Bring the lower side's schema up by applying the missing repo migrations to a **copy**, never edit history. |
| Payment tables | Any difference | Verify against the Paystack dashboard/export by reference. Never insert a payment row that Paystack cannot confirm; never create a second record for the same provider reference (unique provider-reference indexes from migrations 009 and 012 enforce this). |
| `email_outbox` | Sealed rows | Rows sealed with a different `OUTBOX_KEY` cannot be decrypted. Do not import undeliverable rows; record their ids as unrecoverable. |

## 4. Apply (⛔ only after approval of the reviewed report)

1. RDS manual snapshot `fendora-pre-reconcile-<date>` + portable backup with
   verified restore.
2. Import with `INSERT … ON CONFLICT DO NOTHING` per table in dependency
   order inside one transaction, from a Neon export restored to a scratch
   schema — never `UPDATE` existing AWS rows in bulk; conflicting rows are
   updated individually per the recorded decisions.
3. Re-run `npm run db:reconcile`; the expected remaining differences are only
   the approved `onlyInTarget` pilot rows.
4. Rollback: restore the pre-reconcile snapshot to a **new** instance and
   repoint Hyperdrive (no destructive restore over the live instance).
