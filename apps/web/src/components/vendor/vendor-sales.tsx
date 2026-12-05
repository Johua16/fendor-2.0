'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getVendorSales, type SalesPeriod, type VendorPayoutStatus, type VendorSalesSummary } from '../../lib/client/marketplace';
import { useLiveRefresh } from '../../lib/client/live';
import { Icon } from '../ui/icon';
import styles from './vendor-sales.module.css';

const PERIODS: [SalesPeriod, string, string][] = [['7d', '7 days', 'last 7 days'], ['30d', '30 days', 'last 30 days'], ['90d', '90 days', 'last 90 days'], ['12m', '12 months', 'last 12 months'], ['all', 'All time', 'all time']];
const money = (kobo: number) => new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(kobo / 100);
const compact = (kobo: number) => new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', notation: 'compact', maximumFractionDigits: 1 }).format(kobo / 100);
const date = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' });
const PAYOUT: Record<VendorPayoutStatus, { label: string; icon: 'check-circle' | 'truck' | 'alert-triangle' }> = {
  eligible: { label: 'Delivered · for settlement', icon: 'check-circle' },
  in_progress: { label: 'Paid · in fulfilment', icon: 'truck' },
  on_hold: { label: 'On hold', icon: 'alert-triangle' },
};

function niceMax(value: number) {
  if (value <= 0) return 100000; // ₦1,000 so an empty chart still has a scale
  const step = 10 ** Math.floor(Math.log10(value));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * step >= value) return m * step;
  return 10 * step;
}

function Change({ now, before, format }: { now: number; before: number | null; format: (n: number) => string }) {
  if (before == null) return <p>Since you joined Fendora</p>;
  if (before === 0) return <p>{now > 0 ? 'Up from nothing in the previous period' : 'Same as the previous period'}</p>;
  const pct = Math.round(((now - before) / before) * 100);
  return <p className={pct > 0 ? styles.up : pct < 0 ? styles.down : ''}>{pct > 0 ? '▲' : pct < 0 ? '▼' : '='} {Math.abs(pct)}% vs previous period ({format(before)})</p>;
}

function SalesChart({ data }: { data: VendorSalesSummary }) {
  const [active, setActive] = useState<number | null>(null);
  const max = niceMax(Math.max(...data.series.map(s => s.salesKobo), 0));
  const ticks = [max, max / 2, 0];
  const n = data.series.length;
  const showLabel = (i: number) => n <= 7 || i === 0 || i === n - 1 || i === Math.floor((n - 1) / 2);
  const point = active == null ? null : data.series[active];
  return <figure className={styles.chart} aria-label="Sales over time">
    <div className={styles.plot} onMouseLeave={() => setActive(null)}>
      {ticks.map(t => <div key={t} className={styles.grid} style={{ bottom: `${(t / max) * 100}%` }}><span>{compact(t)}</span></div>)}
      <div className={styles.bars} style={{ gap: n > 40 ? 1 : n > 14 ? 2 : 6 }}>
        {data.series.map((s, i) => <button type="button" key={s.key} className={`${styles.col} ${active === i ? styles.on : ''}`} onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)} aria-label={`${s.label}: ${money(s.salesKobo)} from ${s.orders} paid order${s.orders === 1 ? '' : 's'}`}>
          <i style={{ height: s.salesKobo ? `max(3px, ${(s.salesKobo / max) * 100}%)` : 0 }} />
        </button>)}
      </div>
      {point && <div role="status" className={styles.tip} style={{ left: `${((active! + 0.5) / n) * 100}%` }}><small>{point.label}</small><b>{money(point.salesKobo)}</b><span>{point.orders} paid order{point.orders === 1 ? '' : 's'}</span></div>}
    </div>
    <div className={styles.axis} aria-hidden="true">{data.series.map((s, i) => <span key={s.key}>{showLabel(i) ? s.label.replace('Week of ', '') : ''}</span>)}</div>
    <table className={styles.srOnly}><caption>Sales by {data.period === '12m' || data.period === 'all' ? 'month' : data.period === '90d' ? 'week' : 'day'}</caption><thead><tr><th>Period</th><th>Sales</th><th>Paid orders</th></tr></thead><tbody>{data.series.map(s => <tr key={s.key}><td>{s.label}</td><td>{money(s.salesKobo)}</td><td>{s.orders}</td></tr>)}</tbody></table>
  </figure>;
}

