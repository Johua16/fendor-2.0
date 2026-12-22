// Vendor Premium plans: prepaid 1, 3 or 12 month periods paid through Paystack (migration 034).
// Fail closed, in two steps:
//   VENDOR_PLANS_ENABLED=true           admin plan manager and grants work (034 must be applied first).
//   VENDOR_PLAN_CHECKOUT_ENABLED=true   vendors see the Plans page and can pay (founder approval).
// With the first switch off nothing reads the 034 tables, so this build deploys safely before 034.
// Plans never buy the verified tick and never change customer payment verification or payouts.
import { randomUUID } from 'node:crypto';
import type { Database, Sql } from './database.ts';
import { actor, uuid } from './catalogue.ts';
import { fail, text } from './identity.ts';
import { createProviderCheckout, verifyProviderPayment, PaymentProviderError } from './payment-providers.ts';
import { notify, notifyAdmins } from './notifications.ts';

export type PlanBenefits = { featuredStore: boolean; prioritySupport: boolean; advancedAnalytics: boolean; staffAccounts: number; seasonalCampaigns: boolean };
export const STANDARD_BENEFITS: PlanBenefits = { featuredStore: false, prioritySupport: false, advancedAnalytics: false, staffAccounts: 0, seasonalCampaigns: false };
export type Entitlements = { plan: string; planName: string; endsAt: string | null; benefits: PlanBenefits };
export const MONTH_OPTIONS = [1, 3, 12] as const;
export const REFERENCE_PREFIX = 'FSUB-';

export function planFlags() {
  const enabled = process.env.VENDOR_PLANS_ENABLED === 'true';
  return { enabled, checkout: enabled && process.env.VENDOR_PLAN_CHECKOUT_ENABLED === 'true' };
}
export function isPlanReference(reference: string | undefined | null) { return !!reference && reference.startsWith(REFERENCE_PREFIX); }

/** Price of a prepaid period: 1 and 3 months at the monthly price, 12 months at the yearly price. */
export function periodPriceKobo(plan: { monthly_kobo: string | number; yearly_kobo: string | number }, months: number) {
  if (months === 12) return Number(plan.yearly_kobo);
  if (months === 1 || months === 3) return Number(plan.monthly_kobo) * months;
  fail(400, 'INVALID_MONTHS', 'Choose 1, 3 or 12 months.');
}
/** Adds whole calendar months in UTC, clamping to the month's last day (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(from: Date, months: number) {
  const d = new Date(from.getTime()), day = d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}
export function readBenefits(value: unknown): PlanBenefits {
  const v = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const staff = Number(v.staffAccounts);
  return {
    featuredStore: v.featuredStore === true, prioritySupport: v.prioritySupport === true, advancedAnalytics: v.advancedAnalytics === true,
    staffAccounts: Number.isInteger(staff) && staff >= 0 && staff <= 20 ? staff : 0, seasonalCampaigns: v.seasonalCampaigns === true,
  };
}

type PlanRow = { code: string; name: string; rank: number; monthly_kobo: string; yearly_kobo: string; summary: string; perks: string[]; benefits: unknown; active: boolean; version: number; updated_at: Date };
type PaymentRow = { id: string; vendor_id: string; plan_code: string; months: number; amount_kobo: string; reference: string; status: string; expires_at: Date; created_at: Date; verified_at: Date | null };
const presentPlan = (p: PlanRow) => ({ code: p.code, name: p.name, rank: p.rank, monthlyKobo: String(p.monthly_kobo), yearlyKobo: String(p.yearly_kobo), summary: p.summary, perks: p.perks, benefits: readBenefits(p.benefits), active: p.active, version: p.version });

// Highest-ranked plan covering now; its end includes renewals already queued after this period.
const CURRENT_SQL = `SELECT pp.plan_code, p.name, p.benefits,
    (SELECT max(q.ends_at) FROM vendor_plan_periods q WHERE q.vendor_id=pp.vendor_id AND q.plan_code=pp.plan_code AND q.cancelled_at IS NULL) AS ends_at
  FROM vendor_plan_periods pp JOIN vendor_plans p ON p.code=pp.plan_code
  WHERE pp.vendor_id=$1 AND pp.cancelled_at IS NULL AND pp.starts_at<=now() AND pp.ends_at>now()
  ORDER BY p.rank DESC LIMIT 1`;

/** What a vendor's plan allows right now. Standard for everyone while plans are switched off. */
export async function vendorEntitlements(db: Database | Sql, vendorId: string): Promise<Entitlements> {
  const standard: Entitlements = { plan: 'standard', planName: 'Standard', endsAt: null, benefits: STANDARD_BENEFITS };
  if (!planFlags().enabled) return standard;
  const row = (await db.query<{ plan_code: string; name: string; benefits: unknown; ends_at: Date }>(CURRENT_SQL, [vendorId])).rows[0];
  return row ? { plan: row.plan_code, planName: row.name, endsAt: new Date(row.ends_at).toISOString(), benefits: readBenefits(row.benefits) } : standard;
}

