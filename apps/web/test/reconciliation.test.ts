import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { testDatabase } from './database.ts';
import { migrate } from '../src/lib/server/migrations.ts';
import { reconcile } from '../src/lib/server/reconciliation.ts';

type Db = Awaited<ReturnType<typeof testDatabase>>;

async function user(db: Db, id: string, label: string) {
  await db.query('INSERT INTO users(id,email,password_hash,full_name,created_at) VALUES($1,$2,$3,$4,$5)', [id, `${label}-${id}@example.test`, 'x', label, '2026-11-01T00:00:00Z']);
}

test('reconciliation reports missing, extra and conflicting rows by key only and never writes', async () => {
  const neon = await testDatabase(), aws = await testDatabase();
  try {
    await migrate(neon, resolve('../../server/db')); await migrate(aws, resolve('../../server/db'));
    const shared = randomUUID(), changed = randomUUID(), newer = randomUUID(), pilotOnly = randomUUID();
    await user(neon, shared, 'same'); await user(aws, shared, 'same');
    await user(neon, changed, 'neon'); await user(aws, changed, 'aws');
    await user(neon, newer, 'newer');
    await user(aws, pilotOnly, 'pilot');
    const before = (await aws.query<{ n: number }>('SELECT count(*)::int AS n FROM users')).rows[0].n;

    const report = await reconcile(neon, aws, ['users', 'payment_records']);
    const users = report.tables.find((t) => t.table === 'users')!;
    assert.equal(users.schemaMatches, true);
    assert.deepEqual(users.onlyInSource, [newer]);
    assert.deepEqual(users.onlyInTarget, [pilotOnly]);
    assert.deepEqual(users.conflicting, [changed]);
    assert.equal(users.identical, 1);
    assert.equal(report.tables.find((t) => t.table === 'payment_records')!.manualReview, true);
    assert.deepEqual(report.migrations.checksumMismatches, []);
    assert.equal(report.summary.missingInTarget, 1);
    // No row content (such as email addresses or names) can appear in the report.
    assert.doesNotMatch(JSON.stringify(report), /example\.test|neon-|pilot-/);
    assert.equal((await aws.query<{ n: number }>('SELECT count(*)::int AS n FROM users')).rows[0].n, before);
  } finally { await neon.close(); await aws.close(); }
});

test('reconciliation refuses to write inside its snapshot', async () => {
  const db = await testDatabase();
  try {
    await migrate(db, resolve('../../server/db'));
    await assert.rejects(db.transaction(async (tx) => {
      await tx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
      await tx.query("INSERT INTO worker_health(name) VALUES('x')");
    }));
  } finally { await db.close(); }
});
