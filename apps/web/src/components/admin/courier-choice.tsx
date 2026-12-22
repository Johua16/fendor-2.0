'use client';
import { useCallback, useEffect, useState } from 'react';
import { adminLogistics, type AdminShipment, type CombinableShipment, type CourierComparison, type RouteComparison } from '../../lib/client/logistics';
import styles from './logistics-centre.module.css';

const naira = (k: number | null | undefined) => k === null || k === undefined ? '—' : `₦${(k / 100).toLocaleString('en-NG')}`;
const CHOOSABLE = ['awaiting_vendor_confirmation', 'awaiting_logistics_quotation', 'awaiting_logistics_acceptance', 'ready_for_payment', 'paid', 'preparing_parcel', 'ready_for_pickup'];

/** Compare couriers, take or override the recommendation, and compare a combined pickup route. Nothing here books. */
export function CourierChoice({ shipment: s, canQuote, onChange }: { shipment: AdminShipment; canQuote: boolean; onChange: () => Promise<void> }) {
  const [c, setC] = useState<CourierComparison | null>(null), [others, setOthers] = useState<CombinableShipment[]>([]), [route, setRoute] = useState<RouteComparison | null>(null);
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [pick, setPick] = useState('');
  const open = CHOOSABLE.includes(s.state);
  const load = useCallback(async () => {
    try { const latest = (await adminLogistics<{ comparison: CourierComparison | null }>(`shipments/${s.id}/comparison`)).comparison; setC(latest); setPick(latest?.recommendedProviderId ?? ''); } catch { setC(null); }
    if (open) try { setOthers((await adminLogistics<{ shipments: CombinableShipment[] }>(`shipments/${s.id}/combinable`)).shipments); } catch { setOthers([]); }
  }, [s.id, open]);
  useEffect(() => { void load(); }, [load]);
  async function run(fn: () => Promise<string>) { setBusy(true); setMsg(''); try { setMsg(await fn()); } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not save.'); } finally { setBusy(false); } }
  if (!open && !c) return null;
  const usable = !!c && !c.expired && !c.selectedProviderId, override = !!pick && pick !== c?.recommendedProviderId;
  const mine = c?.offers.find(o => o.providerId === s.providerId), quotable = canQuote && !!c && !c.expired && mine?.costSource === 'live_estimate' && !mine.approximate;
  return <div className={styles.finance}>
    <h3>Choose a courier</h3>
    {msg && <div className={styles.notice} role="status">{msg}</div>}
    {open && <button className={styles.primary} disabled={busy} onClick={() => run(async () => { const r = await adminLogistics<CourierComparison>(`shipments/${s.id}/comparison`, {}); setC(r); setPick(r.recommendedProviderId ?? ''); return 'Prices checked. Nothing has been booked.'; })}>{c ? 'Compare again' : 'Compare couriers'}</button>}
    {c && <>
      <div className={styles.offers}>{c.offers.map(o => <div key={o.providerId} className={styles.offer} data-recommended={o.providerId === c.recommendedProviderId} data-blocked={!o.eligible}>
        <p><b>{o.name}</b>{o.providerId === c.recommendedProviderId && <em>Recommended</em>}{o.providerId === s.providerId && <em>Current</em>}</p>
        <strong>{naira(o.costKobo)}</strong>
        <small>{o.costSource === 'live_estimate' ? o.approximate ? 'Indicative price' : 'Live price' : o.costSource === 'rate_card' ? 'Agreed rate' : 'No price'} · {o.durationMinutes ? `about ${o.durationMinutes} min` : 'time not given'}{o.distanceKm !== null ? ` · ${o.distanceKm} km direct` : ''}</small>
        <small>{o.record.verified} delivered · {o.record.failed} failed · {o.record.incidents} incidents{o.score !== null ? ` · score ${o.score}` : ''}</small>
        <small>Billing {o.billingReady ? 'ready' : 'not agreed'} · {o.booking === 'api' ? 'books by API' : 'booked by hand'}</small>
        {o.blockers.length > 0 && <ul>{o.blockers.map(b => <li key={b}>{b}</li>)}</ul>}
        {o.warnings.length > 0 && <small>Note: {o.warnings.join('; ')}</small>}
      </div>)}</div>
      <p className={styles.hint}>{c.reasons.join(' ')}</p>
      {c.selectedProviderId && <p className={styles.hint}>Chosen: <b>{c.offers.find(o => o.providerId === c.selectedProviderId)?.name}</b>{c.selectionReason ? ` · override: ${c.selectionReason}` : ' · as recommended'}</p>}
      {c.expired && open && <p className={styles.hint}>These prices are over 30 minutes old. Compare again to choose.</p>}
      {usable && open && c.offers.some(o => o.eligible) && <form className={styles.inline} onSubmit={e => { e.preventDefault(); const reason = String(new FormData(e.currentTarget).get('reason') ?? ''); void run(async () => { await adminLogistics(`comparisons/${c.id}/select`, { version: s.version, providerId: pick, ...(override ? { reason } : {}) }); await onChange(); await load(); return 'Courier chosen.'; }); }}>
        <label>Courier<select value={pick} required onChange={e => setPick(e.target.value)}><option value="">Choose…</option>{c.offers.filter(o => o.eligible).map(o => <option key={o.providerId} value={o.providerId}>{o.name}{o.providerId === c.recommendedProviderId ? ' (recommended)' : ''}</option>)}</select></label>
        {override && <label>Why not the recommended one?<input name="reason" required minLength={10} maxLength={500} /></label>}
        <button className={styles.primary} disabled={busy || !pick}>Use this courier</button></form>}
      {quotable && <button className={styles.secondary} disabled={busy} onClick={() => run(async () => { await adminLogistics(`shipments/${s.id}/quote`, { version: s.version, comparisonId: c.id }); await onChange(); return `Quote issued from ${mine!.name}’s live price.`; })}>Issue quote from {mine!.name}’s price ({naira(mine!.costKobo)})</button>}
    </>}
    {open && others.length > 0 && <div className={styles.callout}><b>{others.length === 1 ? 'Another parcel is' : `${others.length} other parcels are`} going to the same recipient</b>
      <p>{others.map(o => `${o.reference}${o.vendor ? ` from ${o.vendor}` : ''}${o.originArea ? ` (${o.originArea})` : ''}`).join('; ')}</p>
      <button className={styles.secondary} disabled={busy} onClick={() => run(async () => { setRoute(await adminLogistics<RouteComparison>('route-comparison', { shipmentIds: [s.id, ...others.map(o => o.id)] })); return 'Routes compared. Nothing has been booked.'; })}>Compare one combined trip</button>
      {route && <><div className={styles.offers}>
        <div className={styles.offer} data-recommended={route.cheaper === 'separate'}><p><b>Separate trips</b></p><strong>{naira(route.separate.totalKobo)}</strong><small>{route.separate.legs.map(l => `${l.from} ${naira(l.feeKobo)}`).join(' · ')}</small></div>
        <div className={styles.offer} data-recommended={route.cheaper === 'combined'}><p><b>One combined trip</b><em>Not bookable yet</em></p><strong>{naira(route.combined.totalKobo)}</strong><small>Pickups: {route.combined.pickupOrder.map(p => p.from).join(', then ')}{route.combined.durationMinutes ? ` · about ${route.combined.durationMinutes} min` : ''}</small></div></div>
        <p className={styles.hint}>{route.savingKobo > 0 ? `Combining would save ${naira(route.savingKobo)}. ` : 'Combining saves nothing here. '}{route.approximate ? 'Indicative: some exact points are missing. ' : ''}{route.environment === 'sandbox' ? 'Test-system prices. ' : ''}{route.note}</p></>}
    </div>}
  </div>;
}
