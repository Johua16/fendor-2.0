import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickHeroProducts } from '../src/lib/hero-products.ts';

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
