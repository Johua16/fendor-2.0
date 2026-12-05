import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { testDatabase } from './database.ts';
import { migrate, checkDatabase } from '../src/lib/server/migrations.ts';
import { catalogue } from '../src/lib/server/catalogue.ts';
import { digest, token } from '../src/lib/server/security.ts';
import { normalisePrice, parseNaira, readShopParams, writeShopParams } from '../src/lib/client/shop-filters.ts';
import type { Database } from '../src/lib/server/database.ts';

async function vendor(db: Database, name: string) {
  const id = randomUUID(), secret = token();
  await db.query('INSERT INTO users(id,email,password_hash,email_verified_at) VALUES($1,$2,$3,now())', [id, `${id}@example.com`, 'fixture-no-login']);
  await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'vendor')", [id]);
  await db.query("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')", [digest(secret), id]);
  await db.query("INSERT INTO vendor_applications(id,user_id,business_name,status) VALUES($1,$2,$3,'approved')", [randomUUID(), id, name]);
  return secret;
}

const base = { description: 'A thoughtful gift prepared by an approved vendor.', imagePath: '/media/catalogue/gift.webp', stockQuantity: 5 };

test('shop search filters by price, matches vendor names and sorts on the server', async () => {
  const db = await testDatabase();
  try {
    await migrate(db, resolve('../../server/db')); await checkDatabase(db);
    const api = catalogue(db);
    const cakes = await vendor(db, 'Mama Cakes Abuja'), blooms = await vendor(db, 'Wuse Blooms');
    const publish = async (secret: string, title: string, category: string, priceKobo: number, sku: string) => {
      const product = await api.create(secret, { ...base, title, category, priceKobo, sku });
      await api.mutate(secret, product.id, { version: 0 }, 'submit');
      return product.id;
    };
    const cake = await publish(cakes, 'Red velvet cake', 'cakes', 1500000, 'C1');
    const roses = await publish(blooms, 'Dozen red roses', 'flowers', 3000000, 'F1');
    const hamper = await publish(blooms, 'Luxury hamper', 'hampers', 7500000, 'H1');
    const list = async (params: Record<string, string>) => api.list(new URLSearchParams(params));
    const ids = async (params: Record<string, string>) => (await list(params)).products.map(p => p.id);

    assert.deepEqual(await ids({ sort: 'price_asc' }), [cake, roses, hamper]);
    assert.deepEqual(await ids({ sort: 'price_desc' }), [hamper, roses, cake]);
    assert.deepEqual(await ids({ sort: 'price_asc', minPriceKobo: '2000000', maxPriceKobo: '7500000' }), [roses, hamper]);
    assert.deepEqual(await ids({ maxPriceKobo: '1499999' }), []);
    assert.deepEqual(new Set(await ids({ q: 'blooms' })), new Set([roses, hamper]), 'search matches the vendor business name');
    assert.deepEqual(await ids({ q: 'RED VELVET' }), [cake]);
    assert.deepEqual(await ids({ q: 'thoughtful', category: 'flowers' }), [roses], 'search matches descriptions');
    assert.equal((await ids({ sort: 'popular' })).length, 3);
    assert.equal((await ids({ sort: 'newest' })).length, 3);

    // Sorted results page by position.
    const first = await list({ sort: 'price_asc', limit: '2' });
    assert.deepEqual(first.products.map(p => p.id), [cake, roses]);
    assert.equal(first.nextCursor, '2');
    const second = await list({ sort: 'price_asc', limit: '2', after: first.nextCursor! });
    assert.deepEqual(second.products.map(p => p.id), [hamper]);
    assert.equal(second.nextCursor, null);

    // With the reviews migration applied but no reviews yet, nothing is invented.
    const unrated = await list({});
    assert.equal(unrated.ratingsAvailable, true);
    assert.equal((unrated.products[0] as { rating?: unknown }).rating, null);
    assert.deepEqual(await ids({ minRating: '4' }), []);
    assert.equal((await ids({ sort: 'rating' })).length, 3, 'rating sort with no reviews falls back to popularity');

    await db.exec(`DROP VIEW product_rating_summary;
      CREATE TABLE test_ratings(product_id uuid, average_rating numeric, review_count integer);
      CREATE VIEW product_rating_summary AS SELECT product_id,average_rating,review_count FROM test_ratings`);
    await db.query('INSERT INTO test_ratings VALUES($1,4.5,8),($2,3.2,3)', [roses, cake]);
    const rated = await list({ sort: 'rating' });
    assert.equal(rated.ratingsAvailable, true);
    assert.deepEqual(rated.products.map(p => p.id), [roses, cake, hamper]);
    assert.deepEqual((rated.products[0] as { rating?: unknown }).rating, { average: 4.5, count: 8 });
    assert.equal((rated.products[2] as { rating?: unknown }).rating, null);
    assert.deepEqual(await ids({ minRating: '4' }), [roses]);
    assert.deepEqual(new Set(await ids({ minRating: '3' })), new Set([roses, cake]));

    const invalid: Record<string, string>[] = [{ sort: 'cheapest' }, { minPriceKobo: '-1' }, { maxPriceKobo: '1.5' }, { minRating: '6' }, { minPriceKobo: '500', maxPriceKobo: '100' }, { sort: 'price_asc', after: 'abc' }, { after: '10' }];
    for (const bad of invalid) {
      await assert.rejects(list(bad), { code: 'INVALID_INPUT' }, JSON.stringify(bad));
    }
  } finally { await db.close(); }
});

test('shop filters round-trip through the address bar', () => {
  assert.equal(parseNaira('₦25,000'), 25000);
  assert.equal(parseNaira(''), null);
  assert.equal(parseNaira('abc'), null);
  assert.deepEqual(normalisePrice(50000, 10000), { min: 10000, max: 50000 });
  const filters = { q: 'cake', category: 'cakes', sort: 'price_asc' as const, price: { min: 10000, max: 25000 }, minRating: 4 };
  const search = writeShopParams(filters);
  assert.equal(search, '?q=cake&category=cakes&sort=price_asc&min=10000&max=25000&rating=4');
  assert.deepEqual(readShopParams(search), filters);
  assert.equal(writeShopParams({ q: '', category: '', sort: 'popular', price: { min: null, max: null }, minRating: 0 }), '');
  assert.deepEqual(readShopParams('?category=weapons&sort=random&rating=5&min=x'), { q: '', category: '', sort: 'popular', price: { min: null, max: null }, minRating: 0 });
});
