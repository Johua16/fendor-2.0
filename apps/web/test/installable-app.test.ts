import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import vm from 'node:vm';
import manifest from '../src/app/manifest.ts';
import { showsInstallBanner } from '../src/lib/install-banner.ts';

const publicDir = new URL('../public/', import.meta.url);

test('manifest makes Fendora installable with icons that exist', async () => {
  const m = manifest();
  assert.equal(m.display, 'standalone');
  assert.equal(m.scope, '/');
  assert.ok(m.start_url?.startsWith('/'));
  assert.ok(m.name && m.short_name);
  const sizes = new Set(m.icons?.map(icon => `${icon.sizes}:${icon.purpose}`));
  for (const needed of ['192x192:any', '512x512:any', '512x512:maskable']) assert.ok(sizes.has(needed), `missing ${needed} icon`);
  for (const icon of [...(m.icons ?? []), { src: '/app-icons/apple-touch-icon.png' }, { src: '/offline.html' }]) {
    assert.ok((await stat(new URL(icon.src.slice(1), publicDir))).size > 0, `${icon.src} exists`);
  }
});

test('install banner stays off vendor, admin and payment screens', () => {
  for (const path of ['/', '/shop', '/product/abc', '/orders', '/orders/1', '/cart']) assert.equal(showsInstallBanner(path), true, path);
  for (const path of ['/admin', '/admin/orders', '/vendor', '/vendor/products', '/orders/1/checkout']) assert.equal(showsInstallBanner(path), false, path);
  assert.equal(showsInstallBanner('/vendors-we-love'), true);
});

// Runs public/sw.js against a fake service-worker global to prove it never
// serves cached pages, API responses or payment requests.
async function loadWorker(network: (request: Request) => Promise<Response>) {
  const listeners: Record<string, (event: any) => void> = {};
  const stores = new Map<string, Map<string, Response>>();
  const open = async (name: string) => {
    const store = stores.get(name) ?? new Map<string, Response>(); stores.set(name, store);
    return {
      addAll: async (urls: string[]) => { for (const url of urls) store.set(new URL(url, 'https://fendoraworld.com').href, new Response(`cached ${url}`)); },
      match: async (request: Request | string) => store.get(typeof request === 'string' ? new URL(request, 'https://fendoraworld.com').href : request.url),
      put: async (request: Request, response: Response) => { store.set(request.url, response); }
    };
  };
  const caches = {
    open, keys: async () => [...stores.keys()], delete: async (name: string) => stores.delete(name),
    match: async (request: string) => { for (const name of stores.keys()) { const hit = await (await open(name)).match(request); if (hit) return hit; } }
  };
  const self = { location: new URL('https://fendoraworld.com/sw.js'), addEventListener: (type: string, fn: (event: any) => void) => { listeners[type] = fn; }, skipWaiting: async () => {}, clients: { claim: async () => {} } };
  vm.runInNewContext(await readFile(new URL('sw.js', publicDir), 'utf8'), { self, caches, fetch: network, URL, Promise, console });
  const wait = async (type: string) => { let done: Promise<unknown> = Promise.resolve(); listeners[type]({ waitUntil: (p: Promise<unknown>) => { done = p; } }); await done; };
  await wait('install'); await wait('activate');
  const dispatch = (request: Request & { mode?: string }) => {
    let responded: Promise<Response> | undefined;
    listeners.fetch({ request, respondWith: (p: Promise<Response>) => { responded = p; } });
    return responded;
  };
  return { dispatch, stores };
}
const req = (path: string, init: RequestInit & { mode?: string } = {}) => Object.assign(new Request(`https://fendoraworld.com${path}`, init), init.mode ? { mode: init.mode } : {}) as Request;
const nav = (path: string) => { const r = new Request(`https://fendoraworld.com${path}`); Object.defineProperty(r, 'mode', { value: 'navigate' }); return r; };

test('service worker leaves API, payments and other sites to the network', async () => {
  const { dispatch } = await loadWorker(async () => new Response('live'));
  assert.equal(dispatch(req('/api/live')), undefined);
  assert.equal(dispatch(req('/api/payments/callback/paystack?reference=x')), undefined);
  assert.equal(dispatch(req('/api/orders', { method: 'POST', body: '{}' })), undefined);
  assert.equal(dispatch(new Request('https://checkout.paystack.com/abc')), undefined);
  assert.equal(dispatch(req('/images/home/hero.png')), undefined);
});

test('service worker always fetches pages live and shows the offline page only when the network fails', async () => {
  let online = true, calls = 0;
  const { dispatch } = await loadWorker(async () => { calls++; if (!online) throw new TypeError('offline'); return new Response(`page ${calls}`); });
  assert.equal(await (await dispatch(nav('/orders/1'))!).text(), 'page 1');
  assert.equal(await (await dispatch(nav('/orders/1'))!).text(), 'page 2', 'pages are never served from cache');
  online = false;
  assert.equal(await (await dispatch(nav('/orders/1'))!).text(), 'cached /offline.html');
});

test('service worker caches only content-hashed Next static files', async () => {
  let calls = 0;
  const { dispatch } = await loadWorker(async () => { calls++; return new Response('chunk'); });
  await dispatch(req('/_next/static/chunks/app-abc123.js'));
  await dispatch(req('/_next/static/chunks/app-abc123.js'));
  assert.equal(calls, 1);
});
