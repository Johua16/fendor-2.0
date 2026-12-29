'use client';
import Link from 'next/link';
import { FormEvent, ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { adminLogistics, logisticsEnabled, type AdminShipment, type ProviderSummary, type ProviderView, type RateCardView, type ShipmentDetail, type ShipmentRecipient, type Term, type ShipmentFinance, type InvoiceView, type InvoiceSummary, type MarginReport, type RetentionPreview } from '../../lib/client/logistics';
import { uploadAdminProof } from '../../lib/client/admin';
import { allowedNext, SHIPMENT_STATE_LABELS, type ShipmentState } from '../../lib/logistics/states';
import styles from './logistics-centre.module.css';
import { CourierApi, ProviderApiCard } from './logistics-api-panel';
import { CourierChoice } from './courier-choice';
import { DeliveryBundles } from './delivery-bundles';

type Tab = 'shipments' | 'bundles' | 'pricing' | 'invoices' | 'performance' | 'retention';
const BUCKETS: [string, string][] = [['active', 'Active'], ['pending_quotes', 'Pending quotes'], ['awaiting_pickup', 'Awaiting pickup'], ['in_delivery', 'In delivery'], ['exceptions', 'Exceptions'], ['high_value', 'High value'], ['verified', 'Verified'], ['all', 'All']];
const naira = (kobo: number | null | undefined) => kobo === null || kobo === undefined ? '—' : `₦${(kobo / 100).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;
const toKobo = (value: FormDataEntryValue | null) => Math.round(Number(value ?? 0) * 100);
const when = (value: string | null | undefined) => value ? new Date(value).toLocaleString() : '—';
const label = (state: string) => SHIPMENT_STATE_LABELS[state as ShipmentState] ?? state.replaceAll('_', ' ');
const STATUS_TEXT: Record<string, string> = { proposed: 'Proposed', confirmed: 'Confirmed', fendora_policy: 'Fendora policy' };

/** Admin logistics control centre. Shows a notice instead of data while LOGISTICS_ENABLED is off. */
export function LogisticsCentre() {
  const [enabled, setEnabled] = useState<boolean | null>(null), [tab, setTab] = useState<Tab>('shipments');
  const [providers, setProviders] = useState<ProviderView[]>([]), [error, setError] = useState('');
  const loadProviders = useCallback(async () => {
    try { setProviders((await adminLogistics<{ providers: ProviderView[] }>('providers')).providers); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load providers.'); }
  }, []);
  useEffect(() => { void logisticsEnabled().then(on => { setEnabled(on); if (on) void loadProviders(); }); }, [loadProviders]);
  return <main className={styles.page}>
    <Link href="/admin" className={styles.back}><span aria-hidden="true">←</span> Back to admin dashboard</Link>
    <header className={styles.head}><div><small>FENDORA LOGISTICS</small><h1>Logistics control centre</h1><p>Quotes, parcel risk, dispatch and proof of delivery for every provider. Bookings are made manually with each provider and recorded here.</p></div></header>
    {enabled === null && <p>Loading…</p>}
    {enabled === false && <div className={styles.callout}><b>Logistics is switched off</b><p>Set <code>LOGISTICS_ENABLED=true</code> on the Worker after migrations 022 to 026 are applied. Checkout and orders are not affected either way.</p></div>}
    {enabled && <>
      <nav className={styles.tabs} aria-label="Logistics sections">{(['shipments', 'bundles', 'pricing', 'invoices', 'performance', 'retention'] as Tab[]).map(t => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{{ shipments: 'Shipments', bundles: 'Combined deliveries', pricing: 'Providers & pricing', invoices: 'Invoices', performance: 'Performance & margin', retention: 'Data retention' }[t]}</button>)}</nav>
      {error && <div className={styles.error} role="alert">{error}</div>}
      {tab === 'shipments' && <Shipments providers={providers} />}
      {tab === 'bundles' && <DeliveryBundles providers={providers} />}
      {tab === 'pricing' && <Pricing providers={providers} reload={loadProviders} />}
      {tab === 'invoices' && <Invoices providers={providers} />}
      {tab === 'performance' && <Performance providers={providers} />}
      {tab === 'retention' && <Retention />}
    </>}
  </main>;
}

// ---------------- shipments ----------------
function Shipments({ providers }: { providers: ProviderView[] }) {
  const [bucket, setBucket] = useState('active'), [rows, setRows] = useState<AdminShipment[]>([]), [counts, setCounts] = useState<Record<string, number>>({});
  const [selected, setSelected] = useState<string | null>(null), [notice, setNotice] = useState('');
  const load = useCallback(async () => {
    try { const r = await adminLogistics<{ shipments: AdminShipment[]; counts: Record<string, number> }>(`shipments?bucket=${bucket}&limit=50`); setRows(r.shipments); setCounts(r.counts); }
    catch (e) { setNotice(e instanceof Error ? e.message : 'Could not load shipments.'); }
  }, [bucket]);
  useEffect(() => { void load(); }, [load]);
  async function open(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget);
    try { const s = await adminLogistics<AdminShipment>(`orders/${String(f.get('orderId')).trim()}/shipment`, { providerId: f.get('providerId') }); setSelected(s.id); setNotice(`Shipment ${s.reference} is open.`); await load(); }
    catch (err) { setNotice(err instanceof Error ? err.message : 'Could not open a shipment.'); }
  }
  return <>
    <div className={styles.metrics}>{BUCKETS.filter(([b]) => b !== 'all').map(([b, name]) => <button key={b} className={styles.metric} data-active={bucket === b} data-alert={(b === 'exceptions' || b === 'high_value') && (counts[b] ?? 0) > 0} onClick={() => setBucket(b)}><small>{name}</small><strong>{counts[b] ?? 0}</strong></button>)}</div>
    <form className={styles.inline} onSubmit={open}><label>Order ID<input name="orderId" required pattern="[0-9a-fA-F-]{36}" placeholder="Full order ID" /></label>
      <label>Provider<select name="providerId" required>{providers.filter(p => p.active).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <button className={styles.primary} disabled={!providers.some(p => p.active)}>Open shipment</button>{!providers.some(p => p.active) && <small>Activate a provider under Providers & pricing first.</small>}</form>
    {notice && <div className={styles.notice} role="status">{notice}</div>}
    <div className={styles.filterRow}>{BUCKETS.map(([b, name]) => <button key={b} aria-pressed={bucket === b} onClick={() => setBucket(b)}>{name}</button>)}</div>
    <div className={styles.table} role="table" aria-label="Shipments">
      <div className={styles.rowHead} role="row"><b>Reference</b><b>Provider</b><b>Status</b><b>Declared</b><b>Risk</b><b>Updated</b></div>
      {rows.map(s => <button key={s.id} role="row" className={styles.row} data-selected={selected === s.id} onClick={() => setSelected(s.id)}>
        <b>{s.reference}</b><span>{providers.find(p => p.id === s.providerId)?.name ?? s.providerId}</span><em data-state={s.state}>{label(s.state)}</em>
        <span>{naira(s.declaredValueKobo)}{s.highValue && <i className={styles.badge}>High value</i>}</span><span data-risk={s.riskClass}>{s.riskClass}{s.riskApproved ? ' · approved' : ''}</span><small>{when(s.updatedAt)}</small></button>)}
      {!rows.length && <p className={styles.empty}>No shipments in this list.</p>}
    </div>
    {selected && <ShipmentPanel key={selected} id={selected} providers={providers} onChange={load} onClose={() => setSelected(null)} />}
  </>;
}

function ShipmentPanel({ id, providers, onChange, onClose }: { id: string; providers: ProviderView[]; onChange: () => Promise<void>; onClose: () => void }) {
  const [d, setD] = useState<ShipmentDetail | null>(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setD(await adminLogistics<ShipmentDetail>(`shipments/${id}`)); } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not load.'); } }, [id]);
  useEffect(() => { void load(); }, [load]);
  async function act(path: string, body: Record<string, unknown>, done: string) {
    if (!d) return; setBusy(true); setMsg('');
    try { await adminLogistics(`shipments/${id}/${path}`, { version: d.shipment.version, ...body }); setMsg(done); await load(); await onChange(); }
    catch (e) { setMsg(e instanceof Error ? e.message : 'Could not save.'); await load(); }
    finally { setBusy(false); }
  }
  if (!d) return <section className={styles.panel}><p>Loading shipment…</p>{msg && <div className={styles.error}>{msg}</div>}</section>;
  const s = d.shipment, provider = providers.find(p => p.id === s.providerId), latest = d.quotes[0], accepted = d.quotes.find(q => q.id === s.acceptedQuoteId);
  const prePayment = ['awaiting_vendor_confirmation', 'awaiting_logistics_quotation', 'awaiting_logistics_acceptance', 'ready_for_payment'].includes(s.state);
  const late = ['paid', 'preparing_parcel', 'ready_for_pickup'].includes(s.state) && (!accepted || accepted.providerId !== s.providerId);
  const canQuote = ['awaiting_logistics_quotation', 'awaiting_logistics_acceptance'].includes(s.state) || late;
  const canAccept = latest && !s.acceptedQuoteId && (s.state === 'awaiting_logistics_acceptance' || late);
  const liabilityUnconfirmed = provider?.unconfirmedTerms.some(t => t === 'declaredValueLimitKobo' || t === 'fallbackCompensationKobo');
  const parcelLocked = !(prePayment || ['paid', 'preparing_parcel', 'ready_for_pickup'].includes(s.state));
  return <section className={styles.panel} aria-labelledby="shipment-title">
    <div className={styles.panelHead}><div><small>{provider?.name ?? s.providerId} · Order #{s.orderId.slice(0, 8).toUpperCase()}</small><h2 id="shipment-title">{s.reference} <em data-state={s.state}>{label(s.state)}</em></h2></div><button className={styles.secondary} onClick={onClose}>Close</button></div>
    {msg && <div className={styles.notice} role="status">{msg}</div>}
    <dl className={styles.facts}>
      <dt>Declared value</dt><dd>{naira(s.declaredValueKobo)} {s.declaredValueConfirmed ? '· accepted by provider' : '· not yet accepted'}</dd>
      <dt>Risk</dt><dd data-risk={s.riskClass}>{s.riskClass}{s.riskApproved ? ' (approved)' : ''}{s.riskReasons.length ? ` · ${s.riskReasons.join('; ')}` : ''}</dd>
      <dt>Parcel</dt><dd>{s.weightGrams ? `${(s.weightGrams / 1000).toFixed(2)} kg` : 'Weight not recorded'} · {s.dimensionsMm ? `${s.dimensionsMm.join(' × ')} mm` : 'size not recorded'}{s.categories.length ? ` · ${s.categories.join(', ')}` : ''}</dd>
      <dt>Pickup origin</dt><dd>{s.originArea ?? 'Not set'} {s.originVerified ? '✓ verified' : '· unverified'}</dd>
      <dt>Destination</dt><dd>{s.destinationVerified ? 'Recipient address verified' : 'Not verified'} · {s.deliveryMode} delivery</dd>
      <dt>Window</dt><dd>{s.windowStart ? `${when(s.windowStart)} – ${when(s.windowEnd)}` : 'Not agreed'}</dd>
      <dt>Accepted quote</dt><dd>{accepted ? `${naira(accepted.totalKobo)} to customer · ${naira(accepted.providerCostKobo)} provider cost · ref ${s.providerAcceptanceReference ?? '—'}` : 'None'}</dd>
      <dt>Booking</dt><dd>{s.bookingReference ? `${s.bookingReference} · ${s.rider?.name} (${s.rider?.phone}, ID ${s.rider?.idReference})` : 'Not booked'}</dd>
      <dt>Delivery code</dt><dd>{d.deliveryCode.verified ? '✓ Confirmed by the recipient' : d.deliveryCode.issued ? `Sent to the customer · ${d.deliveryCode.attemptsLeft} tries left` : 'Issued when a rider is booked'}</dd>
    </dl>
    <Recipient r={d.recipient} />
    <div className={styles.actions}>
      {!parcelLocked && <Action title="Parcel details" busy={busy} onSubmit={f => act('parcel', clean({ declaredValueKobo: f.get('declared') ? toKobo(f.get('declared')) : undefined, originArea: f.get('origin') || undefined, deliveryMode: f.get('mode') || undefined, categories: f.get('categories') !== null ? String(f.get('categories')).split(',').map(x => x.trim()).filter(Boolean) : undefined }), 'Parcel details saved.')}>
        <label>Declared value (₦)<input name="declared" type="number" min="1" step="0.01" defaultValue={s.declaredValueKobo ? s.declaredValueKobo / 100 : ''} /></label>
        <label>Pickup area<input name="origin" defaultValue={s.originArea ?? ''} /></label>
        <label>Delivery type<select name="mode" defaultValue={s.deliveryMode}><option value="standard">Standard</option><option value="scheduled">Scheduled</option><option value="surprise">Surprise</option></select></label>
        <label>Categories (comma separated)<input name="categories" defaultValue={s.categories.join(', ')} placeholder="fragile, perishable" /></label>
      </Action>}
      {(prePayment || late) && <Action title="Verify route" busy={busy} onSubmit={f => act('verify-route', { originChecked: f.get('origin') === 'on', destinationChecked: f.get('dest') === 'on', note: String(f.get('note') || 'Route checked.') }, 'Route verified.')}>
        <label className={styles.check}><input type="checkbox" name="origin" defaultChecked={!s.originVerified} /> Vendor pickup location confirmed</label>
        <label className={styles.check}><input type="checkbox" name="dest" defaultChecked={!s.destinationVerified} /> Recipient address and landmark confirmed</label>
        <label>Note<input name="note" placeholder="Called vendor; landmark checked" /></label>
      </Action>}
      {canQuote && provider?.activeRateCard && <Action title={late ? 'Provider quote (price to customer unchanged)' : 'Issue delivery quote'} busy={busy} onSubmit={f => act('quote', clean({ zoneCode: f.get('zone') || undefined, adjustmentKobo: f.get('adj') ? toKobo(f.get('adj')) : undefined, adjustmentReason: f.get('reason') || undefined }), 'Quote issued. Confirm it with the provider.')}>
        <label>Zone<select name="zone" defaultValue=""><option value="">Suggest from delivery area</option>{provider?.activeRateCard?.zones.map(z => <option key={z.code} value={z.code}>{z.name} · {naira(z.feeKobo)}</option>)}</select></label>
        <label>Adjustment (₦, optional)<input name="adj" type="number" step="0.01" /></label>
        <label>Adjustment reason<input name="reason" placeholder="Required with an adjustment" /></label>
      </Action>}
      {canAccept && <Action title={`Provider accepted quote ${naira(latest.totalKobo)}`} busy={busy} onSubmit={f => act('provider-acceptance', clean({ quoteId: latest.id, providerReference: f.get('ref'), declaredValueAccepted: f.get('dv') === 'on', windowStart: new Date(String(f.get('start'))).toISOString(), windowEnd: new Date(String(f.get('end'))).toISOString(), termsOverrideReason: f.get('override') || undefined }), 'Provider acceptance recorded.')}>
        <p className={styles.hint}>Expires {when(latest.expiresAt)}. {latest.breakdown.zoneSource === 'live_estimate' ? 'From the courier’s live price.' : `Zone ${String(latest.breakdown.zoneCode ?? '—')} (${String(latest.breakdown.zoneSource ?? 'admin')}).`}</p>
        <label>Provider reference (WhatsApp/phone note)<input name="ref" required minLength={3} /></label>
        <label className={styles.check}><input type="checkbox" name="dv" required /> Provider accepted the declared value of {naira(s.declaredValueKobo)}</label>
        <div className={styles.two}><label>Window start<input name="start" type="datetime-local" required /></label><label>Window end<input name="end" type="datetime-local" required /></label></div>
        {liabilityUnconfirmed && <label>Liability terms are not yet confirmed. Reason to proceed<input name="override" required minLength={10} placeholder="e.g. Pilot: founder approved on call" /></label>}
      </Action>}
      {(s.riskClass === 'review' || s.highValue) && !s.riskApproved && s.riskClass !== 'blocked' && <Action title="Approve risk review" busy={busy} onSubmit={f => act('risk-approval', clean({ note: f.get('note'), providerApprovalReference: f.get('approval') || undefined, insuranceNote: f.get('insurance') || undefined }), 'Risk approved.')}>
        <label>What was checked<textarea name="note" required minLength={10} /></label>
        {s.highValue && <><label>Provider approval reference<input name="approval" required minLength={3} /></label><label>Risk or insurance arrangement<textarea name="insurance" required minLength={10} /></label></>}
      </Action>}
      {accepted && !['delivery_verified', 'returned', 'cancelled'].includes(s.state) && <Action title="Amend accepted quote" busy={busy} onSubmit={f => act('amend-quote', clean({ reason: f.get('reason'), totalKobo: f.get('total') ? toKobo(f.get('total')) : undefined, providerCostKobo: f.get('cost') ? toKobo(f.get('cost')) : undefined }), 'Amendment recorded.')}>
        {s.state === 'ready_for_payment' ? <label>New delivery total (₦)<input name="total" type="number" min="0" step="0.01" required /></label> : <p className={styles.hint}>After payment the customer&apos;s price is fixed. Only the provider cost can change.</p>}
        <label>Provider cost (₦){s.state === 'ready_for_payment' ? ' (optional)' : ''}<input name="cost" type="number" min="0" step="0.01" required={s.state !== 'ready_for_payment'} /></label>
        <label>Reason<input name="reason" required minLength={10} /></label>
      </Action>}
      {!['rider_assigned', 'collected', 'in_transit', 'delivered_pending_verification', 'delivery_verified', 'returned', 'cancelled'].includes(s.state) && <Action title="Reassign provider" busy={busy} onSubmit={f => act('reassign', { providerId: f.get('provider'), reason: f.get('reason') }, 'Provider reassigned.')}>
        <label>New provider<select name="provider" required>{providers.filter(p => p.active && p.id !== s.providerId).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label>Reason<input name="reason" required minLength={10} /></label>
      </Action>}
      {d.deliveryCode.issued && !d.deliveryCode.verified && ['delivered_pending_verification', 'incident_under_investigation'].includes(s.state) && <Action title="Check the delivery code" busy={busy} onSubmit={async f => {
        if (!d) return; setBusy(true); setMsg('');
        try { const r = await adminLogistics<{ matched: boolean; attemptsLeft: number }>(`shipments/${id}/delivery-code`, { version: d.shipment.version, code: String(f.get('code') ?? '') }); setMsg(r.matched ? 'Code matched. Verify the delivery below with “Recipient gave the delivery code”.' : `That code is wrong. ${r.attemptsLeft} tries left.`); await load(); await onChange(); }
        catch (e) { setMsg(e instanceof Error ? e.message : 'Could not check the code.'); await load(); } finally { setBusy(false); }
      }}>
        <p className={styles.hint}>Type the 6-digit code the rider reports. You never see the code itself; {d.deliveryCode.attemptsLeft} tries left.</p>
        <label>Code from the rider<input name="code" required inputMode="numeric" pattern="[0-9 ]{6,7}" maxLength={7} autoComplete="off" /></label>
      </Action>}
      <Action title="Place a legal hold" busy={busy} onSubmit={f => act('hold', { reason: f.get('reason') }, 'Legal hold placed: this shipment’s evidence will not be purged.')}>
        <p className={styles.hint}>Keeps this shipment’s photos and rider details past the retention period, e.g. for a dispute or claim. Release it from Data retention.</p>
        <label>Reason<input name="reason" required minLength={10} /></label>
      </Action>
      <MoveShipment state={s.state} busy={busy} codeVerified={d.deliveryCode.verified} photoConsent={d.recipient.photoConsent} onMove={(body, done) => act('transition', body, done)} />
    </div>
    <CourierChoice shipment={s} canQuote={canQuote} onChange={async () => { await load(); await onChange(); }} />
    <CourierApi shipmentId={id} version={s.version} onChange={async () => { await load(); await onChange(); }} />
    <Finance shipmentId={id} onChange={load} />
    <h3>Vendor preparation {d.preparationComplete ? '· complete' : '· incomplete'}</h3>
    <ol className={styles.prep}>{d.preparation.map(t => <li key={t.code} data-done={t.done}><b>{t.done ? '✓' : '○'} {t.label}</b>{t.entry && <span>{describeEntry(t.entry.data)} · {when(t.entry.createdAt)}</span>}{t.entry?.uploadIds.map(u => <a key={u} href={`/api/media/${u}`} target="_blank" rel="noopener">photo</a>)}</li>)}</ol>
    <h3>Quotes</h3>
    <div className={styles.mini}>{d.quotes.map(q => <p key={q.id}><b>{naira(q.totalKobo)}</b> customer · {naira(q.providerCostKobo)} provider · zone {q.zoneCode ?? '—'} · {when(q.createdAt)}{q.id === s.acceptedQuoteId ? ' · accepted' : ''}{q.amendmentReason ? ` · amended: ${q.amendmentReason}` : ''}{(q.breakdown.unconfirmedTerms as string[] | undefined)?.length ? ' · uses unconfirmed terms' : ''}</p>)}{!d.quotes.length && <p>No quotes yet.</p>}</div>
    <h3>Custody history</h3>
    <ol className={styles.timeline}>{d.events.map(e => <li key={e.id}><b>{e.type.replaceAll('_', ' ')}</b> <span>{label(e.from)} → {label(e.to)}{e.custodian ? ` · with ${e.custodian}` : ''} · {e.actorRole} · {when(e.occurredAt)}</span>{e.note && <p>{e.note}</p>}{e.evidenceUploadIds.map(u => <a key={u} href={`/api/media/${u}`} target="_blank" rel="noopener">evidence</a>)}</li>)}</ol>
  </section>;
}
/** Recipient plan for route checks and the rider brief. Private: admins only. */
function Recipient({ r }: { r: ShipmentRecipient }) {
  const surprise = r.deliveryMode === 'surprise';
  return <div className={styles.recipient}>
    {surprise && <div className={styles.callout}><b>Surprise delivery</b><p>Do not call the recipient ahead. The rider calls the sender on {r.senderPhone ?? 'the number given'} before arriving. No price, invoice or sender note on or in the parcel.</p></div>}
    <dl className={styles.facts}>
      <dt>Recipient</dt><dd>{r.name ?? '—'} · {r.phone ?? 'no phone'}</dd>
      <dt>Address</dt><dd>{r.address ?? 'Not saved'}{r.area ? ` · ${r.area}` : ''}</dd>
      <dt>Landmark</dt><dd>{r.landmark ?? 'None given'}</dd>
      <dt>Map location</dt><dd>{r.mapLocation ? <><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.mapLocation)}`} target="_blank" rel="noreferrer">{r.mapLocation}</a> ({r.mapFromRecipient ? 'shared by the recipient' : 'given by the customer'})</> : 'None given'}</dd>
      <dt>Delivery type</dt><dd>{r.deliveryMode}{r.preferredTime ? ` · recipient available ${r.preferredTime}` : ''}</dd>
      <dt>Call before arriving</dt><dd>{r.contactBeforeArrival === 'sender' ? `The sender · ${r.senderPhone ?? '—'}` : 'The recipient'}</dd>
      <dt>Recipient photo</dt><dd>{r.photoConsent ? 'Allowed (sender says the recipient agreed)' : 'Not allowed: photograph the parcel only'}</dd>
      {r.instructions && <><dt>Instructions</dt><dd>{r.instructions}</dd></>}
    </dl>
  </div>;
}
function clean(o: Record<string, unknown>) { return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)); }
function describeEntry(data: Record<string, unknown>) {
  if (data.note) return String(data.note);
  if (data.serials) return `Serials: ${(data.serials as string[]).join(', ')}`;
  if (data.notApplicable) return `Not applicable: ${String(data.reason ?? '')}`;
  if (data.weightGrams) return `${data.weightGrams} g · ${(data.dimensionsMm as number[]).join(' × ')} mm`;
  if (data.reference) return `Labelled ${String(data.reference)}`;
  return 'Recorded';
}
function Action({ title, busy, onSubmit, children }: { title: string; busy: boolean; onSubmit: (f: FormData) => Promise<void> | void; children: ReactNode }) {
  return <details className={styles.action}><summary>{title}</summary><form onSubmit={e => { e.preventDefault(); void onSubmit(new FormData(e.currentTarget)); }}>{children}<button className={styles.primary} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></form></details>;
}
function MoveShipment({ state, busy, codeVerified, photoConsent, onMove }: { state: string; busy: boolean; codeVerified: boolean; photoConsent: boolean; onMove: (body: Record<string, unknown>, done: string) => Promise<void> }) {
  const options = allowedNext(state as ShipmentState, 'admin');
  const [to, setTo] = useState<string>(''), [error, setError] = useState('');
  const target = to || options[0] || '';
  if (!options.length) return null;
  async function submit(f: FormData) {
    setError('');
    try {
      const files = (f.getAll('evidence') as File[]).filter(x => x.size > 0);
      const evidenceUploadIds = files.length ? await Promise.all(files.map(async x => (await uploadAdminProof(x)).id as string)) : undefined;
      await onMove(clean({ to: target, reason: f.get('reason') || undefined, evidenceUploadIds, bookingReference: f.get('booking') || undefined, riderName: f.get('riderName') || undefined, riderPhone: f.get('riderPhone') || undefined, riderIdReference: f.get('riderId') || undefined,
        recipientConfirmation: f.get('code') === 'on' ? 'code' : f.get('signature') === 'on' ? 'signature' : undefined, includesRecipientPhoto: f.get('recipientPhoto') === 'on' ? true : undefined, exceptionApproved: f.get('exception') === 'on' ? true : undefined, occurredAt: f.get('at') ? new Date(String(f.get('at'))).toISOString() : undefined }), `Moved to ${label(target)}.`);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not upload evidence.'); }
  }
  const needsEvidence = ['collected', 'delivered_pending_verification', 'delivery_verified', 'returned'].includes(target);
  return <Action title="Move shipment" busy={busy} onSubmit={submit}>
    <label>Next status<select value={target} onChange={e => setTo(e.target.value)}>{options.map(o => <option key={o} value={o}>{label(o)}</option>)}</select></label>
    {target === 'rider_assigned' && <><label>Provider booking reference<input name="booking" required minLength={3} /></label><div className={styles.two}><label>Rider name<input name="riderName" required minLength={2} /></label><label>Rider phone<input name="riderPhone" required minLength={7} inputMode="tel" /></label></div><label>Rider ID reference<input name="riderId" required minLength={2} /></label></>}
    {needsEvidence && <label>Evidence photos{target === 'delivery_verified' ? ' (signature or exception evidence)' : ''}<input name="evidence" type="file" accept="image/jpeg,image/png,image/webp" multiple required={target !== 'delivery_verified'} /></label>}
    {needsEvidence && photoConsent && <label className={styles.check}><input type="checkbox" name="recipientPhoto" /> A photo shows the recipient (consent given)</label>}
    {target === 'delivery_verified' && <>{codeVerified && <label className={styles.check}><input type="checkbox" name="code" defaultChecked /> Recipient gave the delivery code</label>}<label className={styles.check}><input type="checkbox" name="signature" /> Recipient signature in the evidence</label><label className={styles.check}><input type="checkbox" name="exception" /> Approve a documented delivery exception (reason required)</label></>}
    {['collected', 'delivered_pending_verification'].includes(target) && <label>When it happened (optional)<input name="at" type="datetime-local" /></label>}
    <label>Reason or note{['in_transit', 'collected', 'rider_assigned', 'preparing_parcel'].includes(target) ? ' (optional)' : ''}<input name="reason" minLength={5} /></label>
    {error && <div className={styles.error}>{error}</div>}
  </Action>;
}

// ---------------- providers & pricing ----------------
function Pricing({ providers, reload }: { providers: ProviderView[]; reload: () => Promise<void> }) {
  const [msg, setMsg] = useState('');
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget);
    try { await adminLogistics('providers', { id: f.get('id'), name: f.get('name'), kind: f.get('kind') }); setMsg('Provider created. Publish its terms and a rate card before activating it.'); await reload(); }
    catch (err) { setMsg(err instanceof Error ? err.message : 'Could not create.'); }
  }
  return <>
    {msg && <div className={styles.notice} role="status">{msg}</div>}
    {providers.map(p => <ProviderCard key={p.id} provider={p} reload={reload} />)}
    <details className={styles.action}><summary>Add a provider</summary><form onSubmit={create}><div className={styles.two}><label>Short id<input name="id" required pattern="[a-z0-9-]{2,40}" placeholder="e.g. gig-riders" /></label><label>Name<input name="name" required minLength={2} /></label></div><label>Type<select name="kind"><option value="external">External logistics company</option><option value="internal">Fendora-owned delivery</option></select></label><button className={styles.primary}>Create provider</button></form></details>
  </>;
}
function ProviderCard({ provider: p, reload }: { provider: ProviderView; reload: () => Promise<void> }) {
  const [cards, setCards] = useState<RateCardView[]>([]), [zones, setZones] = useState<{ id: string; name: string; city: string }[]>([]), [map, setMap] = useState<Record<string, string>>({}), [msg, setMsg] = useState('');
  const load = useCallback(async () => {
    try {
      const [c, z, m] = await Promise.all([adminLogistics<{ rateCards: RateCardView[] }>(`providers/${p.id}/rate-cards`), fetch('/api/delivery-zones').then(r => r.json() as Promise<{ zones: { id: string; name: string; city: string }[] }>), adminLogistics<{ zoneAreas: { deliveryZoneId: string; zoneCode: string }[] }>(`providers/${p.id}/zone-areas`)]);
      setCards(c.rateCards); setZones(z.zones ?? []); setMap(Object.fromEntries(m.zoneAreas.map(x => [x.deliveryZoneId, x.zoneCode])));
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not load rates.'); }
  }, [p.id]);
  useEffect(() => { void load(); }, [load]);
  async function run(fn: () => Promise<unknown>, done: string) { setMsg(''); try { await fn(); setMsg(done); await load(); await reload(); } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not save.'); } }
  const active = cards.find(c => c.status === 'active'), base = active ?? cards[0];
  const suggest = (name: string) => base?.zones.find(z => z.areas?.some(a => a.toLowerCase() === name.toLowerCase()))?.code ?? '';
  return <section className={styles.panel}>
    <div className={styles.panelHead}><div><small>{p.kind === 'internal' ? 'FENDORA-OWNED' : 'EXTERNAL'} · {p.bookingMode.toUpperCase()} BOOKING</small><h2>{p.name} <em data-state={p.active ? 'delivery_verified' : 'cancelled'}>{p.active ? 'Active' : 'Inactive'}</em></h2></div>
      <form className={styles.inline} onSubmit={e => { e.preventDefault(); const reason = String(new FormData(e.currentTarget).get('reason')); void run(() => adminLogistics(`providers/${p.id}/active`, { active: !p.active, version: p.version, reason }), p.active ? 'Provider deactivated.' : 'Provider activated.'); }}>
        <label>Reason<input name="reason" required minLength={5} placeholder={p.active ? 'Why pause it?' : 'Why start it?'} /></label><button className={p.active ? styles.secondary : styles.primary}>{p.active ? 'Deactivate' : 'Activate'}</button></form></div>
    {msg && <div className={styles.notice} role="status">{msg}</div>}
    {p.unconfirmedTerms.length > 0 && <div className={styles.callout}><b>{p.unconfirmedTerms.length} contract terms are still proposed</b><p>They are used for planning only. Dispatch decisions that rely on liability terms ask for an override reason until they are confirmed.</p></div>}
    <ProviderApiCard providerId={p.id} />
    <TermsEditor provider={p} onSaved={() => run(async () => undefined, 'Terms published as a new version.')} />
    <h3>Rate cards</h3>
    {cards.map(c => <div key={c.id} className={styles.card}><p><b>Version {c.version}</b> · {c.status} · {STATUS_TEXT[c.contractStatus] ?? c.contractStatus}{c.status === 'draft' && <button className={styles.secondary} onClick={() => run(() => adminLogistics(`rate-cards/${c.id}/activate`, {}), `Rate card v${c.version} is now active.`)}>Activate</button>}</p>
      <div className={styles.zoneGrid}>{c.zones.map(z => <div key={z.code}><b>{z.name}</b><span>{naira(z.feeKobo)}</span><small>{z.areas?.join(', ')}</small></div>)}</div>
      {c.overrides.length > 0 && <div className={styles.mini}>{c.overrides.map(o => <p key={o.id}>{o.originArea} → {o.destinationName}: <b>{naira(o.feeKobo)}</b> · {o.reason} <button className={styles.link} onClick={() => run(() => adminLogistics(`route-overrides/${o.id}/deactivate`, {}), 'Override removed.')}>Remove</button></p>)}</div>}</div>)}
    {base && <NewRateCard provider={p} base={base} onSaved={() => run(async () => undefined, 'New rate card saved as a draft. Activate it when ready.')} />}
    {base && <><h3>Delivery areas → zones</h3>
    <p className={styles.hint}>Unmapped areas use the zone whose area list matches the delivery-area name. Admins still verify each route.</p>
    <div className={styles.mini}>{zones.map(z => <form key={z.id} className={styles.inline} onSubmit={e => { e.preventDefault(); const code = String(new FormData(e.currentTarget).get('code')); void run(() => adminLogistics(`providers/${p.id}/zone-areas`, { deliveryZoneId: z.id, zoneCode: code }), `${z.name} mapped to ${code}.`); }}>
      <span>{z.name}{z.city ? `, ${z.city}` : ''}</span><select name="code" defaultValue={map[z.id] ?? suggest(z.name)}>{base?.zones.map(x => <option key={x.code} value={x.code}>{x.name}</option>)}</select><button className={styles.secondary}>{map[z.id] ? 'Update' : 'Save'}</button>{!map[z.id] && suggest(z.name) && <small>suggested</small>}</form>)}</div></>}
    {active && <details className={styles.action}><summary>Add a route price (pickup area → delivery area)</summary><form onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); void run(() => adminLogistics(`rate-cards/${active.id}/overrides`, { originArea: f.get('origin'), destinationZoneId: f.get('dest'), feeKobo: toKobo(f.get('fee')), reason: f.get('reason') }), 'Route price saved.'); }}>
      <div className={styles.two}><label>Pickup area<input name="origin" required minLength={2} placeholder="e.g. Lugbe" /></label><label>Delivery area<select name="dest" required>{zones.map(z => <option key={z.id} value={z.id}>{z.name}</option>)}</select></label></div>
      <div className={styles.two}><label>Price (₦)<input name="fee" type="number" min="0" step="0.01" required /></label><label>Reason<input name="reason" required minLength={5} placeholder="Quoted by provider on 10 Dec" /></label></div>
      <button className={styles.primary}>Save route price</button></form></details>}
  </section>;
}
const KOBO = (k: string) => /Kobo$/.test(k);
function TermsEditor({ provider: p, onSaved }: { provider: ProviderView; onSaved: () => Promise<void> }) {
  const [editing, setEditing] = useState(false), [error, setError] = useState('');
  const terms = p.terms;
  if (!terms) return <p className={styles.hint}>No terms published yet. Use the API or ask Claude to publish the first version.</p>;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError(''); const f = new FormData(e.currentTarget);
    try {
      const next: Record<string, Term> = {};
      for (const [k, t] of Object.entries(terms!)) {
        const raw = String(f.get(`v:${k}`)); let value: unknown;
        if (typeof t.value === 'number') value = KOBO(k) ? Math.round(Number(raw) * 100) : Number(raw);
        else if (typeof t.value === 'string') value = raw;
        else value = JSON.parse(raw);
        next[k] = { value, status: String(f.get(`s:${k}`)) as Term['status'], ...(t.note ? { note: t.note } : {}) };
      }
      await adminLogistics(`providers/${p.id}/terms`, { terms: next, note: f.get('note'), baseVersion: p.termsVersion });
      setEditing(false); await onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : 'Check the values.'); }
  }
  const show = (k: string, v: unknown) => KOBO(k) && typeof v === 'number' ? naira(v) : typeof v === 'object' ? JSON.stringify(v) : String(v);
  return <>
    <h3>Terms · version {p.termsVersion} <button className={styles.link} onClick={() => setEditing(!editing)}>{editing ? 'Cancel' : 'Edit'}</button></h3>
    {!editing ? <div className={styles.terms}>{Object.entries(terms).map(([k, t]) => <div key={k} data-status={t.status}><span>{k}</span><b>{show(k, t.value)}</b><em>{STATUS_TEXT[t.status]}</em>{t.note && <small>{t.note}</small>}</div>)}</div>
      : <form className={styles.termsForm} onSubmit={submit}>{Object.entries(terms).map(([k, t]) => <div key={k}><label>{k}{KOBO(k) ? ' (₦)' : ''}<input name={`v:${k}`} defaultValue={typeof t.value === 'number' && KOBO(k) ? t.value / 100 : typeof t.value === 'object' ? JSON.stringify(t.value) : String(t.value)} /></label><select name={`s:${k}`} defaultValue={t.status} aria-label={`${k} status`}><option value="proposed">Proposed</option><option value="confirmed">Confirmed</option><option value="fendora_policy">Fendora policy</option></select></div>)}
        <label>What changed<input name="note" required minLength={5} placeholder="e.g. Rates confirmed in signed contract" /></label>{error && <div className={styles.error}>{error}</div>}<button className={styles.primary}>Publish new version</button></form>}
  </>;
}
function NewRateCard({ provider: p, base, onSaved }: { provider: ProviderView; base: RateCardView; onSaved: () => Promise<void> }) {
  const [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError(''); const f = new FormData(e.currentTarget);
    try {
      const zones = base.zones.map(z => ({ code: z.code, name: z.name, feeKobo: toKobo(f.get(`fee:${z.code}`)), areas: String(f.get(`areas:${z.code}`) ?? '').split(',').map(a => a.trim()).filter(Boolean) }));
      await adminLogistics(`providers/${p.id}/rate-cards`, { zones, contractStatus: f.get('status'), note: f.get('note') });
      await onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : 'Check the values.'); }
  }
  return <details className={styles.action}><summary>New rate card version (copy of v{base.version})</summary><form onSubmit={submit}>
    {base.zones.map(z => <div key={z.code} className={styles.two}><label>{z.name} fee (₦)<input name={`fee:${z.code}`} type="number" min="0" step="0.01" required defaultValue={z.feeKobo / 100} /></label><label>Areas<input name={`areas:${z.code}`} defaultValue={z.areas?.join(', ') ?? ''} /></label></div>)}
    <div className={styles.two}><label>Contract status<select name="status" defaultValue={base.contractStatus}><option value="proposed">Proposed</option><option value="confirmed">Confirmed in contract</option><option value="fendora_policy">Fendora policy</option></select></label><label>Note<input name="note" required minLength={5} /></label></div>
    {error && <div className={styles.error}>{error}</div>}<button className={styles.primary}>Save draft</button></form></details>;
}

