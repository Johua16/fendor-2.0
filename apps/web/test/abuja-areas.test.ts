import { areaCentre, distanceKm } from '../src/lib/logistics/areas.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './order-fixture.ts';
import { ABUJA_AREAS, seedAbujaAreas } from '../scripts/seed-abuja-areas.ts';
import { fulfilment } from '../src/lib/server/fulfilment.ts';

test('Abuja areas: planned first, added once, existing prices updated, listed by name', async () => {
  const f = await fixture();
  try {
    const names = ABUJA_AREAS.flatMap(g => g.areas), total = names.length;
    assert.equal(new Set(names.map(n => n.toLowerCase())).size, total);
    await f.db.query("INSERT INTO delivery_zones(id,name,state,city,fee_kobo) VALUES(gen_random_uuid(),'Wuse','FCT','Abuja',50000),(gen_random_uuid(),'Kubwa phase 2','FCT','Kubwa',NULL)");
    const plan = await seedAbujaAreas(f.db, 'zones', { apply: false });
    assert.equal(plan.add.length, total - 2); assert.equal(plan.reprice.length, 2);
    assert.equal((await fulfilment(f.db, 'ab'.repeat(32)).zones()).length, 2);
    await seedAbujaAreas(f.db, 'zones', { apply: true });
    const again = await seedAbujaAreas(f.db, 'zones', { apply: true });
    assert.deepEqual([again.add.length, again.reprice.length, again.same], [0, 0, total]);
    const fee = async (n: string) => Number((await f.db.query<{ fee_kobo: string }>('SELECT fee_kobo FROM delivery_zones WHERE name=$1', [n])).rows[0].fee_kobo);
    assert.equal(await fee('Giri'), 700000); assert.equal(await fee('Wuse'), 400000); assert.equal(await fee('Kubwa phase 2'), 170000);
    const listed = (await fulfilment(f.db, 'ab'.repeat(32)).zones()).map(z => String((z as { name: string }).name).toLowerCase());
    assert.deepEqual(listed, [...listed].sort());
    await assert.rejects(seedAbujaAreas(f.db, 5000, { only: ['Atlantis'], apply: true }));
  } finally { await f.db.close(); }
});

test('every area customers can choose has a map point, except the ones that could not be placed', () => {
  assert.deepEqual(ABUJA_AREAS.flatMap(g => g.areas).filter(a => !areaCentre(a)), ['Dape', 'Gishiri', 'Aleita', 'Iddo', 'Dobi']);
  for (const a of ABUJA_AREAS.flatMap(g => g.areas)) { const c = areaCentre(a); if (c) assert.ok(c.lat > 8.4 && c.lat < 9.35 && c.lng > 6.8 && c.lng < 7.7, a); }
  assert.ok(distanceKm(areaCentre('Gwagwalada')!, areaCentre('Giri')!) < 12);
});
