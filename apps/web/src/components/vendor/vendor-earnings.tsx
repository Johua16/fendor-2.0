'use client';
import Link from 'next/link';
import { FormEvent, ReactNode, useEffect, useState } from 'react';
import { Icon } from '../ui/icon';
import base from './vendor-workspace.module.css';
import styles from './vendor-earnings.module.css';
import {
  acceptAgreement, payoutAccount, payoutBanks, savePayoutAccount, statementUrl, vendorAgreement, vendorPayoutSummary, VENDOR_STATE,
  type Agreement, type PayoutAccount, type VendorSummary,
} from '../../lib/client/payouts';
import { AGREEMENT_DRAFT_SUMMARY, agreementAcceptanceText } from '../../lib/legal/vendor-agreement-draft';

const money = (kobo: number) => new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(kobo / 100);
const day = (value: string | null) => value ? new Date(value).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' }) : '';
const PAYOUT_LABEL: Record<string, string> = { pending_approval: 'Being prepared', approved: 'Approved', processing: 'On its way', paid: 'Paid', failed: 'Failed', reversed: 'Returned by bank', cancelled: 'Cancelled' };

/** Payments & Revenue: what the vendor has earned and when it will be paid, in plain words. */
export function VendorEarnings({ fallback }: { fallback: ReactNode }) {
  const [data, setData] = useState<VendorSummary | null>(null), [off, setOff] = useState(false), [error, setError] = useState(''), [all, setAll] = useState(false);
  useEffect(() => { vendorPayoutSummary().then(r => { if ('enabled' in r) setOff(true); else setData(r); }).catch(() => setError('Your earnings will appear here soon.')); }, []);
  // Until Fendora switches the earnings ledger on, keep the existing Payments & Revenue view.
  if (off) return <>{fallback}</>;
  const rows = data ? (all ? data.earnings : data.earnings.slice(0, 8)) : [];
  return <>
    <div className={base.heading}><div><small>FENDORA-MANAGED FINANCE</small><h1>Payments &amp; Revenue</h1><p>You are paid after each gift is delivered and the delivery is confirmed.</p></div>{data && data.earnings.length > 0 && <a className={base.secondary} href={statementUrl} download><Icon name="arrow-right" size={14} /> Download statement</a>}</div>
    {error && <div className={base.notice}>{error}</div>}
    {data && <SetupNotice setup={data.setup} />}
    {data && <div className={base.metrics}>
      <Tile label="WAITING FOR DELIVERY" value={money(data.totals.waitingForDeliveryKobo)} note="Paid by the customer, not yet delivered" />
      <Tile label="READY TO PAY" value={money(data.totals.readyKobo)} note="Delivered and confirmed" tone="ready" />
      <Tile label="ON ITS WAY" value={money(data.totals.onTheWayKobo)} note="Being sent to your bank" />
      <Tile label="PAID TO YOU" value={money(data.totals.paidKobo)} note={`Fendora fees so far ${money(data.totals.feesKobo)}`} tone="done" />
    </div>}
    {data && data.totals.onHoldKobo > 0 && <div className={styles.hold}><Icon name="alert-triangle" size={16} /> <span><b>{money(data.totals.onHoldKobo)} on hold.</b> Each order below says why.</span></div>}
    {data && data.recoveries.length > 0 && <div className={styles.hold}><Icon name="alert-triangle" size={16} /> <span><b>{money(-data.totals.recoveriesKobo)} will be taken from your next payout</b> for {data.recoveries.map(r => r.reason).join('; ')}.</span></div>}
    {data && <section className={base.panel}>
      <div><h2>Your sales</h2>{data.earnings.length > 8 && <button className={styles.more} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${data.earnings.length}`}</button>}</div>
      {!data.earnings.length && <p className={styles.muted}>When a customer pays for one of your products, it appears here with what you earn.</p>}
      {data.earnings.length > 0 && <div className={styles.list}>
        <div className={styles.head}><b>Order</b><b>Sale</b><b>Fendora fee</b><b>You earn</b><b>Status</b></div>
        {rows.map(e => <div className={styles.row} key={e.id}>
          <span data-label="Order"><b>{e.product}</b><small>#{e.orderRef}{e.quantity > 1 ? ` · ${e.quantity} items` : ''} · {day(e.createdAt)}</small></span>
          <span data-label="Sale">{money(e.saleKobo)}</span>
          <span data-label="Fendora fee">−{money(e.feeKobo)}</span>
          <span data-label="You earn"><b>{money(e.earningsKobo)}</b>{e.adjustmentsKobo !== 0 && <small>includes {money(e.adjustmentsKobo)} adjustment</small>}</span>
          <span data-label="Status"><em data-tone={VENDOR_STATE[e.state]?.tone ?? 'wait'}>{VENDOR_STATE[e.state]?.label ?? e.state}{e.state === 'payout_paid' && e.paidAt ? ` ${day(e.paidAt)}` : ''}</em>{e.holds.length > 0 && <small>{e.holds[0]}</small>}</span>
        </div>)}
      </div>}
    </section>}
    {data && data.payouts.length > 0 && <section className={base.panel}>
      <div><h2>Payouts</h2></div>
      <div className={styles.list}>{data.payouts.map(p => <div className={styles.payout} key={p.id}><span><b>{money(p.amountKobo)}</b><small>{p.reference}</small></span><span>{day(p.completedAt ?? p.requestedAt)}</span><em data-tone={p.state === 'paid' ? 'done' : ['failed', 'reversed'].includes(p.state) ? 'hold' : 'move'}>{PAYOUT_LABEL[p.state] ?? p.state}</em></div>)}</div>
    </section>}
    <p className={styles.fine}>Fendora keeps 10% of each product price up to ₦100,000 and 3% above ₦100,000. Delivery and packaging are not part of your earnings and carry no fee. <Link href="/vendor/settings#getting-paid">Payout settings</Link></p>
  </>;
}

function Tile({ label, value, note, tone }: { label: string; value: string; note: string; tone?: 'ready' | 'done' }) {
  return <div className={base.metric} data-tone={tone}><small>{label}</small><strong className={tone === 'ready' ? styles.ready : undefined}>{value}</strong><p>{note}</p></div>;
}

function SetupNotice({ setup }: { setup: VendorSummary['setup'] }) {
  const steps: string[] = [];
  if (setup.agreementPublished && !setup.agreementAccepted) steps.push('accept the vendor agreement');
  if (setup.bankStatus === 'missing') steps.push('add your bank account');
  if (!steps.length && setup.bankStatus === 'pending_verification') return <div className={styles.setup}><Icon name="clock" size={18} /><span><b>Fendora is checking your bank account.</b> This usually takes a day. Payments wait until it is verified.</span></div>;
  if (!steps.length) return setup.bankStatus === 'verified' ? <div className={styles.setupOk}><Icon name="check-circle" size={18} /><span>Payouts go to <b>{setup.bankName} ••••{setup.bankLast4}</b>.</span></div> : null;
  return <div className={styles.setup}><Icon name="wallet" size={18} /><span><b>To get paid, {steps.join(' and ')}.</b> It takes two minutes.</span><Link className={base.primary} href="/vendor/settings#getting-paid">Set up payouts</Link></div>;
}

/** Settings → Getting paid: agreement acceptance and payout bank account. */
export function GettingPaid() {
  const [agreement, setAgreement] = useState<Agreement | null>(null), [account, setAccount] = useState<PayoutAccount | null>(null), [banks, setBanks] = useState<{ code: string; name: string }[]>([]);
  const [ticked, setTicked] = useState(false), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false), [editing, setEditing] = useState(false), [unavailable, setUnavailable] = useState(false);
  const [bankCode, setBankCode] = useState(''), [number, setNumber] = useState(''), [name, setName] = useState('');
  const load = () => Promise.all([vendorAgreement(), payoutAccount(), payoutBanks()]).then(([a, b, c]) => { setAgreement(a); setAccount(b); setBanks(c.banks); }).catch(() => setUnavailable(true));
  useEffect(() => { void load(); }, []);
  if (unavailable) return null;
  async function accept() {
    if (!agreement?.agreement || !ticked) return;
    setBusy(true); setNotice('');
    try { await acceptAgreement(agreement.agreement.id, agreement.agreement.bodySha256); setNotice(`You accepted Vendor Agreement version ${agreement.agreement.version} on ${new Date().toUTCString()}. You can download your copy below.`); await load(); }
    catch (e) { setNotice(e instanceof Error ? e.message : 'Could not accept the agreement.'); await load(); }
    finally { setBusy(false); }
  }
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setNotice('');
    try {
      const r = await savePayoutAccount({ bankCode, accountNumber: number, accountName: name });
      setNotice(r.resolvedName ? `Saved. Your bank says this account belongs to ${r.resolvedName}. Fendora will verify it shortly.` : 'Saved. Fendora will verify your account shortly.');
      setEditing(false); setNumber(''); await load();
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Could not save your bank account.'); }
    finally { setBusy(false); }
  }
  const a = agreement?.agreement, acc = account?.account;
  return <section id="getting-paid" className={styles.getPaid}>
    <h2>Getting paid</h2>
    <p className={styles.muted}>Fendora pays you by bank transfer after each gift is delivered and confirmed. Fendora will never ask for your banking password, PIN or OTP.</p>
    {notice && <div className={base.notice}>{notice}</div>}
    <div className={styles.block}>
      <h3>1. Vendor agreement</h3>
      {!a && <p className={styles.muted}>The vendor agreement and commission schedule will appear here for you to accept before your first payout.</p>}
      {a && agreement?.accepted && <p className={styles.okLine}><Icon name="check-circle" size={16} /> You accepted version {a.version} on {new Date(agreement.accepted.accepted_at).toUTCString()}. <a href="/api/vendor/payouts/agreement.txt" download>Download your copy</a></p>}
      {a && <>
        <ul className={styles.summary}>{AGREEMENT_DRAFT_SUMMARY.map(line => <li key={line}>{line}</li>)}</ul>
        <details className={styles.full}><summary>Read the full agreement and commission schedule</summary><pre>{a.body}</pre></details>
        <p className={styles.muted}><a href="/api/vendor/payouts/agreement.txt" download>Download the agreement</a> · <Link href="/policies/privacy">Privacy notice</Link></p>
        {!agreement?.accepted && <>
          {agreement?.previous && <p className={styles.muted}>Fendora updated the agreement. Please read and accept version {a.version}.</p>}
          <label className={styles.tick}><input type="checkbox" checked={ticked} onChange={e => setTicked(e.target.checked)} /> {agreementAcceptanceText(a.version)}</label>
          <button className={base.primary} disabled={!ticked || busy} onClick={accept}>{busy ? 'Saving…' : 'Accept vendor terms and continue'}</button>
        </>}
      </>}
    </div>
    <div className={styles.block}>
      <h3>2. Bank account for payouts</h3>
      {acc && !editing && <>
        <p className={acc.status === 'verified' ? styles.okLine : styles.waitLine}><Icon name={acc.status === 'verified' ? 'check-circle' : 'clock'} size={16} /> {acc.bankName} ••••{acc.last4} · {acc.accountName} · {acc.status === 'verified' ? 'Verified' : 'Being verified by Fendora'}</p>
        <button className={base.secondary} onClick={() => setEditing(true)}>Change bank account</button>
      </>}
      {(!acc || editing) && <form className={styles.bankForm} onSubmit={save}>
        {account?.lastRejection && !acc && <p className={styles.waitLine}>Your last account could not be verified: {account.lastRejection}</p>}
        {acc && <p className={styles.muted}>Changing your account pauses payouts until Fendora verifies the new one.</p>}
        <label>Bank<select required value={bankCode} onChange={e => setBankCode(e.target.value)}><option value="">Choose your bank</option>{banks.map(b => <option key={b.code} value={b.code}>{b.name}</option>)}</select></label>
        <label>Account number<input required inputMode="numeric" autoComplete="off" pattern="\d{10}" maxLength={10} placeholder="10 digits" value={number} onChange={e => setNumber(e.target.value.replace(/\D/g, ''))} /></label>
        <label>Account name<input required minLength={3} maxLength={120} placeholder="As shown by your bank" value={name} onChange={e => setName(e.target.value)} /><small>Must be your name or your registered business name.</small></label>
        <div><button className={base.primary} disabled={busy}>{busy ? 'Saving…' : 'Save bank account'}</button>{editing && <button type="button" className={base.secondary} onClick={() => setEditing(false)}>Cancel</button>}</div>
      </form>}
    </div>
  </section>;
}
