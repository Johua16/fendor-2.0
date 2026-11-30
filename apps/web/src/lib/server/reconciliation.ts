import { createHash } from 'node:crypto';
import type { Database, Sql } from './database.ts';

/**
 * Read-only Neon -> AWS reconciliation.
 *
 * Compares two databases table by table using primary keys and a server-side
 * row fingerprint (md5 of the row's text form).  It never writes, never
 * decrypts sealed columns and never emits row contents: the report contains
 * table names, counts and primary-key values only (UUIDs / slugs), so it can
 * be stored with the release evidence.  Resolution of every difference is a
 * separate, reviewed and approved step (see docs/runbooks/neon-aws-reconciliation.md).
 */

// Business tables in dependency order.  Payment and audit tables are flagged
// as "manual" because a mismatch there must never be auto-merged.
export const RECONCILED_TABLES = [
  'users', 'user_roles', 'vendor_applications', 'vendor_profiles', 'vendor_review_events',
  'products', 'product_variants', 'product_events', 'uploads',
  'packaging_options', 'delivery_zones',
  'order_requests', 'order_events', 'order_quotes', 'quote_acceptances', 'order_deliveries', 'order_remedies',
  'payment_attempts', 'payment_records', 'payment_webhook_events', 'payment_refunds', 'payment_corrections',
  'support_cases', 'support_messages', 'notifications',
  'email_outbox', 'operation_audit',
] as const;
export const MANUAL_REVIEW_TABLES = new Set<string>([
  'payment_attempts', 'payment_records', 'payment_webhook_events', 'payment_refunds', 'payment_corrections',
  'order_quotes', 'quote_acceptances', 'operation_audit', 'email_outbox',
]);
// Excluded on purpose: sessions, identity_tokens, auth_limits (short-lived
// credentials that must be re-issued, not copied), worker_health (runtime
// lease) and schema_migrations (compared separately below).

export type TableComparison = {
  table: string;
  present: { source: boolean; target: boolean };
  schemaMatches: boolean;
  counts: { source: number; target: number };
  onlyInSource: string[];
  onlyInTarget: string[];
  conflicting: string[];
  identical: number;
  manualReview: boolean;
};
export type ReconciliationReport = {
  generatedAt: string;
  migrations: { source: string[]; target: string[]; checksumMismatches: string[] };
  tables: TableComparison[];
  summary: { tablesWithDifferences: number; missingInTarget: number; conflicts: number; onlyInTarget: number };
  fingerprint: string;
};

function ident(name: string) {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw Error(`Unsafe identifier: ${name}`);
  return `"${name}"`;
}

async function readOnly<T>(db: Database, fn: (tx: Sql) => Promise<T>) {
  return db.transaction(async (tx) => {
    await tx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    return fn(tx);
  });
}

async function tableShape(tx: Sql, table: string) {
  const columns = (await tx.query<{ column_name: string; data_type: string }>(
    `SELECT column_name,data_type FROM information_schema.columns
     WHERE table_schema=current_schema() AND table_name=$1 ORDER BY ordinal_position`, [table])).rows;
  if (!columns.length) return null;
  const pk = (await tx.query<{ column_name: string }>(
    `SELECT a.attname AS column_name FROM pg_index i
     JOIN pg_class c ON c.oid=i.indrelid JOIN pg_namespace n ON n.oid=c.relnamespace
     JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum=ANY(i.indkey)
     WHERE i.indisprimary AND c.relname=$1 AND n.nspname=current_schema()
     ORDER BY array_position(i.indkey::int2[], a.attnum)`, [table])).rows.map((r) => r.column_name);
  return { columns: columns.map((c) => `${c.column_name}:${c.data_type}`), pk };
}

async function fingerprints(tx: Sql, table: string, pk: string[], columns: string[]) {
  const key = pk.length ? pk.map((c) => `${ident(c)}::text`).join(` || '|' || `) : `md5(t::text)`;
  // Hash only the shared column list so an added nullable column on one side
  // does not mark every row as conflicting; the schema flag reports it instead.
  const body = columns.map((c) => `coalesce(${ident(c)}::text,'\\N')`).join(` || chr(31) || `);
  const rows = (await tx.query<{ k: string; h: string }>(`SELECT ${key} AS k, md5(${body}) AS h FROM ${ident(table)} t`)).rows;
  return new Map(rows.map((r) => [r.k, r.h]));
}

