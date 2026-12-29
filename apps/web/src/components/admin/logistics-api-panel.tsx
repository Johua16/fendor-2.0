'use client';
import { useCallback, useEffect, useState } from 'react';
import { adminLogistics } from '../../lib/client/logistics';
import styles from './logistics-centre.module.css';

type ApiStatus = {
  adapter: string; environment: 'sandbox' | 'live'; credentialsConfigured: boolean; apiKeyConfigured?: boolean | null; apiTokenConfigured?: boolean | null; bookingsFlag: boolean; bookingsPaused: boolean; pausedReason: string | null; version: number;
  capabilities: Record<string, unknown>; webhook?: { url: string | null; registeredAt: string | null; secret: 'worker_secret' | 'stored' | 'url_token' | null }; readiness?: { item: string; label: string; at: string | null; note: string | null; riskAccepted: boolean }[]; openBookings: Record<string, number>; webhooks7d: Record<string, number>;
  lastCheck: { at: string; billingMode: string | null; dispatchSuspended: boolean | null; receiverNotifications: { sendEmailToReceiver: boolean | null; sendSmsToReceiver: boolean | null } | null; snapshot: { walletBalanceKobo?: number | null; errors?: Record<string, string> } } | null;
};
type Booking = { id: string; environment: string; status: string; quoted_fee_kobo: string | null; provider_order_id: string | null; tracking_number: string | null; payment_status: string | null; error_code: string | null; resolution_note: string | null; created_at: string };
type ShipmentApi = {
  apiAvailable: boolean; bookingsFlag: boolean; cancelApi?: boolean;
  provider: { orderId: string | null; trackingNumber: string | null; status: string | null; paymentStatus: string | null; statusAt: string | null; deliveredAt: string | null };
  pickupPoint: { lat: number; lng: number; address?: string; contactName?: string; contactPhone?: string } | null; deliveryPoint: { lat: number; lng: number } | null;
  bookings: Booking[]; webhooks: { id: string; event_type: string; outcome: string; detail: string | null; received_at: string }[];
};
const naira = (k: number | string | null | undefined) => k === null || k === undefined ? '—' : `₦${(Number(k) / 100).toLocaleString('en-NG')}`;
const when = (v: string | null | undefined) => v ? new Date(v).toLocaleString() : '—';
const yesNo = (v: boolean | null | undefined) => v === null || v === undefined ? 'unknown' : v ? 'on' : 'off';

