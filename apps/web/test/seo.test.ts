import test from 'node:test';
import assert from 'node:assert/strict';
import { breadcrumbJsonLd, isPrivatePath, jsonLdScript, organizationJsonLd, plainText, productJsonLd, robotsHeaderFor, seoCategory, type SeoProduct } from '../src/lib/seo.ts';

const product: SeoProduct = {
  id: '11111111-2222-4333-8444-555555555555', title: 'Red roses', description: 'A dozen   red roses.\nHand tied.', category: 'flowers',
  imagePath: '/api/media/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', priceKobo: 2500000, currency: 'NGN', availability: 'confirmation_required',
  vendor: { name: 'Bloom Abuja', storeSlug: 'bloom-abuja-123abc' }, flashSale: null,
};

test('private pages are noindex and public pages are indexable on the official host', () => {
  for (const path of ['/account', '/admin/orders', '/cart', '/orders/abc/checkout', '/login', '/vendor', '/vendor/products/new', '/messages', '/support/1', '/saved', '/review-access', '/welcome', '/api/catalogue/products'])
    assert.equal(robotsHeaderFor('fendoraworld.com', path), 'noindex, nofollow', path);
  for (const path of ['/', '/shop', '/stores', '/store/bloom-abuja-123abc', '/product/x', '/help', '/policies/terms', '/api/media/abc', '/robots.txt', '/sitemap.xml'])
    assert.equal(robotsHeaderFor('fendoraworld.com', path), null, path);
});

test('prefix matching does not catch unrelated public paths', () => {
  assert.equal(isPrivatePath('/vendors-guide'), false);
  assert.equal(isPrivatePath('/stores'), false);
  assert.equal(isPrivatePath('/vendor/store'), true);
});

test('every non-official host is kept out of the index', () => {
  assert.equal(robotsHeaderFor('fendora-pilot.example.workers.dev', '/'), 'noindex, nofollow');
  assert.equal(robotsHeaderFor('www.fendoraworld.com', '/shop'), 'noindex, nofollow');
  assert.equal(robotsHeaderFor('FENDORAWORLD.COM', '/shop'), null);
});

test('product structured data uses only listing facts', () => {
  const data = productJsonLd(product, null, 'https://fendoraworld.com') as Record<string, any>;
  assert.equal(data['@type'], 'Product');
  assert.equal(data.offers.price, '25000.00');
  assert.equal(data.offers.priceCurrency, 'NGN');
  assert.equal(data.offers.availability, undefined, 'stock is confirmed before payment, so in-stock is never claimed');
  assert.equal(data.aggregateRating, undefined, 'no rating without published reviews');
  assert.equal(data.review, undefined);
  assert.deepEqual(data.image, ['https://fendoraworld.com/api/media/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee']);
  assert.equal(data.description, 'A dozen red roses. Hand tied.');
  assert.equal(data.offers.seller.url, 'https://fendoraworld.com/store/bloom-abuja-123abc');
});

test('product structured data states sold out, sale end and real ratings', () => {
  const data = productJsonLd({ ...product, availability: 'out_of_stock', imagePath: null, flashSale: { endsAt: '2026-12-24T18:00:00.000Z' } }, { average: 4.5, count: 2 }, 'https://fendoraworld.com') as Record<string, any>;
  assert.equal(data.offers.availability, 'https://schema.org/OutOfStock');
  assert.equal(data.offers.priceValidUntil, '2026-12-24');
  assert.equal(data.image, undefined);
  assert.deepEqual(data.aggregateRating, { '@type': 'AggregateRating', ratingValue: 4.5, reviewCount: 2, bestRating: 5, worstRating: 1 });
  assert.equal((productJsonLd(product, { average: null, count: 0 }) as Record<string, unknown>).aggregateRating, undefined);
});

test('breadcrumbs, organisation and categories', () => {
  const crumbs = breadcrumbJsonLd([{ name: 'Home', path: '/' }, { name: 'Cakes', path: '/shop?category=cakes' }], 'https://fendoraworld.com') as Record<string, any>;
  assert.deepEqual(crumbs.itemListElement.map((item: Record<string, unknown>) => [item.position, item.item]), [[1, 'https://fendoraworld.com/'], [2, 'https://fendoraworld.com/shop?category=cakes']]);
  assert.equal((organizationJsonLd('https://fendoraworld.com') as Record<string, any>).logo.url, 'https://fendoraworld.com/app-icons/icon-512.png');
  assert.equal(seoCategory('cakes'), 'cakes');
  assert.equal(seoCategory('toString'), null);
  assert.equal(seoCategory(['cakes']), null);
});

test('JSON-LD cannot break out of its script tag and text is trimmed on a word', () => {
  assert.ok(!jsonLdScript({ name: '</script><script>alert(1)</script>' }).includes('<'));
  assert.deepEqual(JSON.parse(jsonLdScript({ name: 'a</b>&c' })), { name: 'a</b>&c' });
  assert.equal(plainText('one two three four five', 14), 'one two three…');
});
