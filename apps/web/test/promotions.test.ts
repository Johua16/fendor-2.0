import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture } from './order-fixture.ts';
import { checkout } from '../src/lib/server/checkout.ts';
import { promotions } from '../src/lib/server/promotions.ts';
import { catalogue } from '../src/lib/server/catalogue.ts';
import { salePrice, promoDiscount } from '../src/lib/promotion-pricing.ts';

const hour = 3600000;
const iso = (offset: number) => new Date(Date.now() + offset).toISOString();
type Details = { totalKobo: number; productSubtotalKobo: number; discountKobo?: number; promoCode?: string; flashSale?: { savedKobo: number } };

async function quoted(f: Awaited<ReturnType<typeof fixture>>, promoCode?: string, customer = f.customer) {
  const p = checkout(f.db);
  let order = await f.api.create(customer.secret, f.input());
  order = await f.api.change(f.vendor.secret, order.id, { version: order.version }, 'reserve');
  await f.seedDelivery(order.id);
  await f.db.query('UPDATE delivery_zones SET fee_kobo=100000');
  await f.db.query("INSERT INTO packaging_options(id,name,price_kobo) VALUES('wrap','Gift wrap',50000) ON CONFLICT DO NOTHING");
  await p.change(customer.secret, order.id, { version: order.version, packagingId: 'wrap', ...(promoCode ? { promoCode } : {}) }, 'auto-quote');
  return { order, summary: await p.summary(customer.secret, order.id), p };
}

test('pricing helpers round down to whole naira and keep ₦100 of product value', () => {
  assert.equal(salePrice(1000000, 25), 750000);
  assert.equal(salePrice(999950, 10), 899900);
  assert.equal(salePrice(10000, 90), 1000);
  assert.equal(promoDiscount({ kind: 'percent', value: 10 }, 500000), 50000);
  assert.equal(promoDiscount({ kind: 'fixed', value: 1000000 }, 500000), 490000);
  assert.equal(promoDiscount({ kind: 'fixed', value: 500 }, 10000), 0);
});

test('vendor flash sale lowers the shown price and the quoted price, and survives the sale ending', async () => {
  const f = await fixture();
  try {
    await f.db.query('UPDATE product_variants SET price_kobo=1000000,stock_quantity=5');
    const promo = promotions(f.db);
    await assert.rejects(promo.createFlashSale(f.outsider.secret, 'vendor', { title: 'Weekend', percentOff: 20, startsAt: iso(-hour), endsAt: iso(hour), productIds: [f.productId] }), { code: 'INVALID_INPUT' });
    await assert.rejects(promo.createFlashSale(f.vendor.secret, 'vendor', { title: 'Too big', percentOff: 95, startsAt: iso(-hour), endsAt: iso(hour), productIds: [f.productId] }), { code: 'INVALID_INPUT' });
    const sale = await promo.createFlashSale(f.vendor.secret, 'vendor', { title: 'Weekend', percentOff: 20, startsAt: iso(-hour), endsAt: iso(hour), productIds: [f.productId] });
    const shown = await catalogue(f.db).detail(f.productId);
    assert.equal(shown.priceKobo, 800000); assert.equal(shown.compareAtKobo, 1000000); assert.equal(shown.flashSale?.percentOff, 20);
    const managed = await catalogue(f.db).detail(f.productId, f.vendor.secret, 'vendor');
    assert.equal(managed.priceKobo, 1000000, 'vendors keep editing the base price');
    const { order, p } = await quoted(f);
    assert.equal(order.product.unitPriceKobo, 800000);
    // Ending the sale does not change a request made during it.
    await promo.stopFlashSale(f.vendor.secret, 'vendor', sale.id);
    assert.equal((await catalogue(f.db).detail(f.productId)).priceKobo, 1000000);
    const summary = await p.summary(f.customer.secret, order.id);
    const details = summary.quote!.details as Details;
    assert.equal(details.productSubtotalKobo, 800000); assert.equal(details.totalKobo, 950000); assert.equal(details.flashSale?.savedKobo, 200000);
    // A later request pays the regular price.
    const later = await f.api.create(f.customer.secret, f.input());
    assert.equal(later.product.unitPriceKobo, 1000000);
    // Future and other vendors' sales do not apply.
    await promo.createFlashSale(f.vendor.secret, 'vendor', { title: 'Next week', percentOff: 50, startsAt: iso(24 * hour), endsAt: iso(48 * hour), productIds: [f.productId] });
    assert.equal((await catalogue(f.db).detail(f.productId)).priceKobo, 1000000);
  } finally { await f.db.close(); }
});

test('Fendora flash sale applies to any vendor and the biggest live discount wins', async () => {
  const f = await fixture();
  try {
    await f.db.query('UPDATE product_variants SET price_kobo=1000000');
    const promo = promotions(f.db);
    await assert.rejects(promo.createFlashSale(f.customer.secret, 'admin', { title: 'Black Friday', percentOff: 30, startsAt: iso(-hour), endsAt: iso(hour), productIds: [f.productId] }), { code: 'FORBIDDEN' });
    await promo.createFlashSale(f.vendor.secret, 'vendor', { title: 'Vendor deal', percentOff: 10, startsAt: iso(-hour), endsAt: iso(hour), productIds: [f.productId] });
    await promo.createFlashSale(f.admin.secret, 'admin', { title: 'Black Friday', percentOff: 30, startsAt: iso(-hour), endsAt: iso(hour), productIds: [f.productId] });
    const shown = await catalogue(f.db).detail(f.productId);
    assert.equal(shown.priceKobo, 700000); assert.equal(shown.flashSale?.fundedBy, 'fendora');
    const vendorView = await promo.list(f.vendor.secret, 'vendor');
    assert.equal(vendorView.flashSales.length, 1, 'vendors only see their own sales');
    assert.equal((await promo.list(f.admin.secret, 'admin')).flashSales.length, 2);
  } finally { await f.db.close(); }
});