export function VendorSales() {
  const [period, setPeriod] = useState<SalesPeriod>('30d');
  const [data, setData] = useState<VendorSalesSummary | null>(null);
  const [error, setError] = useState('');
  const [allPayouts, setAllPayouts] = useState(false);
  const request = useRef(0);
  const load = useCallback(async (silent = false) => {
    const id = ++request.current;
    if (!silent) setError('');
    try { const next = await getVendorSales(period); if (id === request.current) setData(next); }
    catch (e) { if (!silent && id === request.current) setError(e instanceof Error ? e.message : 'Could not load your sales.'); }
  }, [period]);
  useEffect(() => { void load(); }, [load]);
  useLiveRefresh(() => load(true));
  const label = PERIODS.find(p => p[0] === period)![2];
  const t = data?.totals;
  return <div className={styles.page}>
    <div className={styles.head}>
      <div><small>STORE MANAGEMENT · SALES</small><h1>Sales dashboard</h1><p>What your store has sold through Fendora, your best sellers, and where each paid order is on the way to settlement.</p></div>
      <div className={styles.periods} role="group" aria-label="Date range">{PERIODS.map(([key, text]) => <button key={key} type="button" aria-pressed={period === key} onClick={() => setPeriod(key)}>{text}</button>)}</div>
    </div>
    {error && <div className={styles.error} role="alert"><b>We couldn&apos;t load your sales.</b> {error} <button type="button" onClick={() => void load()}>Try again</button></div>}
    {!data && !error && <div className={styles.loading} aria-busy="true">Loading your sales…</div>}
    {data && t && <>
      <div className={styles.kpis}>
        <article className={styles.hero}><small>SALES · {label.toUpperCase()}</small><strong>{money(t.salesKobo)}</strong><Change now={t.salesKobo} before={t.previousSalesKobo} format={money} /><em>Your product prices on paid orders. Fendora&apos;s packaging and delivery charges are not included.</em></article>
        <article><small>PAID ORDERS</small><strong>{t.paidOrders}</strong><Change now={t.paidOrders} before={t.previousPaidOrders} format={String} /></article>
        <article><small>ITEMS SOLD</small><strong>{t.unitsSold}</strong><p>{t.deliveredOrders} order{t.deliveredOrders === 1 ? '' : 's'} delivered</p></article>
        <article><small>AVERAGE ORDER</small><strong>{money(t.averageOrderKobo)}</strong><p>Per paid order</p></article>
      </div>
      <section className={styles.card}>
        <header><div><h2>Sales over time</h2><p>Paid orders by the date the customer ordered, West Africa Time.</p></div></header>
        {t.paidOrders ? <SalesChart data={data} /> : <div className={styles.empty}><Icon name="chart" /><b>No paid orders in the {label}</b><p>Sales appear here once Fendora verifies a customer&apos;s payment.{t.openRequests ? ` You have ${t.openRequests} open request${t.openRequests === 1 ? '' : 's'} in progress.` : ''}</p></div>}
      </section>
      <div className={styles.split}>
        <section className={styles.card}>
          <header><div><h2>Top products</h2><p>By sales, {label}</p></div><Link href="/vendor/products">Products <Icon name="arrow-right" /></Link></header>
          {data.topProducts.length ? <ol className={styles.top}>{data.topProducts.map((p, i) => <li key={p.productVariantId}>
            <span className={styles.rank}>{i + 1}</span>
            {p.imagePath ? <Image src={p.imagePath} width={44} height={44} alt="" unoptimized /> : <span className={styles.noImg}><Icon name="package" /></span>}
            <div><b>{p.title}</b><small>{p.units} sold · {p.orders} order{p.orders === 1 ? '' : 's'}</small><span className={styles.meter}><i style={{ width: `${(p.salesKobo / data.topProducts[0].salesKobo) * 100}%` }} /></span></div>
            <strong>{money(p.salesKobo)}</strong>
          </li>)}</ol> : <p className={styles.muted}>Your best sellers will show here after your first paid order.</p>}
        </section>
        <section className={styles.card}>
          <header><div><h2>Orders</h2><p>All requests, {label}</p></div><Link href="/vendor/orders">Orders <Icon name="arrow-right" /></Link></header>
          <dl className={styles.pipeline}>
            <div><dt>Requests received</dt><dd>{t.requests}</dd></div>
            <div><dt>Waiting on stock check or payment</dt><dd>{t.openRequests}{t.openRequestsKobo ? <small> · {money(t.openRequestsKobo)}</small> : null}</dd></div>
            <div><dt>Paid</dt><dd>{t.paidOrders}</dd></div>
            <div><dt>Delivered</dt><dd>{t.deliveredOrders}<small> · {money(t.deliveredKobo)}</small></dd></div>
            <div><dt>Cancelled or unavailable</dt><dd>{t.cancelledOrders}</dd></div>
            <div><dt>Refunded, returned or failed delivery</dt><dd>{t.reversedOrders}</dd></div>
          </dl>
        </section>
      </div>
      <section className={styles.card}>
        <header><div><h2>Payout status</h2><p>Every paid order, whatever its date. Fendora collects the customer&apos;s payment and settles with you for delivered orders.</p></div><Link href="/vendor/payments">Payments <Icon name="arrow-right" /></Link></header>
        <div className={styles.payoutTiles}>
          <article><Icon name="check-circle" /><small>DELIVERED · FOR SETTLEMENT</small><strong>{money(data.payouts.eligibleKobo)}</strong></article>
          <article><Icon name="truck" /><small>PAID · IN FULFILMENT</small><strong>{money(data.payouts.inProgressKobo)}</strong></article>
          <article className={data.payouts.onHoldKobo ? styles.hold : ''}><Icon name="alert-triangle" /><small>ON HOLD</small><strong>{money(data.payouts.onHoldKobo)}</strong></article>
        </div>
        {data.payouts.orders.length ? <div className={styles.tableWrap}><table className={styles.table}>
          <thead><tr><th>Order</th><th>Product</th><th>Ordered</th><th>Delivered</th><th className={styles.num}>Amount</th><th>Status</th></tr></thead>
          <tbody>{data.payouts.orders.slice(0, allPayouts ? undefined : 8).map(o => <tr key={o.orderId}>
            <td data-label="Order">#{o.reference}</td><td data-label="Product">{o.title}{o.quantity > 1 ? ` × ${o.quantity}` : ''}</td><td data-label="Ordered">{date(o.orderedAt)}</td><td data-label="Delivered">{o.deliveredAt ? date(o.deliveredAt) : '—'}</td><td data-label="Amount" className={styles.num}>{money(o.salesKobo)}</td>
            <td data-label="Status"><span className={`${styles.chip} ${styles[o.status]}`}><Icon name={PAYOUT[o.status].icon} />{PAYOUT[o.status].label}</span></td>
          </tr>)}</tbody></table>{!allPayouts && data.payouts.orders.length > 8 && <button type="button" className={styles.more} onClick={() => setAllPayouts(true)}>Show {data.payouts.orders.length - 8} more</button>}{allPayouts && data.payouts.more > 0 && <p className={styles.muted}>Showing the latest 25 paid orders. {data.payouts.more} older order{data.payouts.more === 1 ? ' is' : 's are'} included in the totals above.</p>}</div>
          : <p className={styles.muted}>No paid orders yet.</p>}
        <p className={styles.note}><Icon name="shield-check" /><span>Settlement dates and bank references are not shown here yet. For a question about a payout, contact <Link href="/support">Fendora support</Link> with the order number. Orders on hold need Fendora to resolve a payment or delivery issue first.</span></p>
      </section>
    </>}
  </div>;
}
