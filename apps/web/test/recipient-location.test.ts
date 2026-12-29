import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture } from './order-fixture.ts';
import { unseal } from '../src/lib/server/security.ts';
import { fulfilment } from '../src/lib/server/fulfilment.ts';
import { recipientLocation } from '../src/lib/server/recipient-location.ts';
import { handleIdentity } from '../src/lib/server/http-identity.ts';

const KEY = 'ab'.repeat(32), HERE = { latitude: 9.0801231, longitude: 7.4712352, accuracy: 20 }, ORIGIN = 'https://fendoraworld.com';

test('a recipient shares their place with one signed link, and nobody else can', async () => {
  const before = process.env.LOGISTICS_ENABLED; process.env.LOGISTICS_ENABLED = 'true';
  const f = await fixture();
  try {
    const clock = { shift: 0 }, R = recipientLocation(f.db, KEY, () => Date.now() + clock.shift), D = fulfilment(f.db, KEY), mine = f.customer.secret;
    const zone = randomUUID(), far = randomUUID();
    await f.db.query("INSERT INTO delivery_zones(id,name,state,city) VALUES($1,'Wuse 2','FCT','Abuja'),($2,'Kuje','FCT','Abuja')", [zone, far]);
    const order = await f.api.create(mine, f.input()), id = order.id;
    const details = { zoneId: zone, recipientName: 'Ada Test', phone: '+2348012345678', address: '12 Test Close, Wuse 2', instructions: '' };
    const save = async (over = {}) => D.delivery(mine, id, { version: (await f.api.detail(mine, id, 'customer')).version, ...details, ...over });
    const stored = async () => unseal((await f.db.query<{ private_details: string }>('SELECT private_details FROM order_deliveries WHERE order_id=$1', [id])).rows[0].private_details, KEY) as Record<string, unknown>;

    await assert.rejects(R.link(mine, id), { code: 'DELIVERY_REQUIRED' });
    await save();
    await assert.rejects(R.link(f.other.secret, id), { code: 'NOT_FOUND' });
    await assert.rejects(R.link(undefined, id), { status: 401 });
    const { token } = await R.link(mine, id);
    // The page learns the area and nothing else.
    assert.deepEqual(await R.share(token), { area: 'Wuse 2', open: true, shared: false });

    // Guessed, altered and expired links.
    const flipped = Buffer.from(token, 'base64url'); flipped[25] ^= 1;
    const later = Buffer.from(token, 'base64url'); later.writeUInt32BE(4102444800, 16);
    for (const bad of [undefined, '', 'x'.repeat(48), flipped.toString('base64url'), later.toString('base64url')]) await assert.rejects(R.share(bad, HERE), { code: 'LINK_INVALID' });
    clock.shift = 15 * 86400000; await assert.rejects(R.share(token, HERE), { code: 'LINK_INVALID' }); clock.shift = 0;

    // Bad readings are refused and nothing is saved.
    await assert.rejects(R.share(token, { ...HERE, accuracy: 5000 }), { code: 'LOCATION_TOO_ROUGH' });
    await assert.rejects(R.share(token, { ...HERE, latitude: '9.08' }), { code: 'INVALID_INPUT' });
    await assert.rejects(R.share(token, { ...HERE, latitude: 8.88, longitude: 7.23 }), { code: 'MAP_LOCATION_TOO_FAR' });
    await assert.rejects(R.share(token, { ...HERE, latitude: 51.5, longitude: -0.12 }), { code: 'MAP_LOCATION_TOO_FAR' });
    assert.equal((await stored()).mapPoint, undefined);

    const version = (await f.api.detail(mine, id, 'customer')).version;
    assert.deepEqual(await R.share(token, HERE), { area: 'Wuse 2', open: true, shared: true });
    assert.deepEqual((await stored()).mapPoint, { lat: 9.080123, lng: 7.471235 }); // what booking reads
    assert.equal((await stored()).recipientName, 'Ada Test');
    assert.equal((await f.api.detail(mine, id, 'customer')).version, version); // the customer's open page stays valid

    // The customer learns that it arrived, not where it is. An administrator sees it.
    const seen = await D.read(mine, id, 'customer') as Record<string, unknown>;
    assert.equal(seen.recipientShared, true); assert.ok(!JSON.stringify(seen).includes('9.08')); assert.equal(seen.pointFrom, undefined);
    assert.equal((await D.read(f.admin.secret, id, 'admin') as Record<string, unknown>).mapLocation, '9.080123, 7.471235');

    // Saving again keeps it; changing the recipient drops it and ends the old link.
    await save({ instructions: 'Blue gate' }); assert.ok((await stored()).mapPoint);
    await save({ mapLocation: '9.0765, 7.4685' }); assert.deepEqual((await stored()).mapPoint, { lat: 9.0765, lng: 7.4685 }); assert.equal((await stored()).pointFrom, undefined);
    await R.share(token, HERE);
    await save({ address: '99 Another Street, Wuse 2' }); assert.equal((await stored()).mapPoint, undefined);
    await assert.rejects(R.share(token, HERE), { code: 'LINK_INVALID' });

    // A surprise is never given away.
    await save({ deliveryMode: 'surprise', senderPhone: '+447700900123' });
    await assert.rejects(R.link(mine, id), { code: 'SURPRISE_DELIVERY' });
    await save(); await assert.doesNotReject(R.share(token));
    await save({ deliveryMode: 'surprise', senderPhone: '+447700900123' }); await assert.rejects(R.share(token), { code: 'LINK_INVALID' });
    await save();

    // Over HTTP: no account needed, coordinates only with the token, unknown fields refused.
    const settings = { origin: ORIGIN, outboxKey: KEY, secure: true } as never;
    const post = (path: string, payload: unknown, cookie = '') => handleIdentity(new Request(`${ORIGIN}/api/${path}`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json', cookie }, body: JSON.stringify(payload) }), path.split('/'), { db: f.db, settings });
    const made = await post(`logistics/orders/${id}/location-link`, {}, `fendor_session=${mine}`), link = (await made.json() as { token: string }).token;
    assert.equal(made.status, 200); assert.equal((await post(`logistics/orders/${id}/location-link`, {})).status, 401);
    assert.equal((await post('logistics/recipient-location', { token: link, ...HERE })).status, 200);
    assert.equal((await post('logistics/recipient-location', { token: link, orderId: id })).status, 400);
    assert.equal((await post('logistics/recipient-location', { token: link, latitude: 9.08 })).status, 400);

    // Closed once a rider is booked, or a booking may exist, or the order is over.
    await f.db.query("UPDATE order_requests SET state='cancelled' WHERE id=$1", [id]);
    await assert.rejects(R.share(token, HERE), { code: 'LOCATION_CLOSED' }); assert.equal((await R.share(token)).open, false);
    await assert.rejects(R.link(mine, id), { code: 'LOCATION_CLOSED' });
  } finally { await f.db.close(); if (before === undefined) delete process.env.LOGISTICS_ENABLED; else process.env.LOGISTICS_ENABLED = before; }
});