/** Provider API status, account check and kill switch. Hidden for providers without an API. */
export function ProviderApiCard({ providerId }: { providerId: string }) {
  const [s, setS] = useState<ApiStatus | null>(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [found, setFound] = useState<string[]>([]);
  const load = useCallback(async () => { try { setS(await adminLogistics<ApiStatus>(`providers/${providerId}/api`)); } catch { setS(null); } }, [providerId]);
  useEffect(() => { void load(); }, [load]);
  async function run(path: string, body: Record<string, unknown>, done: string) { setBusy(true); setMsg(''); try { await adminLogistics(path, body); setMsg(done); await load(); } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not save.'); } finally { setBusy(false); } }
  if (!s) return null;
  const c = s.lastCheck, n = c?.receiverNotifications, live = s.capabilities.pricing === 'live', missing = s.readiness?.filter(r => !r.at).length ?? 0, accepted = s.readiness?.filter(r => r.riskAccepted).length ?? 0;
  async function reconcile() {
    setBusy(true); setMsg('');
    try { const r = await adminLogistics<{ providerShipments: number; fendoraBookings: number; complete: boolean; unchecked: number; issues: { reference: string | null; trackingNumber: string | null; message: string }[] }>(`providers/${providerId}/api/reconcile`, {}); setFound(r.issues.map(i => `${i.reference ?? i.trackingNumber ?? '—'}: ${i.message}`)); setMsg(`${r.fendoraBookings} Fendora bookings checked against ${r.providerShipments} at the courier: ${r.issues.length ? `${r.issues.length} to look at` : 'no differences'}.${r.complete ? '' : ' Not everything could be checked.'}`); }
    catch (e) { setMsg(e instanceof Error ? e.message : 'Could not compare.'); } finally { setBusy(false); }
  }
  return <div className={styles.card}>
    <h3>API integration · {s.environment}</h3>
    {msg && <div className={styles.notice} role="status">{msg}</div>}
    <div className={styles.mini}>
      <p>Credentials: <b>{!s.credentialsConfigured ? 'missing' : s.apiKeyConfigured === false ? 'API key missing' : 'configured'}</b> · API bookings switch: <b>{s.bookingsFlag ? 'on' : 'off'}</b> · New bookings: <b>{s.bookingsPaused ? `paused${s.pausedReason ? ` (${s.pausedReason})` : ''}` : 'allowed'}</b></p>
      <p>Last account check: {c && live ? <>{when(c.at)} · {c.snapshot.errors && Object.keys(c.snapshot.errors).length ? `failed: ${Object.values(c.snapshot.errors).join(', ')}` : 'Vendor ID accepted'}</> : c ? <>{when(c.at)} · billing <b>{c.billingMode ?? 'unknown'}</b> · dispatch {c.dispatchSuspended ? <b>SUSPENDED</b> : c.dispatchSuspended === false ? 'normal' : 'unknown'}{c.snapshot.walletBalanceKobo !== undefined && c.snapshot.walletBalanceKobo !== null ? ` · wallet ${naira(c.snapshot.walletBalanceKobo)}` : ''} · recipient SMS {yesNo(n?.sendSmsToReceiver)}, email {yesNo(n?.sendEmailToReceiver)}{c.snapshot.errors && Object.keys(c.snapshot.errors).length ? ` · errors: ${Object.entries(c.snapshot.errors).map(([k, v]) => `${k} ${v}`).join(', ')}` : ''}</> : 'never'}</p>
      {(s.openBookings.uncertain ?? 0) > 0 && <p><b>{s.openBookings.uncertain} booking(s) with an unknown outcome</b> need checking in the provider dashboard.</p>}
      <p>Webhook: {live ? s.webhook?.secret === 'worker_secret' || s.webhook?.secret === 'stored' ? <>signed{s.webhook?.url ? <> · registered to <b>{s.webhook.url}</b></> : ''}. Each update is still checked with the courier before it counts</> : s.webhook?.secret === 'url_token' ? 'ready (address token, unsigned). Every update is checked with the courier before it counts' : <b>no signing secret or address token set</b> : s.webhook?.url ? <>registered to <b>{s.webhook.url}</b>{s.webhook.registeredAt ? ` on ${when(s.webhook.registeredAt)}` : ''}</> : s.webhook?.secret === 'worker_secret' ? 'secret set as a Worker secret' : <b>not registered</b>}</p>
      <p>Webhooks (7 days): {Object.entries(s.webhooks7d).map(([k, v]) => `${k.replaceAll('_', ' ')} ${v}`).join(' · ') || 'none'}</p>
    </div>
    <div className={styles.inline}>
      <button className={styles.secondary} disabled={busy || !s.credentialsConfigured} onClick={() => run(`providers/${providerId}/api/check`, {}, 'Account checked.')}>Check account</button>
      {s.capabilities.bookingLookup === true && <button className={styles.secondary} disabled={busy || !s.credentialsConfigured} onClick={() => void reconcile()}>Compare bookings with courier</button>}
      {s.bookingsPaused
        ? <form className={styles.inline} onSubmit={e => { e.preventDefault(); void run(`providers/${providerId}/api/paused`, { paused: false, version: s.version, environment: new FormData(e.currentTarget).get('env') }, 'New bookings allowed.'); }}><label>Type “{s.environment}” to allow bookings<input name="env" required /></label><button className={styles.primary} disabled={busy}>Allow new bookings</button></form>
        : <form className={styles.inline} onSubmit={e => { e.preventDefault(); void run(`providers/${providerId}/api/paused`, { paused: true, version: s.version, reason: new FormData(e.currentTarget).get('reason') }, 'New bookings paused. Existing shipments are still tracked.'); }}><label>Reason<input name="reason" required minLength={5} /></label><button className={styles.secondary} disabled={busy}>Pause new bookings</button></form>}
    </div>
    {found.length > 0 && <div className={styles.callout}><b>Bookings to look at</b>{found.map(f => <p key={f}>{f}</p>)}</div>}
    {s.adapter === 'jamforte' && s.credentialsConfigured && <InvoiceCheck providerId={providerId} />}
    {s.adapter === 'gocaby' && s.credentialsConfigured && <details className={styles.action}><summary>Webhook (signed)</summary>
      {!s.apiTokenConfigured && <p className={styles.hint}>Needs the GoCaby API token (GOCABY_API_TOKEN Worker secret) for webhook management.</p>}
      <form onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); const rotate = f.get('rotate') === 'on'; if (!rotate || window.confirm('Rotate the signing secret? The old one stops working at once.')) void run(`providers/${providerId}/api/webhook`, { url: f.get('url'), rotateSecret: rotate }, 'Webhook address saved with GoCaby.'); }}>
        <label>Webhook address<input name="url" required defaultValue={s.webhook?.url ?? (typeof window !== 'undefined' ? `${window.location.origin}/api/logistics/webhooks/gocaby` : '')} /></label>
        <label className={styles.check}><input type="checkbox" name="rotate" /> Also rotate the signing secret and store it (sealed)</label>
        <button className={styles.primary} disabled={busy || !s.apiTokenConfigured}>Save with GoCaby</button>
        <button type="button" className={styles.secondary} disabled={busy || !s.apiTokenConfigured} onClick={() => void run(`providers/${providerId}/api/webhook/test`, {}, 'GoCaby was asked to send a test delivery. It shows under Webhooks once it arrives.')}>Send test delivery</button>
      </form></details>}
    {!!s.readiness?.length && <details className={styles.action} open={missing > 0}><summary>Before live bookings: {missing ? `${missing} still to confirm` : accepted ? `${accepted} not confirmed, risk accepted` : 'all confirmed'}</summary><div className={styles.mini}>{s.readiness.map(r => <form key={r.item} onSubmit={e => { e.preventDefault(); const action = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value'); void run(`providers/${providerId}/api/readiness`, { version: s.version, item: r.item, confirmed: action === 'confirm', riskAccepted: action === 'accept', note: new FormData(e.currentTarget).get('note') }, action === 'confirm' ? 'Recorded.' : action === 'accept' ? 'Saved as a risk you accept, not as confirmed.' : 'Withdrawn.'); }}>
      <p><b>{r.riskAccepted ? '!' : r.at ? '✓' : '○'} {r.label}</b>{r.riskAccepted ? ' · Not confirmed, risk accepted' : ''}{r.at ? ` · ${when(r.at)} · ${r.note}` : ''}</p>
      <label>{r.riskAccepted ? 'Evidence now received, or why you withdraw it' : r.at ? 'Why withdraw it?' : 'Evidence (who confirmed, when, where it is written), or why you accept the risk'}<input name="note" required minLength={10} maxLength={500} /></label>{(!r.at || r.riskAccepted) && <button className={styles.secondary} value="confirm" disabled={busy}>Record as confirmed</button>}{!r.at && <button className={styles.secondary} value="accept" disabled={busy}>Accept the risk for now</button>}{r.at && <button className={styles.secondary} value="withdraw" disabled={busy}>Withdraw</button>}</form>)}</div></details>}
    {!live && s.credentialsConfigured && s.webhook?.secret !== 'worker_secret' && <details className={styles.action}><summary>{s.webhook?.url ? 'Re-register webhook' : 'Register webhook'}</summary>
      <form onSubmit={e => { e.preventDefault(); const url = String(new FormData(e.currentTarget).get('url')); if (window.confirm('Point the courier’s status updates at this address with a new signing secret? Any older secret stops working.')) void run(`providers/${providerId}/api/webhook`, { url }, 'Webhook registered. Fendora generated and stored the signing secret.'); }}>
        <label>Webhook address<input name="url" required defaultValue={s.webhook?.url ?? (typeof window !== 'undefined' ? `${window.location.origin}/api/logistics/webhooks/jamforte` : '')} /></label>
        <button className={styles.primary} disabled={busy}>Register</button></form></details>}
    <p className={styles.hint}>Pausing stops new API bookings only. Existing shipments keep receiving provider updates. Top-ups and invoice payments are never made from Fendora.</p>
  </div>;
}

type Invoice = { invoiceNumber: string; status: string; totalKobo: number | null; dueDate: string | null; graceEndsAt: string | null; orderCount: number | null; recordedId: string | null; recordedStatus: string | null; issues: string[]; orders: { trackingNumber: string | null; status: string | null; feeKobo: number | null; reference: string | null }[] };
/** JAM-Forte postpaid invoices against Fendora's bookings; closed ones can be copied into Invoices. Never pays. */
function InvoiceCheck({ providerId }: { providerId: string }) {
  const [r, setR] = useState<{ billingMode: string | null; nextSettlementDate: string | null; dispatchSuspended: boolean | null; imported: string[]; invoices: Invoice[] } | null>(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  async function check(importClosed: boolean) {
    setBusy(true); setMsg('');
    try { const v = await adminLogistics<NonNullable<typeof r>>(`providers/${providerId}/api/invoices`, importClosed ? { import: true } : {}); setR(v); if (importClosed) setMsg(v.imported.length ? `Recorded ${v.imported.join(', ')} under Invoices.` : 'No new closed invoices to record.'); }
    catch (e) { setMsg(e instanceof Error ? e.message : 'Could not read invoices.'); } finally { setBusy(false); }
  }
  return <details className={styles.action}><summary>Courier invoices (postpaid)</summary>
    {msg && <div className={styles.notice} role="status">{msg}</div>}
    <div className={styles.inline}><button className={styles.secondary} disabled={busy} onClick={() => void check(false)}>Check courier invoices</button><button className={styles.secondary} disabled={busy || !r} onClick={() => void check(true)}>Record closed invoices in Invoices</button></div>
    {r && <div className={styles.mini}><p>Billing <b>{r.billingMode ?? 'unknown'}</b> · next settlement {when(r.nextSettlementDate)} · dispatch {r.dispatchSuspended ? <b>SUSPENDED</b> : 'normal'}</p>
      {r.invoices.length === 0 && <p>No invoices yet.</p>}
      {r.invoices.map(i => <div key={i.invoiceNumber}><p><b>{i.invoiceNumber}</b> · {i.status} · {naira(i.totalKobo)} · {i.orderCount ?? '?'} orders · due {when(i.dueDate)}{i.recordedId ? ` · in Invoices (${i.recordedStatus})` : ''}</p>
        {i.orders.map(o => <p key={o.trackingNumber ?? String(o.reference)}>{o.trackingNumber} {o.reference ? `(${o.reference})` : ''} · {o.status} · {naira(o.feeKobo)}</p>)}
        {i.issues.map(x => <p key={x} className={styles.hint}>⚠ {x}</p>)}</div>)}
      <p className={styles.hint}>Paying an invoice is done with JAM-Forte directly. Fendora only records and compares.</p></div>}
  </details>;
}

/** Per-shipment API booking: coordinates, live fee check, one-time booking and unknown-outcome resolution. */
export function CourierApi({ shipmentId, version, onChange }: { shipmentId: string; version: number; onChange: () => Promise<void> }) {
  const [d, setD] = useState<ShipmentApi | null>(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setD(await adminLogistics<ShipmentApi>(`shipments/${shipmentId}/api`)); } catch { setD(null); } }, [shipmentId]);
  useEffect(() => { void load(); }, [load]);
  async function run(path: string, body: Record<string, unknown>, done: (r: Record<string, unknown>) => string) {
    setBusy(true); setMsg('');
    try { const r = await adminLogistics<Record<string, unknown>>(path, body); setMsg(done(r)); await load(); await onChange(); } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not save.'); } finally { setBusy(false); }
  }
  if (!d?.apiAvailable) return null;
  const open = d.bookings.find(b => b.status === 'uncertain' || b.status === 'pending'), confirmed = d.bookings.find(b => b.status === 'confirmed');
  return <div className={styles.finance}>
    <h3>Courier API</h3>
    {msg && <div className={styles.notice} role="status">{msg}</div>}
    <div className={styles.mini}>
      <p>Provider order: <b>{d.provider.orderId ?? '—'}</b> · tracking <b>{d.provider.trackingNumber ?? '—'}</b> · status {d.provider.status ?? '—'} · payment {d.provider.paymentStatus ?? '—'} · updated {when(d.provider.statusAt)}{d.provider.deliveredAt ? ` · provider reported delivery ${when(d.provider.deliveredAt)}` : ''}</p>
      <p>Pickup point: {d.pickupPoint ? `${d.pickupPoint.address} (${d.pickupPoint.lat}, ${d.pickupPoint.lng})` : '—'} · Delivery point: {d.deliveryPoint ? `${d.deliveryPoint.lat}, ${d.deliveryPoint.lng}` : '—'}</p>
      {!d.bookingsFlag && <p className={styles.hint}>API bookings are switched off. Book by hand and record it with “Move shipment”.</p>}
      {d.provider.deliveredAt && <p className={styles.hint}>The provider’s report does not verify delivery. Check the delivery code or evidence and move the shipment as usual.</p>}
    </div>
    {open && <div className={styles.callout}><b>Booking outcome unknown ({open.error_code ?? 'no reply'})</b><p>The request may have reached the provider. Do not book again. Search the provider’s orders for this shipment (or check their dashboard), then record what you found.</p>
      <button className={styles.secondary} disabled={busy} onClick={async () => { setBusy(true); try { const r = await adminLogistics<{ reference: string; matches: { providerOrderId: string | null; trackingNumber: string | null; status: string | null; createdAt: string | null }[] }>(`api-bookings/${open.id}/provider-orders`); setMsg(r.matches.length ? `Found for ${r.reference}: ${r.matches.map(m => `order ${m.providerOrderId} (${m.trackingNumber}, ${m.status}, ${when(m.createdAt)})`).join('; ')}. Copy it below and press “It was created”.` : `No provider order carries ${r.reference}. If their dashboard agrees, press “It was not created”.`); } catch (e) { setMsg(e instanceof Error ? e.message : 'Search failed.'); } finally { setBusy(false); } }}>Search provider orders</button>
      <form onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); const outcome = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value'); void run(`api-bookings/${open.id}/resolve`, { outcome, providerOrderId: f.get('order') || undefined, trackingNumber: f.get('tracking') || undefined, note: f.get('note') }, () => outcome === 'confirmed' ? 'Booking linked.' : 'Recorded as not created. You can book again.'); }}>
        <div className={styles.two}><label>Provider order id<input name="order" /></label><label>Tracking number<input name="tracking" /></label></div>
        <label>What you checked<input name="note" required minLength={5} placeholder="Checked dashboard at 14:05" /></label>
        <button className={styles.primary} value="confirmed" disabled={busy}>It was created</button><button className={styles.secondary} value="not_created" disabled={busy}>It was not created</button>
      </form></div>}
    <div className={styles.actions}>
      <details className={styles.action}><summary>Route coordinates</summary><form onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); void run(`shipments/${shipmentId}/points`, { version, pickup: { lat: Number(f.get('plat')), lng: Number(f.get('plng')), address: f.get('paddr'), contactName: f.get('pname'), contactPhone: f.get('pphone') }, delivery: { lat: Number(f.get('dlat')), lng: Number(f.get('dlng')) } }, () => 'Coordinates saved.'); }}>
        <label>Pickup address<input name="paddr" required minLength={5} defaultValue={d.pickupPoint?.address} /></label>
        <div className={styles.two}><label>Pickup contact name<input name="pname" required minLength={2} defaultValue={d.pickupPoint?.contactName} /></label><label>Pickup contact phone<input name="pphone" required inputMode="tel" defaultValue={d.pickupPoint?.contactPhone} /></label></div>
        <div className={styles.two}><label>Pickup latitude<input name="plat" required inputMode="decimal" defaultValue={d.pickupPoint?.lat} /></label><label>Pickup longitude<input name="plng" required inputMode="decimal" defaultValue={d.pickupPoint?.lng} /></label></div>
        <div className={styles.two}><label>Delivery latitude<input name="dlat" required inputMode="decimal" defaultValue={d.deliveryPoint?.lat} /></label><label>Delivery longitude<input name="dlng" required inputMode="decimal" defaultValue={d.deliveryPoint?.lng} /></label></div>
        <button className={styles.primary} disabled={busy}>Save coordinates</button></form></details>
      {confirmed && <details className={styles.action}><summary>Cancel this booking</summary><form onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); void run(`api-bookings/${confirmed.id}/cancel`, { note: f.get('note'), ...(d.cancelApi ? {} : { confirmedWithProvider: f.get('agreed') === 'on' }) }, r => r.status === 'cancelled' ? 'Booking cancelled. You can choose a courier again.' : String(r.message)); }}>
        <p className={styles.hint}>{d.cancelApi ? 'Works only before the courier assigns a rider. Fendora checks with the courier that it is really cancelled.' : 'This courier cannot be cancelled from here. Cancel with them first, then record it.'}</p>
        <label>Reason<input name="note" required minLength={10} maxLength={500} /></label>{!d.cancelApi && <label className={styles.check}><input type="checkbox" name="agreed" required /> The courier confirmed the cancellation</label>}
        <button className={styles.secondary} disabled={busy}>Cancel booking</button></form></details>}
      <button className={styles.secondary} disabled={busy || !d.pickupPoint} onClick={() => run(`shipments/${shipmentId}/provider-quote`, {}, r => r.recognised ? `Provider fee now ${naira(r.feeKobo as number)} (accepted cost ${naira(r.acceptedProviderCostKobo as number | null)}).` : 'The provider replied, but the fee was not recognised. See the integration notes.')}>Check live provider fee</button>
      {d.provider.orderId && <button className={styles.secondary} disabled={busy} onClick={() => run(`shipments/${shipmentId}/provider-refresh`, {}, r => `Provider says ${r.status ?? 'unknown'} (payment ${r.paymentStatus ?? 'unknown'}): ${String(r.detail)}`)}>Check status with courier</button>}
      {!confirmed && !open && d.bookingsFlag && <button className={styles.primary} disabled={busy} onClick={() => { if (window.confirm('Book this parcel with the courier now? This sends a real booking request.')) void run(`shipments/${shipmentId}/api-booking`, { version }, r => r.status === 'confirmed' ? `Booked: ${r.providerOrderId ?? r.trackingNumber}.` : String(r.message)); }}>Book with courier API</button>}
    </div>
    {d.bookings.length > 0 && <><h3>Booking attempts</h3><div className={styles.mini}>{d.bookings.map(b => <p key={b.id}><b>{b.status}</b> · {b.environment} · {when(b.created_at)} · fee {naira(b.quoted_fee_kobo)}{b.provider_order_id ? ` · order ${b.provider_order_id}` : ''}{b.tracking_number ? ` · ${b.tracking_number}` : ''}{b.error_code ? ` · ${b.error_code}` : ''}{b.resolution_note ? ` · ${b.resolution_note}` : ''}</p>)}</div></>}
    {d.webhooks.length > 0 && <><h3>Provider updates</h3><ol className={styles.timeline}>{d.webhooks.map(w => <li key={w.id}><b>{w.event_type}</b> <span>{w.outcome.replaceAll('_', ' ')} · {when(w.received_at)}</span>{w.detail && <p>{w.detail}</p>}</li>)}</ol></>}
  </div>;
}
