import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './order-fixture.ts';
import { vendorStoreStatus } from '../src/lib/server/vendor-store-status.ts';
import { catalogue } from '../src/lib/server/catalogue.ts';
import { operationsResponse } from '../src/lib/server/http-operations.ts';

// Founder decision 2026-12-15: an open/closed switch replaces dated selling windows; open by default.
test('vendors are open by default, even with an expired or missing selling window', async () => {
  const f = await fixture();
  try {
    await f.db.query("UPDATE vendor_profiles SET window_start=now()-interval '10 days',window_end=now()-interval '1 day' WHERE user_id=$1", [f.vendor.id]);
    assert.equal((await vendorStoreStatus(f.db).read(f.vendor.secret)).open, true);
    assert.equal((await f.api.create(f.customer.secret, f.input())).state, 'checking_availability');
    await f.db.query('DELETE FROM vendor_profiles WHERE user_id=$1', [f.vendor.id]);
    await f.db.query('UPDATE product_variants SET stock_quantity=5');
    assert.equal((await f.api.create(f.customer.secret, f.input())).state, 'checking_availability');
  } finally { await f.db.close(); }
});

test('a closed vendor gets no new order requests, and the product says so', async () => {
  const f = await fixture();
  try {
    const svc = vendorStoreStatus(f.db);
    assert.deepEqual(await svc.save(f.vendor.secret, { open: false, version: 0 }), { open: false, version: 1 });
    await assert.rejects(svc.save(f.vendor.secret, { open: true, version: 0 }), { code: 'STALE_VERSION' });
    await assert.rejects(svc.save(f.customer.secret, { open: false, version: 1 }), { status: 403 });
    await assert.rejects(f.api.create(f.customer.secret, f.input()), { code: 'VENDOR_CLOSED' });
    assert.equal((await catalogue(f.db).detail(f.productId)).vendorOpen, false);
    await svc.save(f.vendor.secret, { open: true, version: 1 });
    assert.equal((await catalogue(f.db).detail(f.productId)).vendorOpen, true);
    assert.equal((await f.api.create(f.customer.secret, f.input())).state, 'checking_availability');
  } finally { await f.db.close(); }
});

test('the vendor store-status endpoint reads and switches the store', async () => {
  const f = await fixture();
  try {
    const call = (method: string, body?: unknown) => operationsResponse(new Request('http://x/api/vendor/store-status', { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }),
      ['vendor', 'store-status'], f.db, f.vendor.secret, new Headers(), { outboxKey: 'ab'.repeat(32), origin: 'https://fendora.test' });
    assert.equal((await (await call('GET'))!.json()).open, true);
    assert.deepEqual(await (await call('POST', { open: false, version: 0 }))!.json(), { open: false, version: 1 });
    assert.equal((await (await call('GET'))!.json()).open, false);
    await assert.rejects(call('POST', { open: true, version: 1, extra: 1 }), { code: 'UNKNOWN_FIELD' });
  } finally { await f.db.close(); }
});
