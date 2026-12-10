import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signaturePicks } from '../src/lib/client/signature-picks.ts';
import type { StoreProduct } from '../src/lib/client/marketplace.ts';

const product = (id: string, extra: Partial<StoreProduct> = {}) => ({ id, title: id, description: '', category: 'cakes', imagePath: `/img/${id}`, variantId: `v-${id}`, priceKobo: 100000, compareAtKobo: null, currency: 'NGN', vendor: { name: 'Store', storeSlug: 'store-abc123' }, flashSale: null, badge: null, ...extra }) as StoreProduct;

test('signature picks need at least five products and three photos', () => {
  assert.deepEqual(signaturePicks([1, 2, 3, 4].map((n) => product(`p${n}`))), []);
  const fewPhotos = [1, 2, 3, 4, 5].map((n) => product(`p${n}`, { imagePath: n < 3 ? `/img/${n}` : null }));
  assert.deepEqual(signaturePicks(fewPhotos), []);
});

test('signature picks put bestsellers, then sale items, then store order first', () => {
  const list = [product('a'), product('b'), product('c', { compareAtKobo: 150000 }), product('d', { badge: 'bestseller' }), product('e', { imagePath: null, badge: 'bestseller' }), product('f')];
  assert.deepEqual(signaturePicks(list).map((p) => p.id), ['d', 'c', 'a']);
});
