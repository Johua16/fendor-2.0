import type { Database } from './database.ts';
import { actor } from './catalogue.ts';
import { fail } from './identity.ts';

// Vendor sales dashboard: read-only figures built from the vendor's own order requests.
// Sales value is the product subtotal the vendor priced (unit price x quantity, from the
// order's product snapshot). Packaging and delivery are Fendora's and are never counted.
// No customer, recipient or payment-record details leave this module.

export type SalesPeriod = '7d' | '30d' | '90d' | '12m' | 'all';
export const SALES_PERIODS: SalesPeriod[] = ['7d', '30d', '90d', '12m', 'all'];
export type PayoutStatus = 'eligible' | 'in_progress' | 'on_hold';

const PAID_IN_PROGRESS = new Set(['confirmed', 'preparing', 'ready_for_dispatch', 'out_for_delivery']);
const OPEN = new Set(['checking_availability', 'reserved', 'awaiting_payment']);
const REVERSED = new Set(['refunded', 'returned', 'delivery_failed']);
const LOST = new Set(['cancelled', 'unavailable']);
const DAY = 86400000;
// Lagos has no daylight saving: bucket by West Africa Time (UTC+1).
const WAT = 3600000;

type Row = { id: string; state: string; quantity: number; product_variant_id: string; product_snapshot: Record<string, unknown>; created_at: Date | string; payment_verified: boolean; financial_hold: boolean; delivered_at: Date | string | null };

const day = (ms: number) => new Date(ms + WAT).toISOString().slice(0, 10);
const month = (ms: number) => new Date(ms + WAT).toISOString().slice(0, 7);

function periodStart(period: SalesPeriod, now: number): number | null {
  if (period === 'all') return null;
  if (period === '12m') { const d = new Date(now + WAT); return Date.UTC(d.getUTCFullYear() - 1, d.getUTCMonth() + 1, 1) - WAT; }
  const days = period === '7d' ? 7 : period === '30d' ? 30 : 90;
  return Date.parse(day(now) + 'T00:00:00Z') - WAT - (days - 1) * DAY;
}

/** Empty, ordered buckets so the chart shows quiet days/weeks/months as zero rather than skipping them. */
export function buckets(period: SalesPeriod, now: number, earliest: number | null): { key: string; label: string; start: number }[] {
  const start = periodStart(period, now) ?? earliest ?? now;
  const out: { key: string; label: string; start: number }[] = [];
  if (period === '7d' || period === '30d') {
    for (let t = Date.parse(day(start) + 'T00:00:00Z'); t <= now + WAT; t += DAY) {
      const key = new Date(t).toISOString().slice(0, 10);
      out.push({ key, label: new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }), start: t - WAT });
    }
  } else if (period === '90d') {
    for (let t = Date.parse(day(start) + 'T00:00:00Z'); t <= now + WAT; t += 7 * DAY) {
      out.push({ key: new Date(t).toISOString().slice(0, 10), label: 'Week of ' + new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }), start: t - WAT });
    }
  } else {
    const s = new Date(start + WAT), e = new Date(now + WAT);
    for (let y = s.getUTCFullYear(), m = s.getUTCMonth(); y < e.getUTCFullYear() || (y === e.getUTCFullYear() && m <= e.getUTCMonth()); m === 11 ? (y++, m = 0) : m++) {
      const t = Date.UTC(y, m, 1);
      out.push({ key: new Date(t).toISOString().slice(0, 7), label: new Date(t).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }), start: t - WAT });
    }
  }
  return out;
}

function bucketKey(period: SalesPeriod, ms: number, list: { key: string; start: number }[]) {
  if (period === '7d' || period === '30d') return day(ms);
  if (period === '12m' || period === 'all') return month(ms);
  let key = list[0]?.key;
  for (const b of list) if (b.start <= ms) key = b.key;
  return key;
}

export function vendorSales(db: Database, now: () => number = Date.now) {
  return {
    async summary(secret: string | undefined, query: URLSearchParams) {
      if ([...query.keys()].some(k => k !== 'period' || query.getAll(k).length !== 1)) fail(400, 'INVALID_INPUT', 'Invalid query.');
      const period = (query.get('period') ?? '30d') as SalesPeriod;
      if (!SALES_PERIODS.includes(period)) fail(400, 'INVALID_INPUT', 'Choose 7d, 30d, 90d, 12m or all.');
      return db.transaction(async tx => {
        const by = await actor(tx, secret, 'vendor');
        const rows = (await tx.query<Row>(`SELECT o.id,o.state,o.quantity,o.product_variant_id,o.product_snapshot,o.created_at,o.payment_verified,o.financial_hold,
          (SELECT max(e.created_at) FROM order_events e WHERE e.order_id=o.id AND e.to_state='delivered') AS delivered_at
          FROM order_requests o WHERE o.vendor_id=$1 ORDER BY o.created_at`, [by])).rows;
        return summarise(rows, period, now());
      });
    },
  };
}