// ---------------- performance ----------------
function Performance({ providers }: { providers: ProviderView[] }) {
  const [rows, setRows] = useState<ProviderSummary[] | null>(null), [error, setError] = useState('');
  useEffect(() => { adminLogistics<{ providers: ProviderSummary[] }>('summary').then(r => setRows(r.providers)).catch(e => setError(e instanceof Error ? e.message : 'Could not load.')); }, []);
  const total = useMemo(() => rows?.reduce((s, r) => s + r.deliveryMarginKobo, 0) ?? 0, [rows]);
  if (error) return <div className={styles.error}>{error}</div>;
  if (!rows) return <p>Loading…</p>;
  return <>
    <div className={styles.metrics}><div className={styles.metric}><small>Verified deliveries</small><strong>{rows.reduce((s, r) => s + r.verified, 0)}</strong></div><div className={styles.metric}><small>Active shipments</small><strong>{rows.reduce((s, r) => s + r.active, 0)}</strong></div><div className={styles.metric} data-alert={rows.some(r => r.incidents > 0)}><small>Incidents</small><strong>{rows.reduce((s, r) => s + r.incidents, 0)}</strong></div><div className={styles.metric}><small>Delivery margin</small><strong>{naira(total)}</strong></div></div>
    <div className={styles.table} role="table" aria-label="Provider performance"><div className={styles.rowHead} role="row"><b>Provider</b><b>Shipments</b><b>Verified</b><b>Failed / incidents</b><b>Avg transit</b><b>Margin</b></div>
      {rows.map(r => <div key={r.providerId} role="row" className={styles.row}><b>{providers.find(p => p.id === r.providerId)?.name ?? r.providerId}</b><span>{r.total} ({r.active} active)</span><span>{r.verified}{r.total ? ` · ${Math.round(r.verified / r.total * 100)}%` : ''}</span><span>{r.failed} / {r.incidents}</span><span>{r.averageTransitMinutes === null ? '—' : `${r.averageTransitMinutes} min`}</span><span>{naira(r.deliveryRevenueKobo)} − {naira(r.providerCostKobo)} = <b>{naira(r.deliveryMarginKobo)}</b></span></div>)}
      {!rows.length && <p className={styles.empty}>No shipments yet.</p>}</div>
    <p className={styles.hint}>Margin counts verified deliveries only: the delivery price the customer accepted minus the provider cost on the accepted quote.</p>
    <MarginReportView providers={providers} />
  </>;
}

