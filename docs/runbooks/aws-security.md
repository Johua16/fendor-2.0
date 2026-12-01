# AWS security hardening

Status: **policy and audit script prepared; not applied** (no AWS access from
the engineering session). Last known state: CLI sessions used the root
identity; RDS private and encrypted; tunnel via EC2 connector.

## 1. Replace root with a least-privilege, temporary-credential operator

Use **IAM Identity Center** (free) so operators get short-lived credentials via
`aws sso login` instead of long-lived keys.

1. Root console (last routine use): enable MFA on root if not already;
   delete any root access keys after step 5 works.
2. IAM Identity Center → Enable (region `us-east-1`) → create user for the
   founder (MFA required).
3. Permission set `FendoraOperator`: attach the inline policy
   `infra/aws/fendora-operator-policy.json` (read-only inventory/health,
   manual snapshots of `fendora-pilot-pg`, Session Manager to the instance
   tagged `fendora-role=tunnel-connector`; explicit deny on deletes, SG
   changes, instance launches, RDS modification and IAM writes). Session
   duration 1–4 h.
4. Permission set `FendoraAdmin` = `AdministratorAccess`, assigned but used
   only for approved changes (break-glass), MFA each session.
5. Tag the connector instance `fendora-role=tunnel-connector`; ensure it has
   the `AmazonSSMManagedInstanceCore` instance role so SSH can stay closed.
6. Local profile:
   ```
   aws configure sso --profile fendora-operator
   aws sso login --profile fendora-operator
   AWS_PROFILE=fendora-operator ops/aws-security-audit.sh
   ```

## 2. Review checklist (automated by `ops/aws-security-audit.sh`, read-only)

| Check | Expected |
| --- | --- |
| Caller | not `:root` |
| Root MFA / root keys | enabled / none |
| RDS `PubliclyAccessible` | `False` |
| RDS encryption | `True` (KMS) |
| Backup retention | ≥ 7 days (free within allocated storage) |
| Deletion protection | `True` (free; enable) |
| DB security groups | no `0.0.0.0/0` / `::/0` ingress; 5432 only from the connector SG |
| SSH | no SG allows 22 from anywhere; use Session Manager |
| Connector | IMDSv2 required; no public IP needed (tunnel is outbound-only) |

## 3. Database roles

- `fendora_admin` (migrations only; used from workstation through SSM port
  forward). Not in any Worker secret.
- `fendora_app` (Hyperdrive): `CONNECT`, `USAGE` on schema, `SELECT/INSERT/
  UPDATE/DELETE` on application tables, `USAGE` on sequences; **no** DDL,
  no superuser, no `rds_superuser`. Verify:
  ```sql
  SELECT rolname, rolsuper, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname LIKE 'fendora%';
  SELECT grantee, privilege_type, table_name FROM information_schema.role_table_grants WHERE grantee='fendora_app' AND privilege_type IN ('TRUNCATE','REFERENCES','TRIGGER');
  ```
- `fendora_reconcile` (read-only, see reconciliation runbook).
- Enforce TLS: parameter `rds.force_ssl=1`.

## 4. Key management and rotation

| Secret | Rotation | Procedure |
| --- | --- | --- |
| RDS `fendora_app` password | 90 days or on exposure | `ALTER ROLE … PASSWORD`, update Hyperdrive config (`wrangler hyperdrive update`), verify `/api/ready`. |
| Cloudflare Tunnel token | on exposure | Rotate in Zero Trust → Tunnels; reinstall on connector. |
| `CRON_SECRET`, `MONITOR_TOKEN` | 180 days | `wrangler secret put`; update GH secret for the monitor. |
| `BREVO_WEBHOOK_SECRET` | 180 days | Update Worker secret then Brevo webhook header. |
| `PAYSTACK_*` | on exposure / staff change | Paystack dashboard → regenerate; `wrangler secret put`; rotate webhook secret. |
| `OUTBOX_KEY` | **do not rotate in place** | Sealed rows depend on it; rotation requires a re-seal migration (future work). Keep an offline encrypted copy. |
| AWS | no long-lived keys | SSO sessions only. |

KMS: RDS uses an AWS-managed or customer key — record which. Never schedule
key deletion (explicitly denied for the operator).

## 5. Cost guard

Create an AWS Budget (free for the first two budgets) at the agreed monthly
cap with email alerts at 50/80/100 %. No new billable resources are part of
this hardening.
