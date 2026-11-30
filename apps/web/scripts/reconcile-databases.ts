// Read-only Neon (source) -> AWS (target) reconciliation report.
//
//   RECONCILE_SOURCE_URL=postgres://<neon-readonly-role>... \
//   RECONCILE_TARGET_URL=postgres://<aws-readonly-role>... \
//   npm run db:reconcile --prefix apps/web -- reconciliation/report.json
//
// Both connections are opened with default_transaction_read_only=on and every
// comparison runs inside a READ ONLY transaction.  Use read-only database
// roles as well (see docs/runbooks/neon-aws-reconciliation.md).  The report
// contains table names, counts and primary keys only; keep it out of Git.
// Exit code: 0 = identical, 2 = differences found, 1 = error.
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { postgres } from '../src/lib/server/database.ts';
import { reconcile } from '../src/lib/server/reconciliation.ts';

const sourceUrl = process.env.RECONCILE_SOURCE_URL, targetUrl = process.env.RECONCILE_TARGET_URL;
const output = process.argv[2] ?? `reconciliation/report-${new Date().toISOString().replace(/[:.]/g, '')}.json`;
if (!sourceUrl || !targetUrl) { console.error('RECONCILE_SOURCE_URL and RECONCILE_TARGET_URL are required.'); process.exit(1); }
if (sourceUrl === targetUrl) { console.error('Source and target must be different databases.'); process.exit(1); }

const source = postgres(sourceUrl, '-c default_transaction_read_only=on -c statement_timeout=120000');
const target = postgres(targetUrl, '-c default_transaction_read_only=on -c statement_timeout=120000');
try {
  const report = await reconcile(source, target);
  process.umask(0o077);
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2));
  console.table(report.tables.map((t) => ({ table: t.table, source: t.counts.source, target: t.counts.target, missingInTarget: t.onlyInSource.length, onlyInTarget: t.onlyInTarget.length, conflicts: t.conflicting.length, schema: t.schemaMatches ? 'same' : 'DIFFERENT', review: t.manualReview ? 'manual' : '' })));
  console.log(JSON.stringify({ summary: report.summary, checksumMismatches: report.migrations.checksumMismatches, fingerprint: report.fingerprint, output }));
  process.exitCode = report.summary.tablesWithDifferences || report.migrations.checksumMismatches.length ? 2 : 0;
} catch (error) {
  console.error('Reconciliation failed.', error instanceof Error ? error.name : 'UnknownError');
  process.exitCode = 1;
} finally { await source.close(); await target.close(); }
