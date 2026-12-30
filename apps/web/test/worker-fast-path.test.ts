import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { apiRoute } from '../cloudflare/routes.ts';
import { fallbackFor, shellFor } from '../cloudflare/shells.ts';
import { finish, isPrefetch, officialRedirect, renderSafely, shellResponse, type Fetches } from '../cloudflare/fast.ts';
import { SHELL_ID } from '../src/lib/shell-id.ts';

const id = 'c6ab33d0-9d9a-48e4-a9f4-f7bb805e5b99', at = (path: string) => new URL(`https://fendoraworld.com${path}`);
const pages = new Set(['/', '/cart', '/cart#/_tree', '/shop', '/shop@cakes', `/orders/${SHELL_ID}/checkout`]);
const pick = (path: string, headers = {}) => shellFor(at(path), new Headers(headers), pages)?.file ?? null;

test('every API route file is known to the Worker', () => {
  const files = readdirSync('src/app/api', { recursive: true }).map(String).filter(f => f.endsWith('route.ts')).map(f => f.replace(/\/?route\.ts$/, ''));
  for (const file of files) {
    const route = apiRoute(`/api/${file.replace('[provider]', 'paystack').replace('[...path]', 'orders/abc')}`);
    if (file === 'review-access') assert.equal(route, null);
    else assert.equal(route?.file === 'catchAll', file === '[...path]', file);
  }
  assert.deepEqual(apiRoute(`/api/orders/${id}`), { file: 'catchAll', params: { path: ['orders', id] } });
  assert.deepEqual(apiRoute('/api/payments/webhooks/paystack'), { file: 'paymentWebhook', params: { provider: 'paystack' } });
  assert.equal(apiRoute('/api/payments/webhooks/paystack/x')?.file, 'catchAll');
  for (const odd of ['/api', '/api/', '/api/a//b', '/api/a%2Fb', '/api/../x', '/apix', '/api/toString/']) assert.equal(apiRoute(odd), null, odd);
});

test('static copies answer only the exact pages rendered in advance', () => {
  assert.equal(pick('/'), 'index.html.txt');
  assert.equal(pick('/cart?x=1'), 'cart.html.txt');
  assert.equal(pick('/shop'), 'shop.html.txt');
  assert.equal(pick('/shop?category=cakes'), 'shop@cakes.html.txt');
  assert.equal(pick('/shop?category=cakes&_rsc=1', { rsc: '1' }), 'shop@cakes.rsc.txt');
  assert.equal(pick(`/orders/${id}/checkout`), `orders/${SHELL_ID}/checkout.html.txt`);
  assert.equal(pick('/cart', { rsc: '1' }), 'cart.rsc.txt');
  assert.equal(pick('/cart', { rsc: '1', 'next-router-prefetch': '1', 'next-router-segment-prefetch': '/_tree' }), 'cart.segments/_tree.segment.rsc.txt');
  for (const path of ['/shop?q=wine', '/shop?category=nope', '/shop?category=cakes&sort=price', '/orders/new-id/checkout', `/product/${id}`, '/unknown', '/cart/']) assert.equal(pick(path), null, path);
  assert.equal(pick('/cart', { rsc: '1', 'next-router-prefetch': '1' }), null);
  assert.equal(pick('/cart', { rsc: '1', 'next-router-segment-prefetch': '/../../x' }), null);
});

const assets = (text: string) => ({ fetch: async () => new Response(text) }) as unknown as Fetches;
test('a static copy carries the visitor\'s own order id, security headers and noindex', async () => {
  const url = at(`/orders/${id}/checkout`), response = await shellResponse(new Request(url), url, assets(`<p>${SHELL_ID}</p>`), pages);
  assert.equal(await response!.text(), `<p>${id}</p>`);
  assert.equal(response!.headers.get('X-Frame-Options'), 'DENY');
  assert.match(response!.headers.get('Strict-Transport-Security')!, /max-age=31536000/);
  assert.equal(response!.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  assert.match(response!.headers.get('Cache-Control')!, /no-store/);
  assert.equal(await shellResponse(new Request(url, { method: 'POST' }), url, assets(''), pages), null);
  assert.equal(isPrefetch(new Request(url, { headers: { rsc: '1', 'next-router-prefetch': '1' } })), true);
  assert.equal(isPrefetch(new Request(url, { headers: { rsc: '1' } })), false);
  assert.equal(finish(new Response(''), at('/shop')).headers.get('X-Robots-Tag'), null);
});

test('a stopped page is tried again, then a plain copy is shown', async () => {
  const url = at(`/product/${id}`); let calls = 0;
  const self = (answers: (() => Response)[]) => { calls = 0; return { fetch: async () => answers[calls++]() } as unknown as Fetches; };
  const stopped = () => { throw new Error('Worker exceeded CPU time limit.'); }, ok = () => new Response('page');
  assert.equal(await (await renderSafely(new Request(url), url, self([stopped, ok]), assets(''))).text(), 'page');
  const plain = await renderSafely(new Request(url), url, self([stopped, () => new Response('error 1102', { status: 503 })]), assets(`<p>${SHELL_ID}</p>`));
  assert.equal(calls, 2); assert.equal(plain.status, 503); assert.equal(await plain.text(), `<p>${id}</p>`);
  assert.equal((await renderSafely(new Request(url), url, self([() => new Response('', { status: 404 })]), assets(''))).status, 404);
  assert.equal(fallbackFor('/store/shop-with-tee-33a2d7')?.to, 'shop-with-tee-33a2d7');
  assert.equal(fallbackFor('/store/<script>-33a2d7'), null);
});

test('other hosts still go to the official address', () => {
  const response = officialRedirect(new URL('https://www.fendoraworld.com/shop?category=cakes'));
  assert.equal(response?.status, 308);
  assert.equal(response?.headers.get('Location'), 'https://fendoraworld.com/shop?category=cakes');
  assert.equal(officialRedirect(at('/shop')), null);
});

test('API routes run with the production safety rules', () => {
  const config = readFileSync('wrangler.jsonc', 'utf8');
  assert.match(config, /^  "define": \{ "process\.env\.NODE_ENV": "\\"production\\"" \},$/m);
  assert.match(config, /^  "alias": \{ "next\/server": "\.\/cloudflare\/next-server\.ts" \},$/m);
});
