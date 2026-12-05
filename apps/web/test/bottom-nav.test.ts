import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { badgeText, shopperTab, showShopperNav, splitNav } from '../src/lib/bottom-nav.ts';

test('shopper menu shows on shop pages and stays off the hubs and sign-in flows', () => {
  for (const path of ['/', '/shop', '/product/abc', '/store/mama-3f2a91', '/cart', '/saved', '/account', '/orders/1', '/help']) assert.equal(showShopperNav(path), true, path);
  for (const path of ['/vendor', '/vendor/orders', '/admin', '/admin/promotions', '/login', '/signup', '/verify-email', '/welcome', '/reset-password', null]) assert.equal(showShopperNav(path), false, String(path));
  assert.equal(showShopperNav('/vendorship'), true);
});

test('shopper menu highlights the right tab', () => {
  assert.equal(shopperTab('/'), 'home');
  assert.equal(shopperTab('/product/x'), 'shop');
  assert.equal(shopperTab('/stores'), 'shop');
  assert.equal(shopperTab('/saved'), 'saved');
  assert.equal(shopperTab('/cart'), 'cart');
  assert.equal(shopperTab('/orders/abc'), 'account');
  assert.equal(shopperTab('/help'), null);
});

test('badges stay short and hide when empty', () => {
  assert.equal(badgeText(0), null);
  assert.equal(badgeText(-2), null);
  assert.equal(badgeText(Number.NaN), null);
  assert.equal(badgeText(3), '3');
  assert.equal(badgeText(12), '9+');
});

test('a bar keeps at most four sections and sends the rest to More', () => {
  const items = ['a', 'b', 'c', 'd', 'e', 'f'].map((key) => ({ key }));
  const { primary, more } = splitNav(items, ['d', 'a', 'missing', 'b', 'c', 'e']);
  assert.deepEqual(primary.map((i) => i.key), ['d', 'a', 'b', 'c']);
  assert.deepEqual(more.map((i) => i.key), ['e', 'f']);
});

test('the menu uses palette colours only and the theme button sits above it', () => {
  const css = readFileSync(new URL('../src/components/ui/bottom-nav.module.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b/i);
  const palette = readFileSync(new URL('../src/styles/palette.css', import.meta.url), 'utf8');
  for (const [, hex] of css.matchAll(/var\(--c-([0-9a-f]+)\)/g)) assert.match(palette, new RegExp(`--c-${hex}:`), hex);
  const toggle = readFileSync(new URL('../src/components/ui/theme-toggle.module.css', import.meta.url), 'utf8');
  assert.match(toggle, /data-bottom-nav="hub"/);
  assert.match(toggle, /data-bottom-nav="shop"/);
});
