import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { testDatabase } from './database.ts';
import { migrate, checkDatabase } from '../src/lib/server/migrations.ts';
import { reviews, authorName } from '../src/lib/server/reviews.ts';
import { handleIdentity } from '../src/lib/server/http-identity.ts';
import { digest, token } from '../src/lib/server/security.ts';
import { storeSlug } from '../src/lib/store-slug.ts';
import type { Database } from '../src/lib/server/database.ts';

const settings = { origin: 'http://localhost', outboxKey: 'ab'.repeat(32), secure: false } as never;
async function account(db: Database, role: string, fullName = '') {
  const id = randomUUID(), secret = token();
  await db.query('INSERT INTO users(id,email,password_hash,email_verified_at,full_name) VALUES($1,$2,$3,now(),$4)', [id, `${id}@example.com`, 'fixture-no-login', fullName]);
  await db.query('INSERT INTO user_roles(user_id,role) VALUES($1,$2)', [id, role]);
  await db.query("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')", [digest(secret), id]);
  if (role === 'vendor') await db.query("INSERT INTO vendor_applications(id,user_id,business_name,status,reviewed_at) VALUES($1,$2,'Ada Blooms','approved',now())", [randomUUID(), id]);
  return { id, secret };
}
async function order(db: Database, customer: string, vendor: string, variant: string, state = 'delivered') {
  const id = randomUUID(), paid = !['checking_availability', 'cancelled'].includes(state);
  await db.query(`INSERT INTO order_requests(id,customer_id,vendor_id,product_variant_id,quantity,state,total_kobo,accepted_total_kobo,payment_verified)
    VALUES($1,$2,$3,$4,1,$5,10000,$6,$7)`, [id, customer, vendor, variant, state, paid ? 10000 : null, paid]);
  return id;
}
async function call(db: Database, method: string, path: string, secret?: string, json?: unknown) {
  const req = new Request(`http://localhost/api/${path}`, { method, headers: { ...(secret ? { cookie: `fendor_session=${secret}` } : {}), ...(json ? { 'content-type': 'application/json', origin: 'http://localhost' } : {}) }, body: json ? JSON.stringify(json) : undefined });
  const res = await handleIdentity(req, path.split('?')[0].split('/'), { db, settings });
  return { status: res.status, body: await res.json() as Record<string, any> };
}

test('author names are shortened and never expose contact details', () => {
  assert.equal(authorName('Adaeze Chioma Okafor'), 'Adaeze O.');
  assert.equal(authorName('  Tunde  '), 'Tunde');
  assert.equal(authorName(''), 'Fendora customer');
  assert.equal(authorName(null), 'Fendora customer');
  assert.equal(authorName('Ọlá ẹniolá'), 'Ọlá Ẹ.');
});

