import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './order-fixture.ts';
import { addMonths, isPlanReference, periodPriceKobo, readBenefits, vendorEntitlements, vendorPlans } from '../src/lib/server/vendor-plans.ts';
import { handleIdentity } from '../src/lib/server/http-identity.ts';

const origin = 'http://localhost:3000', outboxKey = 'ab'.repeat(32);
const env = ['VENDOR_PLANS_ENABLED', 'VENDOR_PLAN_CHECKOUT_ENABLED', 'PAYSTACK_SECRET_KEY'] as const;
const saved = Object.fromEntries(env.map(n => [n, process.env[n]]));
const originalFetch = globalThis.fetch;
function restore() { globalThis.fetch = originalFetch; for (const n of env) { if (saved[n] === undefined) delete process.env[n]; else process.env[n] = saved[n]; } }
const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200, headers: { 'content-type': 'application/json' } });

test('prepaid periods: prices, calendar months and benefits are read safely', () => {
  const plan = { monthly_kobo: '500000', yearly_kobo: '5000000' };
  assert.equal(periodPriceKobo(plan, 1), 500000);
  assert.equal(periodPriceKobo(plan, 3), 1500000);
  assert.equal(periodPriceKobo(plan, 12), 5000000);
  assert.throws(() => periodPriceKobo(plan, 2), /1, 3 or 12/);
  assert.equal(addMonths(new Date('2027-01-31T10:00:00Z'), 1).toISOString(), '2027-02-28T10:00:00.000Z');
  assert.equal(addMonths(new Date('2026-12-17T10:00:00Z'), 12).toISOString(), '2027-12-17T10:00:00.000Z');
  assert.deepEqual(readBenefits({ featuredStore: 'yes', staffAccounts: 999 }), { featuredStore: false, prioritySupport: false, advancedAnalytics: false, staffAccounts: 0, seasonalCampaigns: false });
  assert.equal(isPlanReference('FSUB-ABC'), true);
  assert.equal(isPlanReference('FENDOR-ABC'), false);
});

test('plans stay invisible and unpayable while switched off', { concurrency: false }, async () => {
  delete process.env.VENDOR_PLANS_ENABLED; delete process.env.VENDOR_PLAN_CHECKOUT_ENABLED;
  const f = await fixture();
  try {
    const service = vendorPlans(f.db, origin, outboxKey);
    assert.deepEqual(await service.vendorView(f.vendor.secret), { enabled: false });
    assert.deepEqual(await service.adminView(f.admin.secret), { enabled: false });
    await assert.rejects(service.startCheckout(f.vendor.secret, { planCode: 'plus', months: 1 }), /not open yet/);
    assert.equal((await vendorEntitlements(f.db, f.vendor.id)).plan, 'standard');
    // Plans on for admins only: vendors still cannot see or pay.
    process.env.VENDOR_PLANS_ENABLED = 'true';
    assert.deepEqual(await service.vendorView(f.vendor.secret), { enabled: false });
    await assert.rejects(service.startCheckout(f.vendor.secret, { planCode: 'plus', months: 1 }), /not open yet/);
    const admin = await service.adminView(f.admin.secret);
    assert.ok(admin.enabled && admin.plans.map(p => p.code).join() === 'standard,plus,pro');
    await assert.rejects(service.adminView(f.vendor.secret), /appropriate access/);
  } finally { restore(); await f.db.close(); }
});