export function summarise(rows: Row[], period: SalesPeriod, nowMs: number) {
  const start = periodStart(period, nowMs);
  const length = start == null ? null : nowMs - start;
  const at = (r: Row) => new Date(r.created_at).getTime();
  const value = (r: Row) => Number(r.product_snapshot?.unitPriceKobo ?? 0) * r.quantity;
  const paid = (r: Row) => r.payment_verified && (r.state === 'delivered' || PAID_IN_PROGRESS.has(r.state));
  const inPeriod = rows.filter(r => start == null || at(r) >= start);
  const previous = length == null ? [] : rows.filter(r => at(r) >= start! - length && at(r) < start!);

  const sales = (list: Row[]) => list.filter(paid).reduce((s, r) => s + value(r), 0);
  const paidRows = inPeriod.filter(paid);
  const salesKobo = sales(inPeriod);
  const list = buckets(period, nowMs, rows.length ? at(rows[0]) : null);
  const series = new Map(list.map(b => [b.key, { key: b.key, label: b.label, salesKobo: 0, orders: 0 }]));
  for (const r of paidRows) { const b = series.get(bucketKey(period, at(r), list) ?? ''); if (b) { b.salesKobo += value(r); b.orders += 1; } }

  const products = new Map<string, { productVariantId: string; title: string; imagePath: string | null; units: number; orders: number; salesKobo: number }>();
  for (const r of paidRows) {
    const p = products.get(r.product_variant_id) ?? { productVariantId: r.product_variant_id, title: String(r.product_snapshot?.title ?? 'Product'), imagePath: (r.product_snapshot?.imagePath as string | null) ?? null, units: 0, orders: 0, salesKobo: 0 };
    p.title = String(r.product_snapshot?.title ?? p.title); p.units += r.quantity; p.orders += 1; p.salesKobo += value(r);
    products.set(r.product_variant_id, p);
  }

  // Payout status covers every paid order, whatever its date: money owed doesn't expire with the chart window.
  const payoutRows = rows.filter(paid).map(r => ({
    orderId: r.id, reference: r.id.slice(0, 8).toUpperCase(), title: String(r.product_snapshot?.title ?? 'Product'), quantity: r.quantity, salesKobo: value(r),
    orderedAt: new Date(r.created_at).toISOString(), deliveredAt: r.delivered_at ? new Date(r.delivered_at).toISOString() : null,
    status: (r.financial_hold ? 'on_hold' : r.state === 'delivered' ? 'eligible' : 'in_progress') as PayoutStatus,
  })).reverse();
  const payoutTotal = (s: PayoutStatus) => payoutRows.filter(p => p.status === s).reduce((t, p) => t + p.salesKobo, 0);

  return {
    period, currency: 'NGN' as const, generatedAt: new Date(nowMs).toISOString(),
    totals: {
      salesKobo, previousSalesKobo: length == null ? null : sales(previous),
      deliveredKobo: paidRows.filter(r => r.state === 'delivered').reduce((s, r) => s + value(r), 0),
      paidOrders: paidRows.length, previousPaidOrders: length == null ? null : previous.filter(paid).length,
      deliveredOrders: paidRows.filter(r => r.state === 'delivered').length,
      unitsSold: paidRows.reduce((s, r) => s + r.quantity, 0),
      averageOrderKobo: paidRows.length ? Math.round(salesKobo / paidRows.length) : 0,
      openRequests: inPeriod.filter(r => OPEN.has(r.state)).length,
      openRequestsKobo: inPeriod.filter(r => OPEN.has(r.state)).reduce((s, r) => s + value(r), 0),
      cancelledOrders: inPeriod.filter(r => LOST.has(r.state)).length,
      reversedOrders: inPeriod.filter(r => REVERSED.has(r.state)).length,
      requests: inPeriod.length,
    },
    series: [...series.values()],
    topProducts: [...products.values()].sort((a, b) => b.salesKobo - a.salesKobo || b.units - a.units).slice(0, 5),
    payouts: {
      eligibleKobo: payoutTotal('eligible'), inProgressKobo: payoutTotal('in_progress'), onHoldKobo: payoutTotal('on_hold'),
      orders: payoutRows.slice(0, 25), more: Math.max(0, payoutRows.length - 25),
    },
  };
}
export type VendorSalesSummary = ReturnType<typeof summarise>;