test('only delivered buyers review, once per order; admins take reviews down', async () => {
  const db = await testDatabase(); await migrate(db, resolve('../../server/db')); await checkDatabase(db);
  try {
    const vendor = await account(db, 'vendor'), buyer = await account(db, 'customer', 'Adaeze Okafor'), stranger = await account(db, 'customer', 'Bola Ade'), admin = await account(db, 'admin');
    const product = randomUUID(), variant = randomUUID();
    await db.query("INSERT INTO products(id,vendor_user_id,title,status) VALUES($1,$2,'Rose bouquet','approved')", [product, vendor.id]);
    await db.query("INSERT INTO product_variants(id,product_id,vendor_user_id,sku,price_kobo,stock_quantity) VALUES($1,$2,$3,'ROSE',10000,5)", [variant, product, vendor.id]);
    const delivered = await order(db, buyer.id, vendor.id, variant), pending = await order(db, buyer.id, vendor.id, variant, 'out_for_delivery');
    const slug = storeSlug('Ada Blooms', vendor.id);

    // Nothing yet.
    let page = await call(db, 'GET', `products/${product}/reviews`);
    assert.equal(page.status, 200);
    assert.deepEqual(page.body.summary, { average: null, count: 0, breakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });

    // Eligibility.
    assert.equal((await call(db, 'GET', `reviews/orders/${delivered}`)).status, 401);
    assert.equal((await call(db, 'GET', `reviews/orders/${delivered}`, buyer.secret)).body.eligible, true);
    assert.equal((await call(db, 'GET', `reviews/orders/${pending}`, buyer.secret)).body.eligible, false);
    assert.equal((await call(db, 'POST', `reviews/orders/${pending}`, buyer.secret, { rating: 5 })).body.error.code, 'NOT_DELIVERED');
    assert.equal((await call(db, 'POST', `reviews/orders/${delivered}`, stranger.secret, { rating: 1, body: 'never bought it' })).status, 404, 'other customers cannot review this order');
    assert.equal((await call(db, 'POST', `reviews/orders/${delivered}`, vendor.secret, { rating: 5 })).status, 403, 'vendors cannot review');
    for (const bad of [{ rating: 0 }, { rating: 6 }, { rating: 4.5 }, { rating: '5' }, { rating: 5, body: 'x'.repeat(1001) }])
      assert.equal((await call(db, 'POST', `reviews/orders/${delivered}`, buyer.secret, bad)).body.error.code, 'INVALID_INPUT');
    assert.equal((await call(db, 'POST', `reviews/orders/${delivered}`, buyer.secret, { rating: 5, orderId: delivered })).body.error.code, 'UNKNOWN_FIELD');

    // Create, then edit (one review per order).
    let saved = await call(db, 'POST', `reviews/orders/${delivered}`, buyer.secret, { rating: 4, body: '  Lovely flowers,\u0007 arrived fresh.  ' });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.review.body, 'Lovely flowers, arrived fresh.');
    assert.equal(saved.body.review.version, 0);
    assert.equal((await call(db, 'POST', `reviews/orders/${delivered}`, buyer.secret, { rating: 5, version: 3 })).body.error.code, 'STALE_VERSION');
    saved = await call(db, 'POST', `reviews/orders/${delivered}`, buyer.secret, { rating: 5, body: 'Lovely flowers, arrived fresh.', version: 0 });
    assert.equal(saved.body.review.rating, 5);
    assert.equal(saved.body.review.version, 1);
    assert.equal(Number((await db.query<{ n: number }>('SELECT count(*)::int AS n FROM product_reviews')).rows[0].n), 1);
    assert.equal(Number((await db.query<{ n: number }>("SELECT count(*)::int AS n FROM notifications WHERE user_id=$1 AND dedupe_key LIKE 'review:%'", [vendor.id])).rows[0].n), 1, 'vendor told once');

    // Public product and store pages.
    page = await call(db, 'GET', `products/${product}/reviews`);
    assert.deepEqual(page.body.summary, { average: 5, count: 1, breakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 1 } });
    assert.equal(page.body.reviews[0].author, 'Adaeze O.');
    const store = await call(db, 'GET', `stores/${slug}/reviews`);
    assert.equal(store.body.summary.count, 1);
    assert.deepEqual(store.body.reviews[0].product, { id: product, title: 'Rose bouquet' });
    const serialised = JSON.stringify([page.body, store.body]);
    for (const secret of [buyer.id, vendor.id, delivered, '@example.com', 'Okafor']) assert.equal(serialised.includes(secret), false, secret);
    const view = await db.query<{ average_rating: string; review_count: number }>('SELECT average_rating,review_count FROM product_rating_summary WHERE product_id=$1', [product]);
    assert.deepEqual([Number(view.rows[0].average_rating), view.rows[0].review_count], [5, 1]);
    assert.equal((await call(db, 'GET', 'vendor/reviews', vendor.secret)).body.reviews.length, 1);
    assert.equal((await call(db, 'GET', 'stores/not-a-store/reviews')).status, 404);
    assert.equal((await call(db, 'GET', `products/${product}/reviews?limit=500`)).status, 400);

    // Admin takedown and restore.
    assert.equal((await call(db, 'GET', 'admin/reviews', buyer.secret)).status, 403);
    const queue = await call(db, 'GET', 'admin/reviews', admin.secret);
    const target = queue.body.reviews[0];
    assert.equal(target.orderId, delivered);
    assert.equal((await call(db, 'POST', `admin/reviews/${target.id}/remove`, vendor.secret, { version: target.version, note: 'vendor wants it gone' })).status, 403, 'vendors cannot remove reviews');
    assert.equal((await call(db, 'POST', `admin/reviews/${target.id}/remove`, admin.secret, { version: target.version, note: 'no' })).body.error.code, 'INVALID_INPUT');
    const removed = await call(db, 'POST', `admin/reviews/${target.id}/remove`, admin.secret, { version: target.version, note: 'Contains personal details' });
    assert.equal(removed.body.review.status, 'removed');
    assert.equal((await call(db, 'POST', `admin/reviews/${target.id}/remove`, admin.secret, { version: target.version, note: 'Contains personal details' })).body.error.code, 'STALE_VERSION');
    assert.equal((await call(db, 'GET', `products/${product}/reviews`)).body.summary.count, 0);
    assert.equal((await db.query('SELECT 1 FROM product_rating_summary WHERE product_id=$1', [product])).rows.length, 0);
    assert.equal((await call(db, 'GET', 'admin/reviews?status=removed', admin.secret)).body.reviews.length, 1);
    assert.equal((await call(db, 'POST', `reviews/orders/${delivered}`, buyer.secret, { rating: 5 })).body.error.code, 'REVIEW_REMOVED');
    assert.equal((await call(db, 'POST', `admin/reviews/${target.id}/restore`, admin.secret, { version: removed.body.review.version, note: 'Customer edited out details' })).body.review.status, 'published');
    assert.equal((await call(db, 'GET', `products/${product}/reviews`)).body.summary.count, 1);
    const actions = (await db.query<{ action: string }>("SELECT action FROM operation_audit WHERE action LIKE 'review_%' ORDER BY created_at")).rows.map(r => r.action);
    assert.deepEqual(actions.sort(), ['review_created', 'review_removed', 'review_restored', 'review_updated']);

    // Hidden products and suspended stores hide their reviews.
    await db.query("UPDATE products SET status='paused' WHERE id=$1", [product]);
    assert.equal((await call(db, 'GET', `products/${product}/reviews`)).status, 404);
    assert.equal((await call(db, 'GET', `stores/${slug}/reviews`)).body.reviews.length, 0);
    await db.query("UPDATE vendor_applications SET status='suspended' WHERE user_id=$1", [vendor.id]);
    assert.equal((await call(db, 'GET', `stores/${slug}/reviews`)).status, 404);
  } finally { await db.close(); }
});