test('a verified Paystack payment activates exactly one period; mismatches activate nothing', { concurrency: false }, async () => {
  process.env.VENDOR_PLANS_ENABLED = 'true'; process.env.VENDOR_PLAN_CHECKOUT_ENABLED = 'true';
  process.env.PAYSTACK_SECRET_KEY = ['sk', 'test', 'plans'].join('_');
  const f = await fixture();
  try {
    const service = vendorPlans(f.db, origin, outboxKey);
    let initialised: Record<string, unknown> = {};
    let verifyAmount = '1500000';
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      if (url.endsWith('/transaction/initialize')) { initialised = JSON.parse(String(init?.body)); return json({ data: { reference: initialised.reference, authorization_url: 'https://checkout.paystack.com/plan' } }); }
      const reference = decodeURIComponent(url.split('/').pop()!);
      return json({ data: { status: 'success', reference, id: 99, amount: verifyAmount, currency: 'NGN' } });
    }) as typeof fetch;
    const started = await service.startCheckout(f.vendor.secret, { planCode: 'plus', months: 3 });
    assert.equal(started.url, 'https://checkout.paystack.com/plan');
    assert.equal(initialised.amount, 1500000);
    assert.equal(initialised.callback_url, `${origin}/api/vendor-plans/callback`);
    assert.match(String(initialised.reference), /^FSUB-/);
    // Customer order payments are untouched.
    assert.equal((await f.db.query<{ n: number }>('SELECT count(*)::int AS n FROM payment_attempts')).rows[0].n, 0);

    assert.equal((await service.confirm(started.reference)).status, 'succeeded');
    assert.equal((await service.callback(new URLSearchParams({ reference: started.reference }))).status, 'succeeded');
    const periods = (await f.db.query<{ starts_at: Date; ends_at: Date }>('SELECT starts_at,ends_at FROM vendor_plan_periods WHERE vendor_id=$1', [f.vendor.id])).rows;
    assert.equal(periods.length, 1);
    const ent = await vendorEntitlements(f.db, f.vendor.id);
    assert.equal(ent.plan, 'plus'); assert.equal(ent.benefits.advancedAnalytics, true);

    // Renewal queues after the current period instead of overlapping it.
    const renew = await service.startCheckout(f.vendor.secret, { planCode: 'plus', months: 1 });
    verifyAmount = '500000';
    await service.confirm(renew.reference);
    const both = (await f.db.query<{ starts_at: Date; ends_at: Date }>('SELECT starts_at,ends_at FROM vendor_plan_periods WHERE vendor_id=$1 ORDER BY starts_at', [f.vendor.id])).rows;
    assert.equal(both[1].starts_at.getTime(), both[0].ends_at.getTime());
    assert.equal((await vendorEntitlements(f.db, f.vendor.id)).endsAt, both[1].ends_at.toISOString());

    // Paystack reports a different amount: nothing activates and admins are told.
    const wrong = await service.startCheckout(f.vendor.secret, { planCode: 'pro', months: 1 });
    verifyAmount = '100';
    assert.equal((await service.confirm(wrong.reference)).status, 'failed');
    assert.equal((await f.db.query<{ n: number }>("SELECT count(*)::int AS n FROM vendor_plan_periods WHERE plan_code='pro'")).rows[0].n, 0);
    assert.equal((await vendorEntitlements(f.db, f.vendor.id)).plan, 'plus');
  } finally { restore(); await f.db.close(); }
});

test('admins edit prices, grant and end periods; standard stays free', { concurrency: false }, async () => {
  process.env.VENDOR_PLANS_ENABLED = 'true';
  const f = await fixture();
  try {
    const service = vendorPlans(f.db, origin, outboxKey);
    const view = await service.adminView(f.admin.secret);
    assert.ok(view.enabled);
    const plus = view.plans.find(p => p.code === 'plus')!, standard = view.plans.find(p => p.code === 'standard')!;
    const saved = await service.savePlan(f.admin.secret, 'plus', { version: plus.version, name: 'Plus', summary: 'x', perks: ['A'], monthlyKobo: 700000, yearlyKobo: 7000000, active: true });
    assert.equal(saved.plan.monthlyKobo, '700000');
    await assert.rejects(service.savePlan(f.admin.secret, 'plus', { version: plus.version, name: 'Plus', summary: '', perks: [], monthlyKobo: 1, yearlyKobo: 1, active: true }), /whole naira|changed since/);
    await assert.rejects(service.savePlan(f.admin.secret, 'standard', { version: standard.version, name: 'Standard', summary: '', perks: [], monthlyKobo: 100000, yearlyKobo: 0, active: true }), /stays free/);
    await assert.rejects(service.grant(f.admin.secret, { vendorId: f.vendor.id, planCode: 'pro', months: 3, note: 'short' }), /note/i);
    const grant = await service.grant(f.admin.secret, { vendorId: f.vendor.id, planCode: 'pro', months: 3, note: 'Founding vendor offer, Dec 2026' });
    assert.equal((await vendorEntitlements(f.db, f.vendor.id)).plan, 'pro');
    await service.cancelPeriod(f.admin.secret, grant.id, { reason: 'Granted to the wrong vendor' });
    assert.equal((await vendorEntitlements(f.db, f.vendor.id)).plan, 'standard');
  } finally { restore(); await f.db.close(); }
});

test('API routes answer "off" without touching plan tables', { concurrency: false }, async () => {
  delete process.env.VENDOR_PLANS_ENABLED;
  const f = await fixture();
  try {
    const settings = { origin, outboxKey, reviewMode: false } as unknown as Parameters<typeof handleIdentity>[2] extends { settings: infer S } | undefined ? S : never;
    const res = await handleIdentity(new Request(`${origin}/api/vendor/plans`, { headers: { cookie: `fendor_session=${f.vendor.secret}` } }), ['vendor', 'plans'], { db: f.db, settings });
    assert.equal(res.status, 200); assert.deepEqual(await res.json(), { enabled: false });
  } finally { restore(); await f.db.close(); }
});
