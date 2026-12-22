import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture } from './order-fixture.ts';
import { vendorProfile } from '../src/lib/server/vendor-profile.ts';
import { identity } from '../src/lib/server/identity.ts';
import { operationsResponse } from '../src/lib/server/http-operations.ts';
import { seal } from '../src/lib/server/security.ts';

const key = 'ab'.repeat(32), origin = 'https://fendora.test';
const details = { phone: '+2348012345678', backupPhone: '+2348098765432', pickupAddress: '12 Market Road, Wuse 2, near the bank' };
type F = Awaited<ReturnType<typeof fixture>>;
const row = async (f: F) => (await f.db.query<{ document_id: string | null; version: number }>('SELECT document_id,version FROM vendor_profiles WHERE user_id=$1', [f.vendor.id])).rows[0];
const status = async (f: F) => (await f.db.query<{ status: string }>('SELECT status FROM vendor_applications WHERE user_id=$1', [f.vendor.id])).rows[0].status;
async function upload(f: F, owner: string, state: string) {
  const id = randomUUID();
  await f.db.query("INSERT INTO uploads(id,owner_id,purpose,payload,bytes,status) VALUES($1,$2,'document',$3,1,$4)", [id, owner, seal('fixture', key), state]);
  return id;
}

// Founder decision 2026-12-22: riders need pickup details, so they save without waiting for a document.
test('a vendor saves and corrects pickup details without a document and keeps the store', async () => {
  const f = await fixture();
  try {
    await f.db.query('DELETE FROM vendor_profiles WHERE user_id=$1', [f.vendor.id]);
    const svc = vendorProfile(f.db, key, origin);
    assert.deepEqual(await svc.save(f.vendor.secret, { version: 0, ...details }), { version: 1, reviewRequired: false, documentPending: false });
    const fixed = await svc.save(f.vendor.secret, { version: 1, ...details, pickupAddress: '14 Market Road, Wuse 2, near the bank' });
    assert.equal(fixed.reviewRequired, false);
    assert.equal(await status(f), 'approved');
    assert.equal((await svc.read(f.vendor.secret) as unknown as typeof details).pickupAddress, '14 Market Road, Wuse 2, near the bank');
    await assert.rejects(svc.save(f.vendor.secret, { version: 2, ...details, pickupAddress: 'Abuja' }), { status: 400 });
    await assert.rejects(svc.save(f.customer.secret, { version: 0, ...details }), { code: 'APPLICATION_REQUIRED' });
  } finally { await f.db.close(); }
});

test('a pending document never blocks the save, connects once approved, and then protects the details', async () => {
  const f = await fixture();
  try {
    await f.db.query('DELETE FROM vendor_profiles WHERE user_id=$1', [f.vendor.id]);
    const svc = vendorProfile(f.db, key, origin), doc = await upload(f, f.vendor.id, 'pending');
    assert.equal((await svc.save(f.vendor.secret, { version: 0, ...details, documentId: doc })).documentPending, true);
    assert.equal((await row(f)).document_id, null);
    await f.db.query("UPDATE uploads SET status='approved' WHERE id=$1", [doc]);
    assert.equal((await svc.save(f.vendor.secret, { version: 1, ...details, documentId: doc })).reviewRequired, false);
    assert.equal((await row(f)).document_id, doc);
    // Leaving the document out keeps the connected one, and a verified vendor's change still goes to review.
    assert.equal((await svc.save(f.vendor.secret, { version: 2, ...details })).reviewRequired, false);
    assert.equal((await row(f)).document_id, doc);
    for (const bad of [await upload(f, f.vendor.id, 'rejected'), await upload(f, f.outsider.id, 'approved')])
      await assert.rejects(svc.save(f.vendor.secret, { version: 3, ...details, documentId: bad }), { code: 'DOCUMENT_REQUIRED' });
    assert.equal((await svc.save(f.vendor.secret, { version: 3, ...details, pickupAddress: '99 Another Street, Garki' })).reviewRequired, true);
    assert.equal(await status(f), 'changes_requested');
  } finally { await f.db.close(); }
});

test('admins see who is missing a pickup address, and the address only on request', async () => {
  const f = await fixture();
  try {
    await f.db.query('DELETE FROM vendor_profiles WHERE user_id=$1', [f.vendor.id]);
    await f.db.query("UPDATE users SET phone_e164='+2348011112222' WHERE id=$1", [f.vendor.id]);
    const list = async () => (await identity(f.db, { outboxKey: key, origin }).applications(f.admin.secret) as Record<string, unknown>[]).find(a => a.user_id === f.vendor.id)!;
    let mine = await list();
    assert.deepEqual([mine.pickup_saved, mine.pickup_area, mine.live_products, mine.contact_phone], [false, null, 1, '+2348011112222']);
    await f.db.query("INSERT INTO vendor_pickup_areas(vendor_user_id,area) VALUES($1,'Wuse 2')", [f.vendor.id]);
    await vendorProfile(f.db, key, origin).save(f.vendor.secret, { version: 0, ...details });
    mine = await list();
    assert.deepEqual([mine.pickup_saved, mine.pickup_area, mine.contact_phone], [true, 'Wuse 2', null]);
    assert.ok(!JSON.stringify(mine).includes('Market Road'));
    const read = (secret: string) => operationsResponse(new Request(`http://x/api/admin/vendor-profiles/${f.vendor.id}`), ['admin', 'vendor-profiles', f.vendor.id], f.db, secret, new Headers(), { outboxKey: key, origin });
    assert.equal((await (await read(f.admin.secret))!.json()).pickupAddress, details.pickupAddress);
    await assert.rejects(read(f.outsider.secret), { status: 403 });
    await assert.rejects(identity(f.db, { outboxKey: key, origin }).applications(f.vendor.secret), { status: 403 });
  } finally { await f.db.close(); }
});