async function migrations(tx: Sql) {
  try { return (await tx.query<{ name: string; checksum: string }>('SELECT name,checksum FROM schema_migrations ORDER BY name')).rows; }
  catch { return []; }
}

type Shape = Awaited<ReturnType<typeof tableShape>>;
async function shapes(db: Database, tables: readonly string[]) {
  return readOnly(db, async (tx) => {
    const out = new Map<string, Shape>();
    for (const table of tables) out.set(table, await tableShape(tx, table));
    return out;
  });
}
// Each side is read in its own REPEATABLE READ, READ ONLY snapshot.
function collect(db: Database, tables: readonly string[], partner: Map<string, Shape>) {
  return readOnly(db, async (tx) => {
    const out = { shapes: new Map<string, Shape>(), data: new Map<string, Map<string, string>>(), migrations: await migrations(tx) };
    for (const table of tables) {
      const shape = await tableShape(tx, table); out.shapes.set(table, shape);
      if (!shape) continue;
      const other = partner.get(table);
      const shared = (other ? shape.columns.filter((c) => other.columns.includes(c)) : shape.columns).map((c) => c.split(':')[0]);
      out.data.set(table, await fingerprints(tx, table, shape.pk, shared));
    }
    return out;
  });
}

export async function reconcile(source: Database, target: Database, tables: readonly string[] = RECONCILED_TABLES, now = new Date()): Promise<ReconciliationReport> {
  const [srcShapes, dstShapes] = await Promise.all([shapes(source, tables), shapes(target, tables)]);
  const [left, right] = await Promise.all([collect(source, tables, dstShapes), collect(target, tables, srcShapes)]);

  const report: TableComparison[] = tables.map((table) => {
    const ls = left.shapes.get(table), rs = right.shapes.get(table);
    const l = left.data.get(table) ?? new Map(), r = right.data.get(table) ?? new Map();
    const onlyInSource: string[] = [], onlyInTarget: string[] = [], conflicting: string[] = [];
    let identical = 0;
    for (const [k, h] of l) { const other = r.get(k); if (other === undefined) onlyInSource.push(k); else if (other !== h) conflicting.push(k); else identical++; }
    for (const k of r.keys()) if (!l.has(k)) onlyInTarget.push(k);
    return {
      table,
      present: { source: !!ls, target: !!rs },
      schemaMatches: !!ls && !!rs && ls.columns.join(',') === rs.columns.join(',') && ls.pk.join(',') === rs.pk.join(','),
      counts: { source: l.size, target: r.size },
      onlyInSource: onlyInSource.sort(), onlyInTarget: onlyInTarget.sort(), conflicting: conflicting.sort(),
      identical, manualReview: MANUAL_REVIEW_TABLES.has(table),
    };
  });
  const srcM = new Map(left.migrations.map((m) => [m.name, m.checksum]));
  const dstM = new Map(right.migrations.map((m) => [m.name, m.checksum]));
  const checksumMismatches = [...srcM].filter(([n, c]) => dstM.has(n) && dstM.get(n) !== c).map(([n]) => n);
  const summary = {
    tablesWithDifferences: report.filter((t) => !t.schemaMatches || t.onlyInSource.length || t.onlyInTarget.length || t.conflicting.length).length,
    missingInTarget: report.reduce((n, t) => n + t.onlyInSource.length, 0),
    conflicts: report.reduce((n, t) => n + t.conflicting.length, 0),
    onlyInTarget: report.reduce((n, t) => n + t.onlyInTarget.length, 0),
  };
  const body = { migrations: { source: [...srcM.keys()], target: [...dstM.keys()], checksumMismatches }, tables: report, summary };
  return { generatedAt: now.toISOString(), ...body, fingerprint: createHash('sha256').update(JSON.stringify(body)).digest('hex') };
}
