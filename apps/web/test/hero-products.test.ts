import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heroRotation, msUntilNextRotation, pickHeroProducts } from '../src/lib/hero-products.ts';

const p = (id: string, vendor: string, imagePath: string | null = `/img/${id}.webp`) => ({ id, name: `Gift ${id}`, vendor, imagePath });

test('hero prefers one photo per vendor, then fills from the same vendors', () => {
  const picked = pickHeroProducts([p('a', 'V1'), p('b', 'V1'), p('c', 'V2'), p('d', 'V3')], 3);
  assert.deepEqual(picked.map((x) => x.id), ['a', 'c', 'd']);
  const fill = pickHeroProducts([p('a', 'V1'), p('b', 'V1'), p('c', 'V2')], 3);
  assert.deepEqual(fill.map((x) => x.id), ['a', 'c', 'b']);
});

test('hero skips products without a photo and keeps stock photos when there are none', () => {
  assert.deepEqual(pickHeroProducts([p('a', 'V1', null), p('b', 'V2')], 3).map((x) => x.id), ['b']);
  assert.deepEqual(pickHeroProducts([], 3), []);
});

test('hero shows the next set of vendor photos in each 5-hour window, wrapping round', () => {
  const all = [p('a', 'V1'), p('b', 'V1'), p('c', 'V2'), p('d', 'V3'), p('e', 'V2'), p('f', 'V4'), p('g', 'V5')];
  // Line-up: a c d f g (first photos) then b e (second photos).
  assert.deepEqual(pickHeroProducts(all, 3, 0).map((x) => x.id), ['a', 'c', 'd']);
  assert.deepEqual(pickHeroProducts(all, 3, 1).map((x) => x.id), ['f', 'g', 'b']);
  assert.deepEqual(pickHeroProducts(all, 3, 2).map((x) => x.id), ['e', 'a', 'c']);
});

test('with only a few photos the same ones stay but the first slide changes', () => {
  const few = [p('a', 'V1'), p('b', 'V2')];
  assert.deepEqual(pickHeroProducts(few, 3, 1).map((x) => x.id), ['b', 'a']);
});

test('rotation windows are 5 hours long', () => {
  const fiveHours = 5 * 60 * 60 * 1000;
  assert.equal(heroRotation(fiveHours - 1), 0);
  assert.equal(heroRotation(fiveHours), 1);
  assert.equal(msUntilNextRotation(fiveHours + 1000), fiveHours - 1000);
});
