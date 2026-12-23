'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { getDeliveryBundle, leaveDeliveryBundle, MarketplaceApiError, type DeliveryBundle } from '../../lib/client/marketplace';
import { CustomerHeader } from './customer-orders';
import home from './home-page.module.css';
import styles from './order-request-builder.module.css';

const money = (kobo: number) => `₦${Math.round(kobo / 100).toLocaleString('en-NG')}`;
const ORDER_STATE: Record<string, string> = { checking_availability: 'Waiting for the vendor to confirm stock', reserved: 'In stock: save delivery details, then check out', awaiting_payment: 'Waiting for payment', confirmed: 'Paid' };

/** One delivery for several gifts: what it costs in all, and each gift's share. Payment stays per gift. */
export function DeliveryBundlePage({ id }: { id: string }) {
  const [bundle, setBundle] = useState<DeliveryBundle | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setBundle(await getDeliveryBundle(id)); setError(''); } catch (e) { setError(e instanceof MarketplaceApiError ? e.message : 'This combined delivery could not be loaded.'); } }, [id]);
  useEffect(() => { void load(); }, [load]);
  async function separate() {
    if (!window.confirm('Deliver each gift on its own instead? Each will get its own delivery price.')) return;
    setBusy(true);
    try { await leaveDeliveryBundle(id); await load(); } catch (e) { setError(e instanceof MarketplaceApiError ? e.message : 'Could not change the delivery.'); } finally { setBusy(false); }
  }
  const products = bundle?.orders.reduce((n, o) => n + (o.orderTotalKobo !== null && o.deliveryShareKobo !== null ? o.orderTotalKobo - o.deliveryShareKobo : 0), 0) ?? 0;
  const live = bundle && ['awaiting_quote', 'quoted', 'booked'].includes(bundle.state);
  return <div className={home.page}><CustomerHeader /><main className={`${home.shell} ${styles.main}`}>
    <nav className={styles.back}><Link href="/orders">← Your orders</Link></nav>
    <div className={styles.head}><p className={home.kicker}>DELIVERED TOGETHER {bundle ? `· ${bundle.reference}` : ''}</p><h1>One courier trip for your gifts</h1>
      <p>The courier collects from each vendor and delivers everything to one recipient. Each vendor still sees only their own product, never the recipient.</p></div>
    {error && <div className={styles.preview}><b>{error}</b></div>}
    {!bundle ? !error && <div className={styles.empty}>Loading…</div> : <div className={styles.layout}>
      <section className={styles.items}>{bundle.orders.map(o => <article key={o.orderId}><div><small>{o.vendor ?? 'FENDORA VENDOR'}</small><h2>{o.title}</h2><p>{o.paid ? 'Paid' : ORDER_STATE[o.state] ?? o.state.replaceAll('_', ' ')}{o.deliveryShareKobo !== null ? ` · delivery share ${money(o.deliveryShareKobo)}` : ''}</p></div>{live && !o.paid && <Link href={`/orders/${o.orderId}`}>{o.state === 'reserved' && bundle.state === 'quoted' ? 'Check out' : 'Open order'}</Link>}</article>)}</section>
      <aside className={styles.summary}><h2>{bundle.stateText}</h2><dl>
        <div><dt>Gifts</dt><dd>{bundle.orders.length}</dd></div>
        <div><dt>One delivery for all</dt><dd>{bundle.deliveryTotalKobo === null ? 'Being priced' : money(bundle.deliveryTotalKobo)}</dd></div>
        {bundle.state === 'quoted' && products > 0 && <div><dt>Gifts + packaging (checked out so far)</dt><dd>{money(products)}</dd></div>}
        {bundle.expiresAt && bundle.state === 'quoted' && <div><dt>Price held until</dt><dd>{new Date(bundle.expiresAt).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}</dd></div>}
      </dl>
      <div className={styles.note}><b>How paying works</b><p>Each gift is paid on its own order page. Its delivery line is its share of the one delivery price above, so you never pay for separate trips. The courier is booked once every gift is paid.</p></div>
      {(bundle.state === 'awaiting_quote' || bundle.state === 'quoted') && !bundle.orders.some(o => o.paid) && <button disabled={busy} onClick={separate}>Deliver separately instead</button>}
      <small>Fendora never makes up a delivery price: it comes from the courier for this exact trip.</small></aside>
    </div>}
  </main></div>;
}
