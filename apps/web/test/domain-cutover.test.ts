import assert from 'node:assert/strict';
import test from 'node:test';
import { officialRedirectUrl } from '../src/lib/official-origin.ts';

test('the legacy Netlify production hostname redirects permanently to the official domain', async () => {
  const destination = officialRedirectUrl(
    'https://fendor-beta.netlify.app/shop?category=gifts',
  );

  assert.equal(
    destination?.toString(),
    'https://fendoraworld.com/shop?category=gifts',
  );
});

test('the official domain does not redirect', () => {
  assert.equal(officialRedirectUrl('https://fendoraworld.com/shop'), null);
});

test('www redirects permanently to the apex, preserving path and query', () => {
  assert.equal(
    officialRedirectUrl('https://www.fendoraworld.com/product/abc?ref=mail')?.toString(),
    'https://fendoraworld.com/product/abc?ref=mail',
  );
  assert.equal(officialRedirectUrl('http://WWW.fendoraworld.com/')?.toString(), 'https://fendoraworld.com/');
});

test('plain-HTTP apex upgrades to HTTPS', () => {
  assert.equal(officialRedirectUrl('http://fendoraworld.com/shop')?.toString(), 'https://fendoraworld.com/shop');
});

test('the protected pilot and unrelated hosts never redirect to production', () => {
  assert.equal(officialRedirectUrl('https://fendora-objective1-fendora-pilot-fendora-pilot.delematthewsjoshua.workers.dev/shop'), null);
  assert.equal(officialRedirectUrl('http://localhost:3000/'), null);
  assert.equal(officialRedirectUrl('https://evil.example/https://fendoraworld.com'), null);
});
