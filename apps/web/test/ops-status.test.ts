import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { testDatabase } from './database.ts';
import { migrate } from '../src/lib/server/migrations.ts';
import { opsStatus } from '../src/lib/server/ops-status.ts';

test('ops status is degraded until the operations worker has succeeded recently, and exposes only counts', async () => {
  const db = await testDatabase();
  try {
    await migrate(db, resolve('../../server/db'));
    const never = await opsStatus(db);
    assert.equal(never.status, 'degraded');
    assert.equal(never.signals.find((s) => s.name === 'workerSuccessAgeMinutes')?.breached, true);

    await db.query("INSERT INTO worker_health(name,last_succeeded) VALUES('operations',now()-interval '2 minutes')");
    const healthy = await opsStatus(db);
    assert.equal(healthy.status, 'ok', JSON.stringify(healthy.signals));
    for (const signal of healthy.signals) assert.equal(typeof signal.value, 'number');
    assert.deepEqual(Object.keys(healthy).sort(), ['checkedAt', 'signals', 'status']);

    await db.query("UPDATE worker_health SET last_succeeded=now()-interval '45 minutes' WHERE name='operations'");
    assert.equal((await opsStatus(db)).status, 'degraded');
  } finally { await db.close(); }
});
