import assert from 'node:assert/strict';
import test from 'node:test';
import { FESTIVE_ENDS_AT, festiveInitScript, festiveIsLively } from '../src/lib/festive.ts';

test('browsing pages get the full show; forms, money and hub pages stay calm', () => {
  for (const path of ['/', '/shop', '/product/abc', '/store/mama-3f2a91', '/stores', '/help']) assert.equal(festiveIsLively(path), true, path);
  for (const path of ['/cart', '/orders/1', '/login', '/account', '/messages', '/vendor/orders', '/admin', '/storefront-x', null]) assert.equal(festiveIsLively(path), false, String(path));
});

function run(now: number, stored: string | null | Error) {
  const dataset: Record<string, string> = {};
  const storage = { getItem: () => { if (stored instanceof Error) throw stored; return stored; } };
  new Function('Date', 'localStorage', 'document', festiveInitScript)({ now: () => now }, storage, { documentElement: { dataset } });
  return dataset.festive;
}

test('decorations end by themselves after New Year\'s Day in Lagos and respect a saved pause', () => {
  assert.equal(new Date(FESTIVE_ENDS_AT).toISOString(), '2027-01-01T23:00:00.000Z');
  assert.equal(run(FESTIVE_ENDS_AT - 1, null), 'on');
  assert.equal(run(FESTIVE_ENDS_AT - 1, 'off'), 'paused');
  assert.equal(run(FESTIVE_ENDS_AT - 1, new Error('storage blocked')), 'on');
  assert.equal(run(FESTIVE_ENDS_AT, null), undefined);
});
