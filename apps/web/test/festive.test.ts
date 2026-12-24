import assert from 'node:assert/strict';
import test from 'node:test';
import { FESTIVE_ENDS_AT, GREETING_ENDS_AT, GREETING_STARTS_AT, festiveInitScript, festiveIsLively } from '../src/lib/festive.ts';

test('browsing pages get the full show; forms, money and hub pages stay calm', () => {
  for (const path of ['/', '/shop', '/product/abc', '/store/mama-3f2a91', '/stores', '/help']) assert.equal(festiveIsLively(path), true, path);
  for (const path of ['/cart', '/orders/1', '/login', '/account', '/messages', '/vendor/orders', '/admin', '/storefront-x', null]) assert.equal(festiveIsLively(path), false, String(path));
});

function load(now: number, { stored = null as string | null | Error, pathname = '/', search = '', session = {} as Record<string, string> | null } = {}) {
  const dataset: Record<string, string> = {};
  const storage = { getItem: () => { if (stored instanceof Error) throw stored; return stored; } };
  const visit = { getItem: (key: string) => { if (!session) throw new Error('storage blocked'); return session[key] ?? null; }, setItem: (key: string, value: string) => { if (session) session[key] = value; } };
  new Function('Date', 'localStorage', 'sessionStorage', 'location', 'document', festiveInitScript)({ now: () => now }, storage, visit, { pathname, search }, { documentElement: { dataset } });
  return dataset;
}
const run = (now: number, stored: string | null | Error) => load(now, { stored }).festive;

test('decorations end by themselves after New Year\'s Day in Lagos and respect a saved pause', () => {
  assert.equal(new Date(FESTIVE_ENDS_AT).toISOString(), '2027-01-01T23:00:00.000Z');
  assert.equal(run(FESTIVE_ENDS_AT - 1, null), 'on');
  assert.equal(run(FESTIVE_ENDS_AT - 1, 'off'), 'paused');
  assert.equal(run(FESTIVE_ENDS_AT - 1, new Error('storage blocked')), 'on');
  assert.equal(run(FESTIVE_ENDS_AT, null), undefined);
});

test('the greeting shows on Christmas Day in Lagos only, once per visit', () => {
  assert.equal(new Date(GREETING_STARTS_AT).toISOString(), '2026-12-24T23:00:00.000Z');
  assert.equal(load(GREETING_STARTS_AT - 1).greeting, undefined);
  assert.equal(load(GREETING_ENDS_AT).greeting, undefined);
  const session = {};
  assert.equal(load(GREETING_STARTS_AT, { session, pathname: '/product/abc' }).greeting, 'open');
  assert.equal(load(GREETING_STARTS_AT + 60_000, { session }).greeting, undefined);
  assert.equal(load(GREETING_ENDS_AT - 1).greeting, 'open');
});

test('the greeting stays off email links and blocked storage, and can be previewed', () => {
  for (const pathname of ['/verify-email', '/reset-password', '/password-created']) assert.equal(load(GREETING_STARTS_AT, { pathname }).greeting, undefined, pathname);
  assert.equal(load(GREETING_STARTS_AT, { pathname: '/orders/1/checkout', search: '?payment=successful' }).greeting, undefined);
  const blocked = load(GREETING_STARTS_AT, { session: null });
  assert.deepEqual(blocked, { festive: 'on' });
  assert.equal(load(GREETING_STARTS_AT - 1, { search: '?greeting=preview' }).greeting, 'open');
});