async function periodStart(tx: Sql, vendorId: string, planCode: string) {
  // A renewal of the same plan queues after the current period, so a vendor never loses paid days.
  const row = (await tx.query<{ ends_at: Date | null }>(`SELECT max(ends_at) AS ends_at FROM vendor_plan_periods
    WHERE vendor_id=$1 AND plan_code=$2 AND cancelled_at IS NULL AND ends_at>now()`, [vendorId, planCode])).rows[0];
  return row?.ends_at && new Date(row.ends_at) > new Date() ? new Date(row.ends_at) : new Date();
}

export function vendorPlans(db: Database, origin: string, outboxKey: string) {
  const flags = () => planFlags();
  async function confirm(reference: string): Promise<{ status: 'succeeded' | 'pending' | 'failed'; paymentId: string | null }> {
    if (!isPlanReference(reference)) fail(404, 'PAYMENT_NOT_FOUND', 'Plan payment not found.');
    const payment = (await db.query<PaymentRow>('SELECT * FROM vendor_plan_payments WHERE reference=$1', [reference])).rows[0];
    if (!payment) fail(404, 'PAYMENT_NOT_FOUND', 'Plan payment not found.');
    if (payment.status === 'succeeded') return { status: 'succeeded', paymentId: payment.id };
    // Always ask Paystack: a callback or webhook alone never activates a plan.
    const verified = await verifyProviderPayment('paystack', payment.reference, undefined, false);
    const matches = verified.reference === payment.reference && verified.providerAmount === String(payment.amount_kobo) && verified.providerCurrency === 'NGN';
    return db.transaction(async tx => {
      const locked = (await tx.query<PaymentRow>('SELECT * FROM vendor_plan_payments WHERE id=$1 FOR UPDATE', [payment.id])).rows[0];
      if (locked.status === 'succeeded') return { status: 'succeeded' as const, paymentId: locked.id };
      if (verified.status === 'succeeded' && !matches) {
        await tx.query("UPDATE vendor_plan_payments SET status='failed',failure_reason='Provider amount, currency or reference did not match.' WHERE id=$1", [locked.id]);
        await notifyAdmins(tx, `plan-mismatch:${locked.id}`, 'Plan payment needs review', `A vendor plan payment (${locked.reference}) did not match the expected amount. Nothing was activated.`, outboxKey, origin, '/admin/plans');
        return { status: 'failed' as const, paymentId: locked.id };
      }
      if (verified.status === 'failed') {
        await tx.query("UPDATE vendor_plan_payments SET status='failed',failure_reason='Payment was not completed.',provider_payment_id=$2 WHERE id=$1", [locked.id, verified.providerPaymentId || null]);
        return { status: 'failed' as const, paymentId: locked.id };
      }
      if (verified.status === 'pending') return { status: 'pending' as const, paymentId: locked.id };
      // A verified payment activates the period even if the checkout window or the switch closed since:
      // the vendor paid, so they get what they paid for.
      await tx.query("UPDATE vendor_plan_payments SET status='succeeded',verified_at=now(),provider_payment_id=$2,failure_reason=NULL WHERE id=$1", [locked.id, verified.providerPaymentId]);
      const start = await periodStart(tx, locked.vendor_id, locked.plan_code), end = addMonths(start, locked.months);
      await tx.query(`INSERT INTO vendor_plan_periods(id,vendor_id,plan_code,starts_at,ends_at,source,payment_id) VALUES($1,$2,$3,$4,$5,'payment',$6)`,
        [randomUUID(), locked.vendor_id, locked.plan_code, start, end, locked.id]);
      const plan = (await tx.query<{ name: string }>('SELECT name FROM vendor_plans WHERE code=$1', [locked.plan_code])).rows[0];
      const until = end.toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Lagos' });
      await notify(tx, locked.vendor_id, `plan-paid:${locked.id}`, `Fendora ${plan?.name ?? 'Premium'} is active`, `Thank you. Your ${plan?.name ?? 'Premium'} plan runs until ${until}. Nothing renews automatically.`, outboxKey, origin, true, '/vendor/plans');
      await notifyAdmins(tx, `plan-paid-admin:${locked.id}`, 'New vendor plan payment', `A vendor paid for ${locked.months} month${locked.months === 1 ? '' : 's'} of ${plan?.name ?? locked.plan_code}.`, outboxKey, origin, '/admin/plans', false);
      return { status: 'succeeded' as const, paymentId: locked.id };
    });
  }

  return {
    confirm,
    async callback(params: URLSearchParams) {
      const reference = params.get('reference') || params.get('trxref') || '';
      return confirm(reference);
    },
    async vendorView(secret: string | undefined) {
      const f = flags();
      if (!f.checkout) return { enabled: false as const };
      return db.transaction(async tx => {
        const by = await actor(tx, secret, 'vendor');
        const plans = (await tx.query<PlanRow>('SELECT * FROM vendor_plans WHERE active ORDER BY rank')).rows.map(presentPlan);
        const periods = (await tx.query<{ id: string; plan_code: string; name: string; starts_at: Date; ends_at: Date; source: string }>(`SELECT pp.id,pp.plan_code,p.name,pp.starts_at,pp.ends_at,pp.source
          FROM vendor_plan_periods pp JOIN vendor_plans p ON p.code=pp.plan_code WHERE pp.vendor_id=$1 AND pp.cancelled_at IS NULL AND pp.ends_at>now() ORDER BY pp.starts_at`, [by])).rows
          .map(r => ({ id: r.id, plan: r.plan_code, name: r.name, startsAt: new Date(r.starts_at).toISOString(), endsAt: new Date(r.ends_at).toISOString(), source: r.source }));
        const payments = (await tx.query<PaymentRow & { name: string }>(`SELECT pay.*,p.name FROM vendor_plan_payments pay JOIN vendor_plans p ON p.code=pay.plan_code
          WHERE pay.vendor_id=$1 AND (pay.status='succeeded' OR pay.created_at>now()-interval '7 days') ORDER BY pay.created_at DESC LIMIT 20`, [by])).rows
          .map(r => ({ id: r.id, plan: r.plan_code, name: r.name, months: r.months, amountKobo: String(r.amount_kobo), status: r.status, createdAt: new Date(r.created_at).toISOString() }));
        return { enabled: true as const, current: await vendorEntitlements(tx, by), plans, periods, payments };
      });
    },
    async startCheckout(secret: string | undefined, input: Record<string, unknown>) {
      if (!flags().checkout) fail(503, 'PLANS_OFF', 'Fendora plans are not open yet.');
      const planCode = text(input.planCode, 'planCode', 2, 32), months = Number(input.months);
      if (!MONTH_OPTIONS.includes(months as 1 | 3 | 12)) fail(400, 'INVALID_MONTHS', 'Choose 1, 3 or 12 months.');
      const prepared = await db.transaction(async tx => {
        const by = await actor(tx, secret, 'vendor');
        const plan = (await tx.query<PlanRow>('SELECT * FROM vendor_plans WHERE code=$1 AND active', [planCode])).rows[0];
        if (!plan || plan.code === 'standard') fail(404, 'PLAN_NOT_FOUND', 'That plan is not available.');
        const recent = (await tx.query<{ n: number }>("SELECT count(*)::int AS n FROM vendor_plan_payments WHERE vendor_id=$1 AND created_at>now()-interval '1 hour'", [by])).rows[0];
        if (recent.n >= 5) fail(429, 'TOO_MANY_CHECKOUTS', 'Too many checkout attempts. Try again in an hour.');
        const amount = periodPriceKobo(plan, months);
        if (!(amount > 0)) fail(409, 'PLAN_PRICE_MISSING', 'This plan has no price yet.');
        const user = (await tx.query<{ email: string; full_name: string }>('SELECT email,full_name FROM users WHERE id=$1', [by])).rows[0];
        const id = randomUUID(), reference = `${REFERENCE_PREFIX}${id.slice(0, 8).toUpperCase()}-${Date.now()}`;
        await tx.query(`INSERT INTO vendor_plan_payments(id,vendor_id,plan_code,months,amount_kobo,provider,reference,expires_at)
          VALUES($1,$2,$3,$4,$5,'paystack',$6,now()+interval '30 minutes')`, [id, by, plan.code, months, amount, reference]);
        return { id, reference, amount, email: user.email, name: user.full_name };
      });
      try {
        const session = await createProviderCheckout('paystack', { reference: prepared.reference, amountKobo: prepared.amount, email: prepared.email, name: prepared.name, orderId: prepared.id, origin, callbackPath: '/api/vendor-plans/callback', metadata: { vendorPlanPaymentId: prepared.id, kind: 'vendor_plan' } });
        return { url: session.url, reference: prepared.reference };
      } catch (error) {
        await db.query("UPDATE vendor_plan_payments SET status='failed',failure_reason='Checkout could not start.' WHERE id=$1 AND status='pending'", [prepared.id]);
        if (error instanceof PaymentProviderError) fail(502, 'CHECKOUT_UNAVAILABLE', 'Paystack checkout could not start. Try again shortly.');
        throw error;
      }
    },
    async adminView(secret: string | undefined) {
      if (!flags().enabled) return { enabled: false as const };
      return db.transaction(async tx => {
        await actor(tx, secret, 'admin');
        const plans = (await tx.query<PlanRow>('SELECT * FROM vendor_plans ORDER BY rank')).rows.map(presentPlan);
        const periods = (await tx.query<{ id: string; vendor_id: string; business_name: string | null; plan_code: string; name: string; starts_at: Date; ends_at: Date; source: string; note: string }>(`SELECT pp.id,pp.vendor_id,a.business_name,pp.plan_code,p.name,pp.starts_at,pp.ends_at,pp.source,pp.note
          FROM vendor_plan_periods pp JOIN vendor_plans p ON p.code=pp.plan_code LEFT JOIN vendor_applications a ON a.user_id=pp.vendor_id
          WHERE pp.cancelled_at IS NULL AND pp.ends_at>now() ORDER BY pp.ends_at LIMIT 300`)).rows
          .map(r => ({ id: r.id, vendorId: r.vendor_id, vendor: r.business_name ?? 'Vendor', plan: r.plan_code, name: r.name, startsAt: new Date(r.starts_at).toISOString(), endsAt: new Date(r.ends_at).toISOString(), source: r.source, note: r.note }));
        const payments = (await tx.query<PaymentRow & { business_name: string | null }>(`SELECT pay.*,a.business_name FROM vendor_plan_payments pay LEFT JOIN vendor_applications a ON a.user_id=pay.vendor_id
          ORDER BY pay.created_at DESC LIMIT 50`)).rows
          .map(r => ({ id: r.id, vendor: r.business_name ?? 'Vendor', plan: r.plan_code, months: r.months, amountKobo: String(r.amount_kobo), reference: r.reference, status: r.status, createdAt: new Date(r.created_at).toISOString() }));
        const vendors = (await tx.query<{ user_id: string; business_name: string }>(`SELECT a.user_id,a.business_name FROM vendor_applications a WHERE a.status='approved' ORDER BY lower(a.business_name) LIMIT 500`)).rows
          .map(r => ({ id: r.user_id, name: r.business_name }));
        return { enabled: true as const, checkout: flags().checkout, plans, periods, payments, vendors };
      });
    },
    async savePlan(secret: string | undefined, code: string, input: Record<string, unknown>) {
      if (!flags().enabled) fail(503, 'PLANS_OFF', 'Fendora plans are not switched on.');
      const name = text(input.name, 'name', 2, 40), summary = typeof input.summary === 'string' ? input.summary.trim().slice(0, 160) : '';
      const monthly = Number(input.monthlyKobo), yearly = Number(input.yearlyKobo), version = Number(input.version);
      if (!Number.isInteger(monthly) || monthly < 0 || monthly > 100000000 || monthly % 100 !== 0) fail(400, 'INVALID_PRICE', 'Monthly price must be whole naira up to ₦1,000,000.');
      if (!Number.isInteger(yearly) || yearly < 0 || yearly > 1200000000 || yearly % 100 !== 0) fail(400, 'INVALID_PRICE', 'Yearly price must be whole naira up to ₦12,000,000.');
      if (!Array.isArray(input.perks) || input.perks.length > 12 || input.perks.some(p => typeof p !== 'string' || !p.trim() || p.length > 80)) fail(400, 'INVALID_PERKS', 'List up to 12 perks of 80 characters or fewer.');
      const perks = (input.perks as string[]).map(p => p.trim()), active = input.active !== false;
      return db.transaction(async tx => {
        const by = await actor(tx, secret, 'admin');
        const plan = (await tx.query<PlanRow>('SELECT * FROM vendor_plans WHERE code=$1 FOR UPDATE', [code])).rows[0];
        if (!plan) fail(404, 'PLAN_NOT_FOUND', 'Plan not found.');
        if (plan.version !== version) fail(409, 'STALE_PLAN', 'This plan changed since you opened it. Reload and try again.');
        if (plan.code === 'standard' && (monthly !== 0 || yearly !== 0 || !active)) fail(400, 'STANDARD_IS_FREE', 'Standard stays free and active.');
        if (plan.code !== 'standard' && active && (monthly === 0 || yearly === 0)) fail(400, 'PRICE_REQUIRED', 'A paid plan needs a monthly and a yearly price.');
        const row = (await tx.query<PlanRow>(`UPDATE vendor_plans SET name=$2,summary=$3,perks=$4,monthly_kobo=$5,yearly_kobo=$6,active=$7,version=version+1,updated_by=$8,updated_at=now()
          WHERE code=$1 RETURNING *`, [code, name, summary, perks, monthly, yearly, active, by])).rows[0];
        return { plan: presentPlan(row) };
      });
    },
    async grant(secret: string | undefined, input: Record<string, unknown>) {
      if (!flags().enabled) fail(503, 'PLANS_OFF', 'Fendora plans are not switched on.');
      const vendorId = uuid(input.vendorId), planCode = text(input.planCode, 'planCode', 2, 32), months = Number(input.months), note = text(input.note, 'note', 10, 500);
      if (!MONTH_OPTIONS.includes(months as 1 | 3 | 12)) fail(400, 'INVALID_MONTHS', 'Choose 1, 3 or 12 months.');
      return db.transaction(async tx => {
        const by = await actor(tx, secret, 'admin');
        const plan = (await tx.query<PlanRow>('SELECT * FROM vendor_plans WHERE code=$1', [planCode])).rows[0];
        if (!plan || plan.code === 'standard') fail(404, 'PLAN_NOT_FOUND', 'Choose a paid plan to grant.');
        const vendor = (await tx.query("SELECT 1 FROM vendor_applications WHERE user_id=$1 AND status='approved'", [vendorId])).rows[0];
        if (!vendor) fail(404, 'VENDOR_NOT_FOUND', 'Approved vendor not found.');
        const start = await periodStart(tx, vendorId, planCode), end = addMonths(start, months), id = randomUUID();
        await tx.query(`INSERT INTO vendor_plan_periods(id,vendor_id,plan_code,starts_at,ends_at,source,granted_by,note) VALUES($1,$2,$3,$4,$5,'admin_grant',$6,$7)`, [id, vendorId, planCode, start, end, by, note]);
        return { id, startsAt: start.toISOString(), endsAt: end.toISOString() };
      });
    },
    async cancelPeriod(secret: string | undefined, id: string, input: Record<string, unknown>) {
      if (!flags().enabled) fail(503, 'PLANS_OFF', 'Fendora plans are not switched on.');
      const reason = text(input.reason, 'reason', 10, 500);
      return db.transaction(async tx => {
        const by = await actor(tx, secret, 'admin');
        const row = (await tx.query<{ id: string }>(`UPDATE vendor_plan_periods SET cancelled_at=now(),cancelled_by=$2,cancel_reason=$3
          WHERE id=$1 AND cancelled_at IS NULL RETURNING id`, [uuid(id), by, reason])).rows[0];
        if (!row) fail(404, 'PERIOD_NOT_FOUND', 'Active plan period not found.');
        return { cancelled: true };
      });
    },
  };
}