// ---------------- money: charges, incidents, invoices, margin ----------------
const PAYER_TEXT: Record<string, string> = { fendora: 'Fendora absorbs it', customer: 'Customer pays', vendor: 'Vendor pays', provider: 'Provider absorbs it' };
const LEDGER_TEXT: Record<string, string> = { customer_refund: 'Customer refund', provider_claim: 'Provider claim', vendor_recovery: 'Vendor recovery' };
async function uploadAll(f: FormData) {
  const files = (f.getAll('evidence') as File[]).filter(x => x.size > 0);
  return files.length ? Promise.all(files.map(async x => (await uploadAdminProof(x)).id as string)) : undefined;
}
/** Extra charges and incidents for one shipment. Records only: no money moves from here. */
function Finance({ shipmentId, onChange }: { shipmentId: string; onChange: () => Promise<void> }) {
  const [data, setData] = useState<ShipmentFinance | null>(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [kind, setKind] = useState('waiting');
  const load = useCallback(async () => { try { setData(await adminLogistics<ShipmentFinance>(`shipments/${shipmentId}/finance`)); } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not load charges.'); } }, [shipmentId]);
  useEffect(() => { void load(); }, [load]);
  async function run(path: string, body: Record<string, unknown>, done: string) {
    setBusy(true); setMsg('');
    try { await adminLogistics(path, body); setMsg(done); await load(); await onChange(); } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not save.'); } finally { setBusy(false); }
  }
  if (!data) return null;
  return <div className={styles.finance}>
    <h3>Extra charges</h3>
    {msg && <div className={styles.notice} role="status">{msg}</div>}
    <div className={styles.mini}>{data.charges.map(c => <div key={c.id} className={styles.money} data-status={c.status}>
      <p><b>{c.kind.replaceAll('_', ' ')} · {naira(c.amountKobo)}</b> <em>{c.status}</em>{c.payer ? ` · ${PAYER_TEXT[c.payer]}` : ''}{c.providerReference ? ` · ref ${c.providerReference}` : ''}</p>
      <small>{c.reason}{typeof c.basis.minutesWaited === 'number' ? ` · waited ${c.basis.minutesWaited} min, ${c.basis.billableMinutes} billable` : ''}{(c.basis.unconfirmedTerms as string[] | undefined)?.length ? ' · uses unconfirmed terms' : ''}{c.decisionNote ? ` · ${c.decisionNote}` : ''}</small>
      {c.evidenceUploadIds.map(u => <a key={u} href={`/api/media/${u}`} target="_blank" rel="noopener">evidence</a>)}
      {c.status === 'proposed' && <form className={styles.inline} onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); const decision = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value'); void run(`charges/${c.id}/decision`, decision === 'reject' ? { decision, note: f.get('note') } : { decision: 'approve', payer: f.get('payer'), note: f.get('note') }, decision === 'reject' ? 'Charge rejected.' : 'Charge approved.'); }}>
        <label>Who pays<select name="payer" defaultValue=""><option value="" disabled>Choose…</option>{Object.entries(PAYER_TEXT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Note<input name="note" required minLength={5} placeholder="Checked the rider's photo" /></label>
        <button className={styles.primary} value="approve" disabled={busy}>Approve</button><button className={styles.secondary} value="reject" disabled={busy}>Reject</button>
      </form>}
    </div>)}{!data.charges.length && <p>No extra charges.</p>}</div>
    <p className={styles.hint}>Who pays extra charges is not decided yet as a policy, so each charge is approved with an explicit payer.</p>
    <div className={styles.actions}>
      <Action title="Record an extra charge" busy={busy} onSubmit={async f => {
        const evidenceUploadIds = await uploadAll(f);
        await run(`shipments/${shipmentId}/charges`, clean({ kind, reason: f.get('reason'), minutesWaited: kind === 'waiting' ? Number(f.get('minutes')) : undefined, arrivedAt: f.get('arrived') ? new Date(String(f.get('arrived'))).toISOString() : undefined,
          amountKobo: ['return', 'redelivery', 'additional_stop', 'other'].includes(kind) ? toKobo(f.get('amount')) : undefined, providerReference: f.get('ref') || undefined, evidenceUploadIds }), 'Charge recorded as proposed.');
      }}>
        <label>Kind<select value={kind} onChange={e => setKind(e.target.value)}><option value="waiting">Waiting time</option><option value="cancellation">Cancellation after dispatch</option><option value="return">Return</option><option value="redelivery">Redelivery</option><option value="additional_stop">Additional stop</option><option value="other">Other</option></select></label>
        {kind === 'waiting' && <div className={styles.two}><label>Minutes waited<input name="minutes" type="number" min="0" max="1440" required /></label><label>Rider arrived at<input name="arrived" type="datetime-local" /></label></div>}
        {['return', 'redelivery', 'additional_stop', 'other'].includes(kind) && <label>Amount (₦)<input name="amount" type="number" min="0.01" step="0.01" required /></label>}
        <label>Provider reference{kind === 'waiting' ? ' (or the arrival time)' : kind === 'cancellation' ? ' (optional)' : ''}<input name="ref" required={['return', 'redelivery', 'additional_stop', 'other'].includes(kind)} minLength={3} /></label>
        <label>Reason<input name="reason" required minLength={5} /></label>
        <label>Evidence photos<input name="evidence" type="file" accept="image/jpeg,image/png,image/webp" multiple /></label>
      </Action>
      <Action title="Open an incident" busy={busy} onSubmit={async f => { const evidenceUploadIds = await uploadAll(f); await run(`shipments/${shipmentId}/incidents`, clean({ kind: f.get('kind'), description: f.get('description'), evidenceUploadIds }), 'Incident opened.'); }}>
        <label>Kind<select name="kind">{['damage', 'loss', 'delay', 'wrong_item', 'theft', 'rider_conduct', 'other'].map(k => <option key={k} value={k}>{k.replaceAll('_', ' ')}</option>)}</select></label>
        <label>What happened<textarea name="description" required minLength={10} /></label>
        <label>Evidence photos<input name="evidence" type="file" accept="image/jpeg,image/png,image/webp" multiple /></label>
      </Action>
    </div>
    {data.incidents.length > 0 && <h3>Incidents</h3>}
    {data.incidents.map(i => <div key={i.id} className={styles.incident}>
      <p><b>{i.kind.replaceAll('_', ' ')}</b> <em data-state={i.status === 'open' ? 'incident_under_investigation' : 'delivery_verified'}>{i.status}</em> · provider liable up to {naira(i.claimCeilingKobo)} · {when(i.createdAt)}</p>
      <p>{i.description}</p>
      <div className={styles.ledgers}>{(['customer_refund', 'provider_claim', 'vendor_recovery'] as const).map(l => { const t = i.totals; const [exp, done] = l === 'customer_refund' ? [t.refundExpectedKobo, t.refundPaidKobo] : l === 'provider_claim' ? [t.claimExpectedKobo, t.claimReceivedKobo] : [t.recoveryExpectedKobo, t.recoveryReceivedKobo];
        return <div key={l}><small>{LEDGER_TEXT[l]}</small><b>{naira(done)}</b><span>of {naira(exp)} expected</span></div>; })}</div>
      <ol className={styles.timeline}>{i.entries.map(e => <li key={e.id}><b>{LEDGER_TEXT[e.ledger]} · {e.entry.replaceAll('_', ' ')} · {naira(e.amountKobo)}</b> <span>{e.reference ? `ref ${e.reference} · ` : ''}{when(e.createdAt)}</span><p>{e.note}</p></li>)}</ol>
      {i.resolution && <p className={styles.hint}>Resolution: {i.resolution}</p>}
      {i.status !== 'closed' && <div className={styles.actions}>
        <Action title="Add a ledger entry" busy={busy} onSubmit={f => run(`incidents/${i.id}/entries`, clean({ ledger: f.get('ledger'), entry: f.get('entry'), amountKobo: toKobo(f.get('amount')), reference: f.get('ref') || undefined, note: f.get('note'), aboveCeilingReason: f.get('above') || undefined }), 'Entry recorded.')}>
          <div className={styles.two}><label>Ledger<select name="ledger">{Object.entries(LEDGER_TEXT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label><label>Entry<select name="entry"><option value="expected">Expected</option><option value="paid">Paid (refund to customer)</option><option value="received">Received (claim or recovery)</option><option value="written_off">Written off</option></select></label></div>
          <div className={styles.two}><label>Amount (₦)<input name="amount" type="number" min="0.01" step="0.01" required /></label><label>Bank or provider reference<input name="ref" minLength={3} /></label></div>
          <label>Note<input name="note" required minLength={5} /></label>
          <label>Reason if above the provider’s liability (optional)<input name="above" minLength={10} /></label>
          <p className={styles.hint}>A customer refund here is a record. Pay it through the order’s refund screen, which needs founder approval.</p>
        </Action>
        <Action title="Resolve or close" busy={busy} onSubmit={f => run(`incidents/${i.id}/resolve`, { version: i.version, status: f.get('status'), resolution: f.get('resolution') }, 'Incident updated.')}>
          <label>Status<select name="status"><option value="resolved">Resolved (money may still be outstanding)</option><option value="closed">Closed (everything settled or written off)</option></select></label>
          <label>Resolution<textarea name="resolution" required minLength={10} /></label>
        </Action>
      </div>}
    </div>)}
  </div>;
}

/** Provider invoices: record, reconcile against agreed costs and approved charges, mark paid. */
function Invoices({ providers }: { providers: ProviderView[] }) {
  const [list, setList] = useState<InvoiceSummary[] | null>(null), [open, setOpen] = useState<string | null>(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setList((await adminLogistics<{ invoices: InvoiceSummary[] }>('invoices')).invoices); } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not load invoices.'); } }, []);
  useEffect(() => { void load(); }, [load]);
  async function record(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget, f = new FormData(form); setBusy(true); setMsg('');
    try {
      const lines = String(f.get('lines') ?? '').split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [ref, amount, ...rest] = l.split(',').map(x => x.trim()); return { bookingReference: ref, amountKobo: toKobo(amount), description: rest.join(', ') || ref }; });
      const r = await adminLogistics<InvoiceView>(`providers/${f.get('provider')}/invoices`, { invoiceNumber: f.get('number'), periodStart: f.get('start'), periodEnd: f.get('end'), totalKobo: toKobo(f.get('total')), receivedOn: f.get('received'), lines });
      setMsg(`Invoice recorded. ${r.reconciliation.clean ? 'It reconciles cleanly.' : `${r.reconciliation.issues.length} issue(s) to review.`}`); form.reset(); await load(); setOpen(r.invoice.id);
    } catch (err) { setMsg(err instanceof Error ? err.message : 'Could not record the invoice.'); } finally { setBusy(false); }
  }
  const today = new Date().toISOString().slice(0, 10);
  return <>
    {msg && <div className={styles.notice} role="status">{msg}</div>}
    <details className={styles.action}><summary>Record a provider invoice</summary><form onSubmit={record}>
      <div className={styles.two}><label>Provider<select name="provider">{providers.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Invoice number<input name="number" required /></label></div>
      <div className={styles.two}><label>Period start<input name="start" type="date" required /></label><label>Period end<input name="end" type="date" required /></label></div>
      <div className={styles.two}><label>Invoice total (₦)<input name="total" type="number" min="0" step="0.01" required /></label><label>Received on<input name="received" type="date" defaultValue={today} required /></label></div>
      <label>Lines, one per line: booking reference, amount in ₦, description<textarea name="lines" rows={5} placeholder={'JAM-BK-2041, 4000, Delivery Kubwa → Wuse 2\nJAM-BK-2042, 500, Waiting 20 min'} /></label>
      <p className={styles.hint}>The due date follows the provider’s payment terms. Lines are matched to shipments by booking reference.</p>
      <button className={styles.primary} disabled={busy}>{busy ? 'Saving…' : 'Record invoice'}</button></form></details>
    <div className={styles.table} role="table" aria-label="Provider invoices"><div className={styles.rowHead} role="row"><b>Invoice</b><b>Provider</b><b>Total</b><b>Lines</b><b>Due</b><b>Status</b></div>
      {list?.map(i => <div key={i.id} role="row" className={styles.row} data-selected={open === i.id} onClick={() => setOpen(i.id)}><b>{i.invoiceNumber}</b><span>{providers.find(p => p.id === i.providerId)?.name ?? i.providerId}</span><span>{naira(i.totalKobo)}</span><span>{i.lines}</span><span data-alert={i.overdue}>{String(i.dueOn).slice(0, 10)}{i.overdue ? ' · overdue' : ''}</span><span><em data-state={i.status === 'paid' ? 'delivery_verified' : i.status === 'disputed' ? 'incident_under_investigation' : 'ready_for_payment'}>{i.status}</em></span></div>)}
      {list && !list.length && <p className={styles.empty}>No invoices recorded yet.</p>}</div>
    {open && <InvoicePanel id={open} onChange={load} />}
  </>;
}
function InvoicePanel({ id, onChange }: { id: string; onChange: () => Promise<void> }) {
  const [v, setV] = useState<InvoiceView | null>(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setV(await adminLogistics<InvoiceView>(`invoices/${id}`)); } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not load.'); } }, [id]);
  useEffect(() => { void load(); }, [load]);
  async function status(body: Record<string, unknown>, done: string) {
    if (!v) return; setBusy(true); setMsg('');
    try { setV(await adminLogistics<InvoiceView>(`invoices/${id}/status`, { version: v.invoice.version, ...body })); setMsg(done); await onChange(); } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not save.'); } finally { setBusy(false); }
  }
  if (!v) return <section className={styles.panel}><p>Loading invoice…</p>{msg && <div className={styles.error}>{msg}</div>}</section>;
  const i = v.invoice, r = v.reconciliation;
  return <section className={styles.panel}>
    <div className={styles.panelHead}><div><small>{i.providerId} · received {String(i.receivedOn).slice(0, 10)} · due {String(i.dueOn).slice(0, 10)}</small><h2>{i.invoiceNumber} <em data-state={i.status === 'paid' ? 'delivery_verified' : 'ready_for_payment'}>{i.status}</em></h2></div></div>
    {msg && <div className={styles.notice} role="status">{msg}</div>}
    <dl className={styles.facts}><dt>Invoice total</dt><dd>{naira(i.totalKobo)}</dd><dt>Lines add up to</dt><dd>{naira(r.linesTotalKobo)}</dd><dt>Agreed for matched shipments</dt><dd>{naira(r.expectedKobo)}</dd>{i.paymentReference && <><dt>Paid</dt><dd>{i.paymentReference} on {String(i.paidOn).slice(0, 10)}</dd></>}{i.statusNote && <><dt>Note</dt><dd>{i.statusNote}</dd></>}</dl>
    {r.clean ? <div className={styles.notice}>✓ Every line matches an agreed cost or an approved charge.</div> : <div className={styles.callout}><b>{r.issues.length} issue{r.issues.length === 1 ? '' : 's'} to review</b><ul>{r.issues.map((x, n) => <li key={n}>{x.message}</li>)}</ul></div>}
    <div className={styles.mini}>{v.lines.map(l => <p key={l.id}><b>{naira(l.amountKobo)}</b> · {l.bookingReference ?? 'charge'} · {l.description}{l.shipmentId ? '' : ' · not matched'}</p>)}</div>
    {i.status !== 'paid' && <div className={styles.actions}>
      {i.status !== 'reconciled' && <Action title="Mark reconciled" busy={busy} onSubmit={f => status({ status: 'reconciled', note: f.get('note'), override: !r.clean || undefined }, 'Invoice reconciled.')}>
        {!r.clean && <p className={styles.hint}>There are open issues. Reconciling records an override with your note.</p>}
        <label>Note<input name="note" required minLength={r.clean ? 5 : 10} /></label></Action>}
      <Action title="Dispute" busy={busy} onSubmit={f => status({ status: 'disputed', note: f.get('note') }, 'Invoice disputed.')}><label>What to raise with the provider<textarea name="note" required minLength={5} /></label></Action>
      {i.status === 'reconciled' && <Action title="Record payment" busy={busy} onSubmit={f => status({ status: 'paid', note: f.get('note'), paymentReference: f.get('ref'), paidOn: f.get('on') }, 'Payment recorded.')}>
        <p className={styles.hint}>Records a transfer you already made. Nothing is paid from here.</p>
        <div className={styles.two}><label>Bank reference<input name="ref" required minLength={3} /></label><label>Paid on<input name="on" type="date" required /></label></div>
        <label>Note<input name="note" required minLength={5} defaultValue="Paid by bank transfer" /></label></Action>}
    </div>}
  </section>;
}
function MarginReportView({ providers }: { providers: ProviderView[] }) {
  const [from, setFrom] = useState(''), [to, setTo] = useState(''), [m, setM] = useState<MarginReport | null>(null), [error, setError] = useState('');
  useEffect(() => { adminLogistics<MarginReport>(`margin?${new URLSearchParams(clean({ from: from || undefined, to: to || undefined }) as Record<string, string>)}`).then(setM).catch(e => setError(e instanceof Error ? e.message : 'Could not load.')); }, [from, to]);
  return <section className={styles.panel}>
    <div className={styles.panelHead}><div><small>VERIFIED DELIVERIES, BY VERIFICATION DATE</small><h2>Margin and claims</h2></div><div className={styles.inline}><label>From<input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label><label>To<input type="date" value={to} onChange={e => setTo(e.target.value)} /></label></div></div>
    {error && <div className={styles.error}>{error}</div>}
    {m && <><div className={styles.table} role="table" aria-label="Margin by provider"><div className={styles.rowHead} role="row"><b>Provider</b><b>Deliveries</b><b>Delivery revenue</b><b>Provider cost</b><b>Extra charges (billed / recovered)</b><b>Margin</b></div>
      {m.providers.map(p => <div key={p.providerId} role="row" className={styles.row}><b>{providers.find(x => x.id === p.providerId)?.name ?? p.providerId}</b><span>{p.deliveries}</span><span>{naira(p.deliveryRevenueKobo)}</span><span>{naira(p.providerCostKobo)}</span><span>{naira(p.chargesBilledKobo)} / {naira(p.chargesRecoveredKobo)}</span><span><b>{naira(p.marginKobo)}</b>{p.marginBps !== null ? ` · ${(p.marginBps / 100).toFixed(1)}%` : ''}</span></div>)}
      {!m.providers.length && <p className={styles.empty}>No verified deliveries in this period.</p>}</div>
      <div className={styles.metrics}><div className={styles.metric}><small>Refunds paid</small><strong>{naira(m.incidents.refundsPaidKobo)}</strong></div><div className={styles.metric}><small>Claims received</small><strong>{naira(m.incidents.claimsReceivedKobo)}</strong></div><div className={styles.metric}><small>Vendor recoveries</small><strong>{naira(m.incidents.recoveriesReceivedKobo)}</strong></div><div className={styles.metric} data-alert={m.incidents.netKobo < 0}><small>Incident net</small><strong>{naira(m.incidents.netKobo)}</strong></div></div>
      <p className={styles.hint}>Margin = delivery revenue − provider cost − extra charges the provider bills Fendora + charges recovered from customers or vendors. Incident money is shown separately.</p></>}
  </section>;
}

/** Evidence retention: preview what is due, legal holds, and (only when switched on) a confirmed purge. */
function Retention() {
  const [p, setP] = useState<RetentionPreview | null>(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setP(await adminLogistics<RetentionPreview>('retention')); } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not load.'); } }, []);
  useEffect(() => { void load(); }, [load]);
  async function run(path: string, body: Record<string, unknown>, done: (r: unknown) => string) {
    setBusy(true); setMsg('');
    try { const r = await adminLogistics(path, body); setMsg(done(r)); await load(); } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not save.'); } finally { setBusy(false); }
  }
  if (!p) return <p>{msg || 'Loading…'}</p>;
  const ids = p.eligible.map(e => e.shipmentId), unsettled = p.retentionTerms.some(t => t.status === 'proposed');
  return <>
    {msg && <div className={styles.notice} role="status">{msg}</div>}
    <div className={styles.metrics}><div className={styles.metric}><small>Due for purge</small><strong>{p.eligible.length}</strong></div><div className={styles.metric}><small>Not due yet</small><strong>{p.notDue}</strong></div><div className={styles.metric} data-alert={p.blocked.length > 0}><small>Blocked</small><strong>{p.blocked.length}</strong></div><div className={styles.metric}><small>Legal holds</small><strong>{p.holds.length}</strong></div></div>
    <p className={styles.hint}>Retention: {p.retentionTerms.map(t => `${t.providerId} ${t.months} months (${STATUS_TEXT[t.status] ?? t.status})`).join(' · ')}. Closed shipments keep their evidence until the period ends; holds, open incidents, undecided charges and unpaid invoices block purging.</p>
    <section className={styles.panel}><div className={styles.panelHead}><div><small>PREVIEW · CHANGES NOTHING</small><h2>Due for purge</h2></div></div>
      <div className={styles.mini}>{p.eligible.map(e => <p key={e.shipmentId}><b>{e.reference}</b> · closed {when(e.closedAt)} · due {when(e.dueAt)}</p>)}{!p.eligible.length && <p>Nothing is due.</p>}</div>
      {p.blocked.length > 0 && <><h3>Blocked</h3><div className={styles.mini}>{p.blocked.map(b => <p key={b.shipmentId}><b>{b.reference}</b> · {b.blockers.join(', ')}{b.dueAt ? ` · period ends ${when(b.dueAt)}` : ''}</p>)}</div></>}
      {!p.purgeEnabled ? <div className={styles.callout}><b>Purging is switched off</b><p>Set <code>LOGISTICS_RETENTION_PURGE=true</code> on the Worker only after the founder approves. Purging overwrites photos and removes rider details for good.</p></div>
        : ids.length > 0 && <Action title={`Purge ${ids.length} shipment${ids.length === 1 ? '' : 's'}`} busy={busy} onSubmit={f => run('retention/purge', clean({ shipmentIds: ids, confirm: f.get('confirm'), termsOverrideReason: f.get('override') || undefined }), r => { const x = r as { purged: string[]; uploadsPurged: number; skipped: unknown[] }; return `Purged ${x.purged.length} shipment(s), ${x.uploadsPurged} photo(s). ${x.skipped.length} skipped.`; })}>
          <p className={styles.hint}>This cannot be undone. Photos are overwritten and rider and delivery-code details are cleared. The custody history stays.</p>
          {unsettled && <label>The retention term is not confirmed yet. Reason to proceed<input name="override" required minLength={10} /></label>}
          <label>Type PURGE {ids.length} to confirm<input name="confirm" required autoComplete="off" /></label>
        </Action>}
    </section>
    <section className={styles.panel}><div className={styles.panelHead}><div><small>LEGAL HOLDS</small><h2>Kept past retention</h2></div></div>
      {p.holds.map(h => <div key={h.id} className={styles.money}><p><b>{h.reference}</b> · placed {when(h.placedAt)}</p><small>{h.reason}</small>
        <form className={styles.inline} onSubmit={e => { e.preventDefault(); void run(`holds/${h.id}/release`, { reason: new FormData(e.currentTarget).get('reason') }, () => 'Hold released.'); }}><label>Release reason<input name="reason" required minLength={10} /></label><button className={styles.secondary} disabled={busy}>Release</button></form></div>)}
      {!p.holds.length && <p className={styles.hint}>No holds. Place one from a shipment’s panel.</p>}
    </section>
  </>;
}
