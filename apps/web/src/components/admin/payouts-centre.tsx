'use client';
import Link from 'next/link';
import { FormEvent, Fragment, ReactNode, useCallback, useEffect, useState } from 'react';
import { adminPayouts, VENDOR_STATE, type AdminAccount, type AdminEarning, type AdminOverview, type AdminPayout, type EarningState, type Reconciliation } from '../../lib/client/payouts';
import { reviewUpload, uploadAdminProof } from '../../lib/client/admin';
import styles from './logistics-centre.module.css';

// Admin payouts centre: earnings awaiting delivery, payouts, bank-account review, reconciliation and
// the vendor agreement. Every money step is checked again on the server (flags, four-eyes, approvers).
type Tab = 'overview' | 'earnings' | 'payouts' | 'accounts' | 'reconciliation' | 'agreement';
const TABS: [Tab, string][] = [['overview', 'Overview'], ['earnings', 'Earnings'], ['payouts', 'Payouts'], ['accounts', 'Bank accounts'], ['reconciliation', 'Reconciliation'], ['agreement', 'Agreement']];
const STATES: EarningState[] = ['earnings_pending', 'payout_eligible', 'payout_processing', 'payout_paid', 'payout_on_hold', 'refund_pending', 'disputed', 'payout_failed', 'payout_reversed', 'order_cancelled'];
const ADMIN_STATE: Record<EarningState, string> = { earnings_pending: 'Awaiting delivery check', delivery_verified: 'Delivery verified', payout_eligible: 'Payout eligible', payout_processing: 'Payout processing', payout_paid: 'Paid', payout_on_hold: 'On hold', payout_failed: 'Payout failed', payout_reversed: 'Payout reversed', order_cancelled: 'Cancelled', refund_pending: 'Refund pending', disputed: 'Disputed' };
const naira = (kobo: number | null | undefined) => kobo === null || kobo === undefined ? '—' : `₦${(kobo / 100).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;
const when = (v: string | null | undefined) => v ? new Date(v).toLocaleString() : '—';
const message = (e: unknown, fallback: string) => e instanceof Error ? e.message : fallback;

export function PayoutsCentre() {
  const [tab, setTab] = useState<Tab>('overview'), [overview, setOverview] = useState<AdminOverview | null>(null), [off, setOff] = useState(false), [error, setError] = useState('');
  const load = useCallback(async () => {
    try { const r = await adminPayouts<AdminOverview | { enabled: false }>('overview'); if ('enabled' in r) setOff(true); else setOverview(r); setError(''); }
    catch (e) { setError(message(e, 'Could not load payouts.')); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  // Notifications link straight to a tab, e.g. /admin/payouts?tab=accounts for a new bank account.
  useEffect(() => { const wanted = new URLSearchParams(window.location.search).get('tab'); if (TABS.some(([t]) => t === wanted)) setTab(wanted as Tab); }, []);
  return <main className={styles.page}>
    <Link href="/admin" className={styles.back}><span aria-hidden="true">←</span> Back to admin dashboard</Link>
    <header className={styles.head}><div><small>FENDORA FINANCE</small><h1>Vendor payouts</h1><p>Vendors are paid only after delivery is verified. Every payout needs a second person to approve it, and nothing is sent while payouts are switched off.</p></div></header>
    {error && <div className={styles.error} role="alert">{error}</div>}
    {off && <div className={styles.callout}><b>The earnings ledger is switched off</b><p>Nothing is recorded or paid until migration 027 is applied and <code>PAYOUT_LEDGER_ENABLED=true</code> is set on the Worker. Checkout and orders work the same either way.</p></div>}
    {overview && <Flags flags={overview.flags} />}
    {overview && <><nav className={styles.tabs} aria-label="Payout sections">{TABS.map(([t, name]) => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{name}{t === 'accounts' && overview?.pendingAccounts ? <i className={styles.badge}>{overview.pendingAccounts}</i> : null}</button>)}</nav>
    {tab === 'overview' && overview && <Overview data={overview} />}
    {tab === 'earnings' && <Earnings onChange={load} />}
    {tab === 'payouts' && <Payouts onChange={load} />}
    {tab === 'accounts' && <Accounts onChange={load} />}
    {tab === 'reconciliation' && <ReconciliationView />}
    {tab === 'agreement' && <Agreement onChange={load} />}
    </>}
  </main>;
}

function Flags({ flags }: { flags: AdminOverview['flags'] }) {
  if (!flags.ledger) return <div className={styles.callout}><b>The earnings ledger is switched off</b><p>Nothing is recorded or paid until <code>PAYOUT_LEDGER_ENABLED=true</code> is set after migration 027 is applied. Checkout and orders work the same either way.</p></div>;
  const money = flags.payouts && flags.arrangementApproved;
  return <div className={styles.callout}><b>{money ? `Payouts are on (${flags.method === 'manual_bank_transfer' ? 'manual bank transfer' : flags.method.replaceAll('_', ' ')})` : 'Earnings are being recorded. Paying vendors is switched off.'}</b>
    <p>{money ? `Delivery must be verified and ${flags.releaseHours} hours must pass before an earning is ready. ` : 'Turn on PAYOUTS_ENABLED and PAYOUT_PROVIDER_ARRANGEMENT_APPROVED only after the founder approves (see the payouts runbook). '}
      Automated bank transfers: {flags.automated ? 'on' : 'off'}. Second-person approval: {flags.fourEyes ? 'required' : 'off'}. {flags.approverConfigured ? '' : 'No payout approver is set yet (PAYOUT_APPROVER_IDS).'}</p></div>;
}

function Overview({ data }: { data: AdminOverview }) {
  const by = (s: EarningState) => data.earnings.find(e => e.state === s);
  const commission = data.earnings.filter(e => e.state !== 'order_cancelled').reduce((s, e) => s + e.commissionKobo, 0);
  const tiles: [string, number | undefined, string?][] = [
    ['Awaiting delivery check', by('earnings_pending')?.payableKobo], ['Ready to pay', by('payout_eligible')?.payableKobo], ['On hold', by('payout_on_hold')?.payableKobo, 'alert'],
    ['Processing', by('payout_processing')?.payableKobo], ['Paid to vendors', by('payout_paid')?.payableKobo], ['Fendora commission', commission],
    ['Refund / dispute exposure', data.refundExposureKobo, data.refundExposureKobo ? 'alert' : undefined], ['Open vendor recoveries', data.openRecoveriesKobo],
  ];
  return <>
    <div className={styles.metrics}>{tiles.map(([name, kobo, tone]) => <div key={name} className={styles.metric} data-alert={tone === 'alert' && !!kobo}><small>{name}</small><strong>{naira(kobo ?? 0)}</strong></div>)}</div>
    <div className={styles.table}><div className={styles.rowHead}><span>Payout state</span><span>Count</span><span>Amount</span><span /><span /><span /></div>
      {data.payouts.length ? data.payouts.map(p => <div key={p.state} className={styles.row}><span>{p.state.replaceAll('_', ' ')}</span><span>{p.count}</span><span>{naira(p.amountKobo)}</span><span /><span /><span /></div>) : <p className={styles.empty}>No payouts yet.</p>}</div>
    {!data.agreementPublished && <p className={styles.hint}>The vendor agreement is not published yet, so vendors cannot accept it and no vendor can be paid.</p>}
  </>;
}

// ---------------- earnings ----------------
function Earnings({ onChange }: { onChange: () => void }) {
  const [state, setState] = useState<EarningState | ''>(''), [rows, setRows] = useState<AdminEarning[]>([]), [selected, setSelected] = useState<string | null>(null), [notice, setNotice] = useState('');
  const load = useCallback(async () => { try { setRows((await adminPayouts<{ earnings: AdminEarning[] }>(`earnings${state ? `?state=${state}` : ''}`)).earnings); } catch (e) { setNotice(message(e, 'Could not load earnings.')); } }, [state]);
  useEffect(() => { void load(); }, [load]);
  return <>
    <div className={styles.filterRow}><button aria-pressed={state === ''} onClick={() => setState('')}>All</button>{STATES.map(s => <button key={s} aria-pressed={state === s} onClick={() => setState(s)}>{ADMIN_STATE[s]}</button>)}</div>
    {notice && <div className={styles.notice}>{notice}</div>}
    <div className={styles.table}><div className={styles.rowHead}><span>Order</span><span>Vendor</span><span>State</span><span>Sale / commission</span><span>Vendor gets</span><span>Payout</span></div>
      {rows.length ? rows.map(r => <button key={r.id} className={styles.row} data-selected={selected === r.id} onClick={() => setSelected(r.id)}>
        <span>{r.orderId.slice(0, 8)}{r.isTest && <i className={styles.badge}>TEST</i>}</span><span>{r.vendor ?? r.vendorId.slice(0, 8)}</span>
        <span><em data-state={r.state === 'payout_paid' ? 'delivery_verified' : r.state === 'order_cancelled' ? 'cancelled' : r.state}>{ADMIN_STATE[r.state]}</em>{r.holdText.length ? <small className={styles.hint}><br />{r.holdText[0]}</small> : null}</span>
        <span>{naira(r.saleKobo)} / {naira(r.commissionKobo)}</span><span>{naira(r.payableKobo)}</span><span>{r.payoutReference ?? '—'}</span></button>) : <p className={styles.empty}>No earnings in this view.</p>}</div>
    {selected && <EarningPanel key={selected} id={selected} onDone={async text => { setNotice(text); await load(); onChange(); }} />}
  </>;
}

type Detail = { earning: Record<string, unknown> & { id: string; order_id: string; state: EarningState; payableKobo: number; payout_block: string | null; commission_kobo: string | number; commission_base_kobo: string | number; calculation_status: string }; holds: { id: string; kind: string; reason: string; releasedAt: string | null; openedAt: string }[]; events: { from: string | null; to: string; type: string; reason: string | null; at: string }[] };
function EarningPanel({ id, onDone }: { id: string; onDone: (text: string) => Promise<void> }) {
  const [detail, setDetail] = useState<Detail | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const load = useCallback(async () => { try { setDetail(await adminPayouts<Detail>(`earnings/${id}`)); } catch (e) { setError(message(e, 'Could not load this earning.')); } }, [id]);
  useEffect(() => { void load(); }, [load]);
  async function act(path: string, body: Record<string, unknown>, done: string) {
    setBusy(true); setError('');
    try { await adminPayouts(path, body); await load(); await onDone(done); } catch (e) { setError(message(e, 'That did not work.')); } finally { setBusy(false); }
  }
  if (!detail) return <section className={styles.panel}>{error || 'Loading…'}</section>;
  const e = detail.earning, open = detail.holds.filter(h => !h.releasedAt);
  return <section className={styles.panel}>
    <div className={styles.panelHead}><div><small>EARNING FOR ORDER {e.order_id}</small><h2>{naira(e.payableKobo)} to the vendor <em data-state={e.state}>{ADMIN_STATE[e.state]}</em></h2></div></div>
    {error && <div className={styles.error} role="alert">{error}</div>}
    <dl className={styles.facts}><dt>Agreed product price</dt><dd>{naira(Number(e.commission_base_kobo))}</dd><dt>Commission</dt><dd>{naira(Number(e.commission_kobo))} ({e.calculation_status === 'rate_undecided' ? 'rate for items under ₦1,000 not decided yet' : 'schedule applied'})</dd>
      {e.payout_block && <><dt>Payout block</dt><dd>{e.payout_block}</dd></>}{open.map(h => <Fragment key={h.id}><dt>Hold: {h.kind}</dt><dd>{h.reason}</dd></Fragment>)}</dl>
    <div className={styles.actions}>
      {e.state === 'earnings_pending' && <VerifyDelivery busy={busy} onSubmit={body => act(`orders/${e.order_id}/verify-delivery`, body, 'Delivery verified. The earning becomes ready after the waiting period.')} />}
      <Action title="Place a hold" busy={busy} onSubmit={f => act(`earnings/${id}/holds`, { kind: f.get('kind'), reason: f.get('reason') }, 'Hold placed.')}>
        <label>Kind<select name="kind"><option value="manual">Manual review</option><option value="fraud">Fraud check</option><option value="dispute">Customer dispute</option></select></label>
        <label>Reason<textarea name="reason" required minLength={10} /></label></Action>
      {open.map(h => <Action key={h.id} title={`Release ${h.kind} hold`} busy={busy} onSubmit={f => act(`holds/${h.id}/release`, { note: f.get('note') }, 'Hold released.')}><label>Release note<textarea name="note" required minLength={10} /></label></Action>)}
      <Action title="Allocate a refund" busy={busy} onSubmit={f => act(`earnings/${id}/refund-allocation`, { amountKobo: Math.round(Number(f.get('amount')) * 100), kind: f.get('kind'), bearer: f.get('bearer'), note: f.get('note'), requestKey: crypto.randomUUID() }, 'Refund allocated. If the vendor was already paid, a disclosed recovery was recorded.')}>
        <label>Amount refunded (₦)<input name="amount" type="number" min="0.01" step="0.01" required /></label>
        <label>What it was for<select name="kind"><option value="product">Product</option><option value="fulfilment">Delivery or packaging</option><option value="excess">Overpayment</option></select></label>
        <label>Who bears a product refund<select name="bearer"><option value="vendor">Vendor (vendor fault)</option><option value="fendora">Fendora</option></select></label>
        <label>Note<textarea name="note" required minLength={10} /></label></Action>
      {e.payout_block && <Action title="Clear payout block" busy={busy} onSubmit={f => act(`earnings/${id}/clear-block`, { note: f.get('note'), bankChecked: f.get('checked') === 'on' }, 'Block cleared.')}>
        <label className={styles.check}><input type="checkbox" name="checked" required /> I confirmed with the bank that the earlier payment did not arrive</label><label>Note<textarea name="note" required minLength={10} /></label></Action>}
    </div>
    <h3>History</h3><ul className={styles.timeline}>{detail.events.map((ev, i) => <li key={i}>{when(ev.at)}: {ev.from ? `${ADMIN_STATE[ev.from as EarningState] ?? ev.from} → ` : ''}{ADMIN_STATE[ev.to as EarningState] ?? ev.to}{ev.reason ? ` (${ev.reason})` : ''}</li>)}</ul>
  </section>;
}

function VerifyDelivery({ busy, onSubmit }: { busy: boolean; onSubmit: (body: Record<string, unknown>) => Promise<void> }) {
  const [files, setFiles] = useState<string[]>([]), [uploading, setUploading] = useState(false), [error, setError] = useState('');
  return <Action title="Verify delivery (manual)" busy={busy || uploading} onSubmit={f => files.length ? onSubmit({ method: f.get('method'), evidenceUploadIds: files, evidenceChecked: f.get('checked') === 'on', note: f.get('note'), ...(f.get('method') === 'documented_exception' ? { exceptionApproved: f.get('exception') === 'on' } : {}) }) : Promise.resolve(setError('Upload the delivery evidence first.'))}>
    <p className={styles.hint}>Use this only when the order has no logistics shipment. A courier saying &quot;delivered&quot; is not enough.</p>
    <label>How was delivery confirmed?<select name="method"><option value="recipient_signature">Recipient signature</option><option value="recipient_confirmed_by_call">Recipient confirmed by phone call</option><option value="customer_confirmed">Customer confirmed</option><option value="documented_exception">Documented exception</option></select></label>
    <label>Evidence (photo of signature, call record…)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={async ev => { const file = ev.target.files?.[0]; if (!file) return; setUploading(true); try { const u = await uploadAdminProof(file); setFiles(x => [...x, u.id]); } catch (e) { setError(message(e, 'Upload failed.')); } finally { setUploading(false); } }} /></label>
    {files.length > 0 && <small className={styles.hint}>{files.length} file{files.length > 1 ? 's' : ''} attached</small>}{error && <small className={styles.hint}>{error}</small>}
    <label className={styles.check}><input type="checkbox" name="checked" required /> I checked the evidence myself</label>
    <label className={styles.check}><input type="checkbox" name="exception" /> A documented exception was approved by the founder or finance</label>
    <label>Note<textarea name="note" required minLength={10} /></label>
  </Action>;
}

function Action({ title, busy, onSubmit, children }: { title: string; busy: boolean; onSubmit: (f: FormData) => Promise<void>; children: ReactNode }) {
  return <details className={styles.action}><summary>{title}</summary><form onSubmit={(ev: FormEvent<HTMLFormElement>) => { ev.preventDefault(); void onSubmit(new FormData(ev.currentTarget)); }}>{children}<button className={styles.primary} disabled={busy}>{busy ? 'Working…' : title}</button></form></details>;
}

// ---------------- payouts ----------------
type ReadyVendor = { vendorId: string; vendor: string | null; count: number; amountKobo: number; bankVerified: boolean };
function Payouts({ onChange }: { onChange: () => void }) {
  const [rows, setRows] = useState<AdminPayout[]>([]), [ready, setReady] = useState<ReadyVendor[]>([]), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { const r = await adminPayouts<{ payouts: AdminPayout[]; readyByVendor: ReadyVendor[] }>('payouts'); setRows(r.payouts); setReady(r.readyByVendor); } catch (e) { setNotice(message(e, 'Could not load payouts.')); } }, []);
  useEffect(() => { void load(); }, [load]);
  async function act(path: string, body: Record<string, unknown>, done: string) {
    setBusy(true);
    try { await adminPayouts(path, body); setNotice(done); await load(); onChange(); } catch (e) { setNotice(message(e, 'That did not work.')); } finally { setBusy(false); }
  }
  return <>
    {notice && <div className={styles.notice}>{notice}</div>}
    <h3>Ready to pay</h3>
    <div className={styles.table}><div className={styles.rowHead}><span>Vendor</span><span>Orders</span><span>Amount</span><span>Bank account</span><span /><span /></div>
      {ready.length ? ready.map(r => <div key={r.vendorId} className={styles.row}><span>{r.vendor ?? r.vendorId.slice(0, 8)}</span><span>{r.count}</span><span>{naira(r.amountKobo)}</span><span>{r.bankVerified ? 'Verified' : 'Not verified'}</span><span />
        <span><button className={styles.primary} disabled={busy || !r.bankVerified} onClick={() => act('payouts', { vendorId: r.vendorId, requestKey: crypto.randomUUID() }, 'Payout created. A second person must approve it.')}>Prepare payout</button></span></div>) : <p className={styles.empty}>Nothing is ready to pay.</p>}</div>
    <h3>Payouts</h3>
    <div className={styles.table}><div className={styles.rowHead}><span>Reference</span><span>Vendor</span><span>Amount</span><span>Bank</span><span>State</span><span>Requested</span></div>
      {rows.length ? rows.map(p => <PayoutRow key={p.id} p={p} busy={busy} act={act} />) : <p className={styles.empty}>No payouts yet.</p>}</div>
  </>;
}

function PayoutRow({ p, busy, act }: { p: AdminPayout; busy: boolean; act: (path: string, body: Record<string, unknown>, done: string) => Promise<void> }) {
  const manual = p.method === 'manual_bank_transfer';
  return <>
    <div className={styles.row}><span>{p.reference}</span><span>{p.vendor ?? p.vendorId.slice(0, 8)}</span><span>{naira(p.amountKobo)}</span><span>{p.bankName} ••{p.last4}</span><span><em data-state={p.state === 'paid' ? 'delivery_verified' : p.state === 'failed' || p.state === 'reversed' ? 'cancelled' : p.state}>{p.state.replaceAll('_', ' ')}</em>{p.failureReason ? <small className={styles.hint}><br />{p.failureReason}</small> : null}</span><span>{when(p.requestedAt)}</span></div>
    {['pending_approval', 'approved', 'processing'].includes(p.state) && <div className={styles.actions} style={{ padding: '0 14px 14px' }}>
      {p.state === 'pending_approval' && <Action title="Approve payout" busy={busy} onSubmit={f => act(`payouts/${p.id}/approve`, { version: p.version, fundsConfirmed: f.get('funds') === 'on', note: f.get('note') || undefined }, manual ? 'Approved. Make the bank transfer, then record it as paid.' : 'Approved and sent to the provider.')}>
        {manual && <label className={styles.check}><input type="checkbox" name="funds" required /> Fendora’s bank account has the money for this transfer</label>}<label>Note (optional)<textarea name="note" /></label></Action>}
      {p.state === 'approved' && manual && <Action title="Record as paid" busy={busy} onSubmit={f => act(`payouts/${p.id}/paid`, { version: p.version, bankReference: f.get('ref'), bankTransferChecked: f.get('checked') === 'on' }, 'Recorded as paid.')}>
        <label>Bank transfer reference<input name="ref" required minLength={4} /></label><label className={styles.check}><input type="checkbox" name="checked" required /> I checked the transfer left Fendora’s account to {p.bankName} ••{p.last4}</label></Action>}
      {p.state === 'processing' && !manual && <Action title="Check with provider" busy={busy} onSubmit={() => act(`payouts/${p.id}/reconcile`, {}, 'Checked with the provider.')}><p className={styles.hint}>Asks the provider for this reference. Never sends money again.</p></Action>}
      {p.state === 'approved' && manual && <Action title="Mark failed" busy={busy} onSubmit={f => act(`payouts/${p.id}/failed`, { version: p.version, reason: f.get('reason') }, 'Marked failed. The earnings are ready to pay again.')}><label>Reason<textarea name="reason" required minLength={10} /></label></Action>}
      {p.state === 'approved' && !manual && <Action title="Send transfer again" busy={busy} onSubmit={() => act(`payouts/${p.id}/retry`, {}, 'Transfer sent to the provider.')}><p className={styles.hint}>For an approved transfer that was not sent (for example the balance check failed). Eligibility is checked again first; a sent transfer is never sent twice.</p></Action>}
      {['pending_approval', 'approved'].includes(p.state) && <Action title="Cancel payout" busy={busy} onSubmit={f => act(`payouts/${p.id}/cancel`, { version: p.version, reason: f.get('reason') }, 'Payout cancelled.')}><label>Reason<textarea name="reason" required minLength={10} /></label></Action>}
    </div>}
  </>;
}

// ---------------- bank accounts ----------------
function Accounts({ onChange }: { onChange: () => void }) {
  const [rows, setRows] = useState<AdminAccount[]>([]), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setRows((await adminPayouts<{ accounts: AdminAccount[] }>('accounts')).accounts); } catch (e) { setNotice(message(e, 'Could not load accounts.')); } }, []);
  useEffect(() => { void load(); }, [load]);
  async function review(a: AdminAccount, f: FormData, decision: 'verified' | 'rejected') {
    setBusy(true);
    try { await adminPayouts(`accounts/${a.id}/review`, { version: a.version, decision, note: f.get('note'), identityChecked: f.get('identity') === 'on', documentedException: f.get('exception') === 'on', idNameMatches: f.get('idname') === 'on' }); setNotice(decision === 'verified' ? 'Account verified.' : 'Account rejected. The vendor will be asked for another.'); await load(); onChange(); }
    catch (e) { setNotice(message(e, 'That did not work.')); } finally { setBusy(false); }
  }
  async function approveId(a: AdminAccount, documentId: string, status: 'approved' | 'rejected') {
    setBusy(true);
    try { await reviewUpload(documentId, status, status === 'approved' ? `ID document checked while reviewing ${a.bankName} ••${a.last4}.` : `ID document rejected while reviewing ${a.bankName} ••${a.last4}.`); setNotice(status === 'approved' ? 'ID document approved. You can verify the bank account now.' : 'ID document rejected. The vendor has been told.'); await load(); onChange(); }
    catch (e) { setNotice(message(e, 'That did not work.')); } finally { setBusy(false); }
  }
  async function askForId(a: AdminAccount) {
    setBusy(true);
    try { const r = await adminPayouts<{ sent: boolean }>(`accounts/${a.id}/request-id`, {}); setNotice(r.sent ? `We emailed ${a.vendor ?? 'the vendor'} and left them a notification asking for their ID.` : `${a.vendor ?? 'The vendor'} was already asked today.`); }
    catch (e) { setNotice(message(e, 'That did not work.')); } finally { setBusy(false); }
  }
  return <>
    {notice && <div className={styles.notice}>{notice}</div>}
    {rows.length ? rows.map(a => { const pending = a.identityDocuments.filter(d => d.status === 'pending'); return <section key={a.id} className={styles.panel}>
      <div className={styles.panelHead}><div><small>{a.vendor ?? 'Vendor'} · submitted {when(a.submittedAt)}</small><h2>{a.bankName} ••{a.last4}</h2></div></div>
      <dl className={styles.facts}><dt>Name the vendor gave</dt><dd>{a.nameGiven}</dd><dt>Name the bank returned</dt><dd>{a.resolvedName ?? 'Not checked with the bank yet'}</dd><dt>Vendor owner</dt><dd>{a.owner}</dd><dt>Matches owner or business</dt><dd>{a.nameMatches === null ? 'Unknown' : a.nameMatches ? 'Yes' : 'No: check it against their ID'}</dd>
        <dt>ID document</dt><dd>{a.identityDocumentApproved ? 'Approved' : a.nameMatches ? 'Not needed: the bank’s name matches' : pending.length ? 'Uploaded, waiting for your approval' : 'Not uploaded yet'}</dd>{a.sharedWithAnotherVendor && <><dt>Warning</dt><dd>Another vendor uses this bank account</dd></>}</dl>
      {!a.identityDocumentApproved && !a.nameMatches && pending.map(d => <div key={d.id} className={styles.action} style={{ padding: 14 }}>
        <span>ID document uploaded {when(d.uploadedAt)}. Open it, check the name and photo, then approve it.</span>
        <div><a className={styles.secondary} href={`/api/media/${d.id}`} target="_blank" rel="noreferrer">Open ID document</a><button type="button" className={styles.primary} disabled={busy} onClick={() => void approveId(a, d.id, 'approved')}>Approve ID</button><button type="button" className={styles.secondary} disabled={busy} onClick={() => void approveId(a, d.id, 'rejected')}>Reject ID</button></div>
      </div>)}
      {!a.identityDocumentApproved && !a.nameMatches && !pending.length && <div className={styles.action} style={{ padding: 14 }}>
        <span>{a.vendor ?? 'This vendor'} has not uploaded an ID yet.</span>
        <div><button type="button" className={styles.primary} disabled={busy} onClick={() => void askForId(a)}>Ask vendor for ID</button></div>
      </div>}
      <form className={styles.action} style={{ padding: 14 }} onSubmit={ev => { ev.preventDefault(); const submitter = (ev.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null; void review(a, new FormData(ev.currentTarget), submitter?.value === 'rejected' ? 'rejected' : 'verified'); }}>
        <label className={styles.check}><input type="checkbox" name="identity" /> {a.nameMatches ? 'I checked the bank’s account name belongs to this vendor' : 'I checked the vendor’s ID matches the account holder'}</label>
        {a.nameMatches === false && <div className={styles.error} role="alert"><b>The bank’s name is not the owner’s or the business’s name on Fendora.</b> The bank says “{a.resolvedName}”; the owner is {a.owner}{a.vendor ? ` and the store is ${a.vendor}` : ''}. If the vendor’s ID shows “{a.resolvedName}”, tick the box below. Otherwise reject it unless you hold written evidence (CAC document, bank letter).</div>}
        {a.nameMatches === false && a.identityDocumentApproved && <label className={styles.check}><input type="checkbox" name="idname" /> The name on the vendor’s approved ID document is “{a.resolvedName}”</label>}
        {a.nameMatches === false && <label className={styles.check}><input type="checkbox" name="exception" /> Other evidence: I hold written evidence that this account belongs to the vendor, described in the note below (at least 40 characters)</label>}
        <label>Review note<textarea name="note" required minLength={5} /></label>
        <div><button className={styles.primary} value="verified" disabled={busy}>Verify account</button><button className={styles.secondary} value="rejected" disabled={busy}>Reject</button></div>
      </form></section>; }) : <p className={styles.empty}>No bank accounts are waiting for review.</p>}
  </>;
}

// ---------------- reconciliation ----------------
function ReconciliationView() {
  const [data, setData] = useState<Reconciliation | null>(null), [error, setError] = useState('');
  useEffect(() => { void adminPayouts<Reconciliation>('reconciliation').then(setData).catch(e => setError(message(e, 'Could not load reconciliation.'))); }, []);
  if (error) return <div className={styles.error}>{error}</div>;
  if (!data) return <p>Loading…</p>;
  const issues = Object.entries(data.issues).filter(([, v]) => Array.isArray(v) ? v.length : !!v);
  return <>
    <div className={styles.metrics}><div className={styles.metric} data-alert={data.trialBalanceKobo !== 0}><small>Ledger balance check</small><strong>{data.trialBalanceKobo === 0 ? 'Balanced' : naira(data.trialBalanceKobo)}</strong></div>
      <div className={styles.metric} data-alert={!data.payoutsMatchLedger}><small>Payouts paid vs ledger</small><strong>{data.payoutsMatchLedger ? 'Match' : 'Mismatch'}</strong></div><div className={styles.metric}><small>Paid out</small><strong>{naira(data.payoutsPaidKobo)}</strong></div></div>
    <div className={styles.table}><div className={styles.rowHead}><span>Ledger account</span><span>Balance</span><span /><span /><span /><span /></div>{data.accounts.map(a => <div key={a.account} className={styles.row}><span>{a.account.replaceAll('_', ' ')}</span><span>{naira(a.balanceKobo)}</span><span /><span /><span /><span /></div>)}</div>
    <h3>Issues to look at</h3>{issues.length ? <ul className={styles.timeline}>{issues.map(([k, v]) => <li key={k}><b>{k}</b>: {Array.isArray(v) ? `${v.length} item(s)` : String(v)}</li>)}</ul> : <p className={styles.hint}>No issues found.</p>}
    <p><a href="/api/admin/payouts/export.csv">Download the ledger (CSV)</a> to compare with the bank statement. Recorded since {when(data.ledgerStartedAt)}.</p>
  </>;
}

// ---------------- agreement ----------------
function Agreement({ onChange }: { onChange: () => void }) {
  const [draft, setDraft] = useState<{ version: number; title: string; body: string; bodySha256: string; published: boolean; openDecisions?: string[] } | null>(null), [notice, setNotice] = useState('');
  const load = useCallback(async () => { try { setDraft(await adminPayouts('agreement-draft')); } catch (e) { setNotice(message(e, 'Could not load the draft.')); } }, []);
  useEffect(() => { void load(); }, [load]);
  if (!draft) return <p>{notice || 'Loading…'}</p>;
  return <section className={styles.panel}>
    <div className={styles.panelHead}><div><small>VERSION {draft.version} · {draft.published ? 'PUBLISHED' : 'DRAFT, NOT PUBLISHED'}</small><h2>{draft.title}</h2></div></div>
    {notice && <div className={styles.notice}>{notice}</div>}
    <details><summary>Read the full text</summary><pre style={{ whiteSpace: 'pre-wrap', font: 'inherit', fontSize: 13 }}>{draft.body}</pre></details>
    <p className={styles.hint}>Text fingerprint (SHA-256): {draft.bodySha256}</p>
    {!draft.published && !!draft.openDecisions?.length && <div className={styles.callout}><b>Not ready to publish: these decisions are still open</b><ol>{draft.openDecisions.map(d => <li key={d}>{d}</li>)}</ol></div>}
    {!draft.published && !draft.openDecisions?.length && <form className={styles.inline} onSubmit={async ev => { ev.preventDefault(); const f = new FormData(ev.currentTarget); try { await adminPayouts('agreement/publish', { confirm: f.get('confirm'), legalReviewReference: f.get('ref'), noticeDays: Number(f.get('days') || 0) }); setNotice('Published. Vendors can now accept it.'); await load(); onChange(); } catch (e) { setNotice(message(e, 'Could not publish.')); } }}>
      <label>Legal review reference<input name="ref" required minLength={5} placeholder="Counsel sign-off reference" /></label>
      <label>Notice days<input name="days" type="number" min={0} max={90} defaultValue={0} /></label>
      <label>Type PUBLISH VERSION {draft.version}<input name="confirm" required /></label>
      <button className={styles.primary}>Publish to vendors</button>
    </form>}
    <p className={styles.hint}>Publish only after counsel has reviewed the draft and the founder approves. Only payout approvers can publish.</p>
  </section>;
}
