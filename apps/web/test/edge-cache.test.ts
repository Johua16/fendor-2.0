import test from 'node:test';
import assert from 'node:assert/strict';
import { edgeCachePolicy, isScannerProbe } from '../cloudflare/edge.ts';

test('scanner probes are rejected before Next.js', () => {
  for (const path of ['/wp-admin/install.php', '/index.php', '/xmlrpc.php', '/.env', '/.git/config', '/wp-login.php', '/phpmyadmin/', '/cgi-bin/luci', '/config.php7'])
    assert.equal(isScannerProbe(path), true, path);
  for (const path of ['/', '/shop', '/product/c6ab33d0-9d9a-48e4-a9f4-f7bb805e5b99', '/store/shop-with-tee-33a2d7', '/api/media/7a205c1e-b010-4b05-985f-0f04d8f7ceff', '/help', '/policies/privacy', '/.well-known/security.txt', '/sitemap.xml', '/_next/static/chunks/app.js'])
    assert.equal(isScannerProbe(path), false, path);
});

test('only public media and crawler files use the edge cache', () => {
  const policy = (path: string) => edgeCachePolicy(new URL(`https://fendoraworld.com${path}`));
  assert.deepEqual(policy('/api/media/7a205c1e-b010-4b05-985f-0f04d8f7ceff'), { browserSeconds: 3600, edgeSeconds: 3600, always: false });
  assert.equal(policy('/robots.txt')?.always, true);
  assert.equal(policy('/sitemap.xml')?.always, true);
  for (const path of ['/', '/shop', '/api/live', '/api/media/not-an-id', '/api/media/7a205c1e-b010-4b05-985f-0f04d8f7ceff?x=1', '/product/c6ab33d0-9d9a-48e4-a9f4-f7bb805e5b99', '/account'])
    assert.equal(policy(path), null, path);
});
