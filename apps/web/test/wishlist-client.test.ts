import assert from 'node:assert/strict';
import test from 'node:test';
import { entryToSavedItem, uploadDeviceSaved, WishlistApiError, getWishlist } from '../src/lib/client/wishlist.ts';

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const saved = (productId: string) => ({ id: `v-${productId}`, productId, variantId: `v-${productId}`, name: 'Gift box', vendor: 'Verified vendor', priceKobo: 1_250_000, art: 'bag', tint: '#ead8c6', option: 'Standard finish' });

test('device-saved products move to the account and gone listings are dropped', async () => {
  const posted: string[] = [];
  const fetcher = (async (_path: string, init?: RequestInit) => {
    const { productId } = JSON.parse(String(init?.body)) as { productId: string };
    posted.push(productId);
    return productId === id(2) ? Response.json({ error: { code: 'NOT_FOUND', message: 'Product not found.' } }, { status: 404 }) : Response.json({ productId, saved: true });
  }) as typeof fetch;
  const done = await uploadDeviceSaved([saved(id(1)), saved(id(2)), saved('legacy-preview')], fetcher);
  assert.deepEqual(posted, [id(1), id(2)], 'legacy preview items are never sent');
  assert.deepEqual(done, [`v-${id(1)}`, `v-${id(2)}`, 'v-legacy-preview']);
});

test('a failed upload keeps the device copy for the next try', async () => {
  const fetcher = (async () => Response.json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Service temporarily unavailable.' } }, { status: 503 })) as unknown as typeof fetch;
  await assert.rejects(uploadDeviceSaved([saved(id(1))], fetcher), WishlistApiError);
});

test('signed-out visitors get a 401 the hook can recognise', async () => {
  const fetcher = (async () => Response.json({ error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue.' } }, { status: 401 })) as unknown as typeof fetch;
  await assert.rejects(getWishlist(fetcher), (error: unknown) => error instanceof WishlistApiError && error.status === 401);
});

test('account entries become cart-ready items and removed listings have none', () => {
  const product = { id: id(1), title: 'Hamper', description: 'x', category: 'hampers', imagePath: null, variantId: id(3), priceKobo: 500000, compareAtKobo: 600000, currency: 'NGN' as const, availability: 'out_of_stock' as const, vendor: { name: 'Test Gifts', storeSlug: 'test-gifts-000000' } };
  const item = entryToSavedItem({ productId: id(1), savedAt: '2026-12-02T00:00:00.000Z', product });
  assert.equal(item?.id, id(3)); assert.equal(item?.productId, id(1)); assert.equal(item?.oldPriceKobo, 600000); assert.equal(item?.vendor, 'Test Gifts');
  assert.equal(entryToSavedItem({ productId: id(1), savedAt: '2026-12-02T00:00:00.000Z', product: null }), null);
});