test('promo codes reduce the product subtotal, respect limits and keep checkout totals exact', async () => {
  const f = await fixture();
  try {
    await f.db.query('UPDATE product_variants SET price_kobo=500000,stock_quantity=20');
    const promo = promotions(f.db);
    await promo.createCode(f.vendor.secret, 'vendor', { code: 'gifts10', kind: 'percent', value: 10, maxRedemptions: 1 });
    await assert.rejects(promo.createCode(f.admin.secret, 'admin', { code: 'GIFTS10', kind: 'fixed', value: 100000 }), { code: 'PROMO_EXISTS' });
    await promo.createCode(f.admin.secret, 'admin', { code: 'WELCOME', kind: 'fixed', value: 100000, minSubtotalKobo: 600000 });
    const outsider = await promo.createCode(f.outsider.secret, 'vendor', { code: 'OTHERSHOP', kind: 'percent', value: 50 });
    // Wrong vendor's code, unknown code, and minimum spend are refused without changing the order.
    await assert.rejects(quoted(f, 'OTHERSHOP'), { code: 'PROMO_INVALID' });
    await assert.rejects(quoted(f, 'NOPE123'), { code: 'PROMO_INVALID' });
    await assert.rejects(quoted(f, 'welcome'), { code: 'PROMO_MINIMUM' });
    await assert.rejects(promo.setCodeActive(f.vendor.secret, 'vendor', outsider.id, { active: false }), { code: 'NOT_FOUND' });
    // Valid code: total = 500,000 - 50,000 + packaging 50,000 + delivery 100,000.
    const { order, summary, p } = await quoted(f, ' gifts 10 ');
    const details = summary.quote!.details as Details & { id?: string };
    assert.equal(details.discountKobo, 50000); assert.equal(details.promoCode, 'GIFTS10'); assert.equal(details.totalKobo, 600000);
    // Limit of one: another customer cannot use it while this order holds it.
    await assert.rejects(quoted(f, 'GIFTS10', f.other), { code: 'PROMO_USED_UP' });
    // Re-quoting the same order with the same code is allowed (its own use does not count).
    await p.change(f.customer.secret, order.id, { version: summary.version, packagingId: 'wrap', promoCode: 'GIFTS10' }, 'auto-quote');
    let s = await p.summary(f.customer.secret, order.id);
    assert.equal((s.quote!.details as Details).totalKobo, 600000);
    // Re-quoting without the code releases it for others.
    await p.change(f.customer.secret, order.id, { version: s.version, packagingId: 'wrap' }, 'auto-quote');
    s = await p.summary(f.customer.secret, order.id);
    assert.equal((s.quote!.details as Details).totalKobo, 650000);
    assert.equal((s.quote!.details as Details).discountKobo, undefined);
    const second = await quoted(f, 'GIFTS10', f.other);
    assert.equal((second.summary.quote!.details as Details).totalKobo, 600000);
    // Accepting freezes the discounted total that payment must match.
    const q = second.summary.quote as { id: string; details: Details };
    await second.p.change(f.other.secret, second.order.id, { version: second.summary.version, quoteId: q.id, totalKobo: 600000 }, 'accept-quote');
    const row = (await f.db.query<{ accepted_total_kobo: string }>('SELECT accepted_total_kobo::text FROM order_requests WHERE id=$1', [second.order.id])).rows[0];
    assert.equal(row.accepted_total_kobo, '600000');
    // Paused and expired codes are refused.
    const codes = (await promo.list(f.vendor.secret, 'vendor')).promoCodes as { id: string; code: string; uses: number }[];
    assert.equal(codes.find(c => c.code === 'GIFTS10')?.uses, 1);
    await promo.setCodeActive(f.vendor.secret, 'vendor', codes.find(c => c.code === 'GIFTS10')!.id, { active: false });
    await assert.rejects(quoted(f, 'GIFTS10'), { code: 'PROMO_INVALID' });
    await f.db.query("INSERT INTO promo_codes(id,code,created_by,kind,value,starts_at,ends_at) VALUES($1,'OLDCODE',$2,'percent',5,now()-interval '2 days',now()-interval '1 day')", [randomUUID(), f.admin.id]);
    await assert.rejects(quoted(f, 'OLDCODE'), { code: 'PROMO_EXPIRED' });
  } finally { await f.db.close(); }
});

test('each customer can use a code once', async () => {
  const f = await fixture();
  try {
    await f.db.query('UPDATE product_variants SET price_kobo=500000,stock_quantity=20');
    await promotions(f.db).createCode(f.admin.secret, 'admin', { code: 'ONCE', kind: 'fixed', value: 20000 });
    const first = await quoted(f, 'ONCE');
    assert.equal((first.summary.quote!.details as Details).discountKobo, 20000);
    await assert.rejects(quoted(f, 'ONCE'), { code: 'PROMO_ALREADY_USED' });
  } finally { await f.db.close(); }
});
