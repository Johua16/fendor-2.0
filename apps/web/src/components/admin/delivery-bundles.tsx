'use client';
import { useCallback, useEffect, useState } from 'react';
import { adminLogistics, type ProviderView } from '../../lib/client/logistics';
import styles from './logistics-centre.module.css';

type Bundle = {
  id: string; reference: string; state: string; stateText: string; version: number; deliveryTotalKobo: number | null; expiresAt: string | null; providerId: string | null; quoteSource: string | null; quoteReference: string | null;
  providerCostKobo: number | null; separateKobo: number | null; durationMinutes: number | null; leadShipmentId: string | null; closedReason: string | null;
  orders: { orderId: string; title: string; vendor: string | null; state: string; paid: boolean; deliveryShareKobo: number | null }[];
  shipments: { orderId: string; shipmentId: string | null; reference: string | null; state: string | null; providerId: string | null; hasPickupPoint: boolean; hasDeliveryPoint: boolean; costShareKobo: number | null }[];
};
const naira = (k: number | null | undefined) => k === null || k === undefined ? '—' : `₦${(k / 100).toLocaleString('en-NG')}`;
const toKobo = (v: FormDataEntryValue | null) => Math.round(Number(v ?? 0) * 100);

/**
 * Combined deliveries: one courier trip collecting gifts from several vendors for one recipient.
 * Priced from the courier's multi-stop estimate, or a price the courier confirmed in writing; split when not possible.
 */
export function DeliveryBundles({ providers }: { providers: ProviderView[] }) {
  const [list, setList] = useState<Bundle[] | null>(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [off, setOff] = useState(false);
  const load = useCallback(async () => { try { setList((await adminLogistics<{ bundles: Bundle[] }>('bundles')).bundles); } catch (e) { setOff(true); setMsg(e instanceof Error ? e.message : 'Could not load.'); } }, []);
  useEffect(() => { void load(); }, [load]);
  async function run(path: string, body: Record<string, unknown>, done: string) { setBusy(true); setMsg(''); try { await adminLogistics(path, body); setMsg(done); await load(); } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not save.'); } finally { setBusy(false); } }
  if (off) return <div className={styles.callout}><b>Combined deliveries are switched off</b><p>Set <code>LOGISTICS_BUNDLES=true</code> after migration 035 is applied. {msg}</p></div>;
  if (!list) return <p>Loading…</p>;
  const active = providers.filter(p => p.active);
  return <section className={styles.card}>
    <h2>Combined deliveries</h2>
    <p className={styles.hint}>Gifts from several vendors for one recipient, collected on one trip. Price them with the courier’s multi-stop estimate (GoCaby) or a price the courier confirmed in writing (for example JAM-Forte on WhatsApp). If one trip is not possible or not cheaper, split it and each gift is delivered on its own.</p>
    {msg && <div className={styles.notice} role="status">{msg}</div>}
    {list.length === 0 && <p>No combined deliveries waiting.</p>}
    {list.map(b => <details key={b.id} className={styles.action} open={b.state === 'awaiting_quote'}>
      <summary><b>{b.reference}</b> · {b.orders.length} gifts · {b.stateText}{b.deliveryTotalKobo !== null ? ` · ${naira(b.deliveryTotalKobo)}` : ''}</summary>
      <div className={styles.mini}>
        {b.orders.map(o => { const s = b.shipments.find(x => x.orderId === o.orderId); return <p key={o.orderId}><b>{o.title}</b> · {o.vendor ?? 'vendor'} · order {o.state.replaceAll('_', ' ')}{o.paid ? ' · PAID' : ''} · {s?.reference ? `${s.reference} (${s.state?.replaceAll('_', ' ')}, ${s.providerId})${s.hasPickupPoint && s.hasDeliveryPoint ? '' : ' · route points missing'}${s.shipmentId === b.leadShipmentId ? ' · FIRST PICKUP (book from here)' : ''}` : 'no shipment yet'}{o.deliveryShareKobo !== null ? ` · share ${naira(o.deliveryShareKobo)}` : ''}</p>; })}
        {b.providerCostKobo !== null && <p>Courier cost {naira(b.providerCostKobo)} · customer {naira(b.deliveryTotalKobo)}{b.separateKobo !== null ? ` · separate trips would cost ${naira(b.separateKobo)}` : ''} · {b.quoteSource === 'provider_estimate' ? 'courier estimate' : `confirmed by the courier (${b.quoteReference})`} · held until {b.expiresAt ? new Date(b.expiresAt).toLocaleString() : '—'}</p>}
      </div>
      {['awaiting_quote', 'quoted'].includes(b.state) && <>
        <form className={styles.action} onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget), mode = String(f.get('mode'));
          void run(`bundles/${b.id}/quote`, { version: b.version, providerId: f.get('provider'), mode, validHours: Number(f.get('hours')), ...(mode === 'confirmed' ? { providerCostKobo: toKobo(f.get('cost')), providerReference: f.get('ref') } : {}), ...(f.get('total') ? { totalKobo: toKobo(f.get('total')) } : {}), ...(f.get('higher') === 'on' ? { allowHigher: true } : {}), ...(f.get('note') ? { note: f.get('note') } : {}) }, 'Combined price saved. The customer can check out each gift.'); }}>
          <h3>Price the trip</h3>
          <div className={styles.two}><label>Courier<select name="provider" required defaultValue={b.providerId ?? active[0]?.id}>{active.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label>Price from<select name="mode" defaultValue="confirmed"><option value="estimate">Courier’s multi-stop estimate (API)</option><option value="confirmed">Price the courier confirmed in writing</option></select></label></div>
          <div className={styles.two}><label>Courier’s confirmed price, ₦ (written price only)<input name="cost" inputMode="decimal" /></label><label>Courier’s reference (message, quote no.)<input name="ref" minLength={3} maxLength={120} /></label></div>
          <div className={styles.two}><label>Customer delivery total, ₦ (blank = courier price)<input name="total" inputMode="decimal" /></label><label>Hold price for (hours)<input name="hours" type="number" min={1} max={72} defaultValue={24} /></label></div>
          <label>Note (needed if charging less than cost)<input name="note" maxLength={300} /></label>
          <label className={styles.check}><input type="checkbox" name="higher" /> Use one trip even if it is not cheaper than separate trips</label>
          <p className={styles.hint}>Every gift needs vendor-confirmed stock, the same recipient details and a shipment with this courier (opened automatically). The API estimate also needs route points on each shipment.</p>
          <button className={styles.primary} disabled={busy}>Save combined price</button>
        </form>
        <form className={styles.inline} onSubmit={e => { e.preventDefault(); void run(`bundles/${b.id}/split`, { version: b.version, reason: new FormData(e.currentTarget).get('reason') }, 'Split. Each gift is now delivered on its own.'); }}>
          <label>Reason to deliver separately<input name="reason" required minLength={10} maxLength={500} /></label><button className={styles.secondary} disabled={busy}>Split</button></form>
      </>}
      {b.state === 'quoted' && <p className={styles.hint}>When every gift is paid and ready for pickup, book the trip from the first pickup’s shipment (“Book with courier”), or book it by hand and record the same courier reference on each parcel.</p>}
    </details>)}
  </section>;
}
