'use client';
import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { adminPlansView, cancelPlanPeriod, grantPlan, longDate, naira, PlansError, savePlan, type AdminPlansView, type Plan } from '../../lib/client/plans';
import styles from './logistics-centre.module.css';
import own from './plans-manager.module.css';

// Admin plan manager: prices and perks, free grants (for example founding vendors), active periods
// and plan payments. Vendors can only pay once VENDOR_PLAN_CHECKOUT_ENABLED is on (founder approval).
const message = (e: unknown, fallback: string) => e instanceof PlansError || e instanceof Error ? e.message : fallback;

export function PlansManager() {
  const [view, setView] = useState<AdminPlansView | null>(null), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const load = useCallback(async () => { try { setView(await adminPlansView()); setError(''); } catch (e) { setError(message(e, 'Could not load plans.')); } }, []);
  useEffect(() => { void load(); }, [load]);
  return <main className={styles.page}>
    <Link className={styles.back} href="/admin">← Admin dashboard</Link>
    <header className={styles.head}><small>FENDORA PLANS</small><h1>Vendor Premium plans</h1><p>Optional paid plans for vendors. Plans add tools and labelled visibility only: they never give the verified tick, skip stock confirmation or change customer payments.</p></header>
    {error && <div className={styles.error} role="alert">{error}</div>}
    {notice && <div className={styles.notice} role="status">{notice}</div>}
    {!view ? <p className={styles.empty}>Loading…</p> : !view.enabled
      ? <div className={styles.callout}><b>Plans are switched off</b><p>Apply migration 034, then set <code>VENDOR_PLANS_ENABLED=true</code> to set prices and grant plans here. Vendors can pay only after <code>VENDOR_PLAN_CHECKOUT_ENABLED=true</code> is also set with the founder&apos;s approval.</p></div>
      : <>
        <div className={styles.callout}><b>{view.checkout ? 'Vendors can buy plans now' : 'Vendors cannot buy plans yet'}</b><p>{view.checkout ? 'The Plans page is in every vendor’s menu and payments go through Paystack.' : 'You can set prices and grant plans. The vendor Plans page stays hidden until VENDOR_PLAN_CHECKOUT_ENABLED=true (founder approval).'}</p></div>
        <section className={own.plans}>{view.plans.map(plan => <PlanEditor key={`${plan.code}-${plan.version}`} plan={plan} onSaved={(text) => { setNotice(text); void load(); }} />)}</section>
        <Grant view={view} onDone={(text) => { setNotice(text); void load(); }} />
        <section className={styles.panel}><div className={styles.panelHead}><h2>Active and upcoming periods</h2></div>
          {view.periods.length ? <ul className={own.list}>{view.periods.map(p => <Period key={p.id} period={p} onDone={(text) => { setNotice(text); void load(); }} />)}</ul> : <p className={styles.empty}>No vendor is on a paid plan.</p>}
        </section>
        <section className={styles.panel}><div className={styles.panelHead}><h2>Plan payments</h2></div>
          {view.payments.length ? <ul className={own.list}>{view.payments.map(p => <li key={p.id}><b>{p.vendor}</b><span>{p.plan} · {p.months} month{p.months === 1 ? '' : 's'} · {naira(p.amountKobo)}</span><span>{p.reference}</span><em data-status={p.status}>{p.status}</em></li>)}</ul> : <p className={styles.empty}>No plan payments yet.</p>}
        </section>
      </>}
  </main>;
}

function PlanEditor({ plan, onSaved }: { plan: Plan; onSaved: (text: string) => void }) {
  const [name, setName] = useState(plan.name), [summary, setSummary] = useState(plan.summary), [monthly, setMonthly] = useState(String(Number(plan.monthlyKobo) / 100)), [yearly, setYearly] = useState(String(Number(plan.yearlyKobo) / 100));
  const [perks, setPerks] = useState(plan.perks.join('\n')), [active, setActive] = useState(plan.active), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const free = plan.code === 'standard';
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      await savePlan(plan.code, { version: plan.version, name, summary, perks: perks.split('\n').map(p => p.trim()).filter(Boolean), monthlyKobo: Math.round(Number(monthly) * 100), yearlyKobo: Math.round(Number(yearly) * 100), active });
      onSaved(`${name} saved.`);
    } catch (e) { setError(message(e, 'Could not save this plan.')); setBusy(false); }
  }
  return <form className={own.plan} onSubmit={submit}>
    <header><small>{plan.code.toUpperCase()}</small>{!plan.active && <em>Hidden</em>}</header>
    <label>Name<input value={name} maxLength={40} onChange={e => setName(e.target.value)} /></label>
    <label>One-line summary<input value={summary} maxLength={160} onChange={e => setSummary(e.target.value)} /></label>
    {!free && <div className={own.prices}><label>Monthly (₦)<input inputMode="numeric" value={monthly} onChange={e => setMonthly(e.target.value.replace(/[^0-9]/g, ''))} /></label><label>Yearly (₦)<input inputMode="numeric" value={yearly} onChange={e => setYearly(e.target.value.replace(/[^0-9]/g, ''))} /></label></div>}
    {!free && Number(monthly) > 0 && <p className={styles.hint}>3 months: {naira(Number(monthly) * 300)}. Yearly saves {naira(Math.max(0, Number(monthly) * 1200 - Number(yearly) * 100))}.</p>}
    <label>Perks shown to vendors (one per line)<textarea rows={5} value={perks} onChange={e => setPerks(e.target.value)} /></label>
    {!free && <label className={own.check}><input type="checkbox" checked={active} onChange={e => setActive(e.target.checked)} /> Offer this plan to vendors</label>}
    {error && <p className={styles.error}>{error}</p>}
    <button className={styles.primary} disabled={busy}>{busy ? 'Saving…' : 'Save plan'}</button>
  </form>;
}

function Grant({ view, onDone }: { view: Extract<AdminPlansView, { enabled: true }>; onDone: (text: string) => void }) {
  const paid = view.plans.filter(p => p.code !== 'standard');
  const [vendorId, setVendorId] = useState(''), [planCode, setPlanCode] = useState(paid[0]?.code ?? ''), [months, setMonths] = useState(3), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try { const r = await grantPlan({ vendorId, planCode, months, note }); onDone(`Granted until ${longDate(r.endsAt)}.`); setNote(''); setVendorId(''); }
    catch (e) { setError(message(e, 'Could not grant this plan.')); }
    finally { setBusy(false); }
  }
  return <section className={styles.panel}><div className={styles.panelHead}><div><h2>Give a vendor a plan for free</h2><p className={styles.hint}>For founding vendors, partners or to make up for a problem. The reason is kept on record.</p></div></div>
    <form className={styles.inline} onSubmit={submit}>
      <label>Vendor<select required value={vendorId} onChange={e => setVendorId(e.target.value)}><option value="">Choose a vendor</option>{view.vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
      <label>Plan<select value={planCode} onChange={e => setPlanCode(e.target.value)}>{paid.map(p => <option key={p.code} value={p.code}>{p.name}</option>)}</select></label>
      <label>Length<select value={months} onChange={e => setMonths(Number(e.target.value))}><option value={1}>1 month</option><option value={3}>3 months</option><option value={12}>12 months</option></select></label>
      <label className={own.grow}>Reason<input required minLength={10} maxLength={500} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Founding vendor offer, Dec 2026" /></label>
      <button className={styles.primary} disabled={busy || !vendorId}>{busy ? 'Granting…' : 'Grant plan'}</button>
    </form>
    {error && <p className={styles.error}>{error}</p>}
  </section>;
}

function Period({ period, onDone }: { period: Extract<AdminPlansView, { enabled: true }>['periods'][number]; onDone: (text: string) => void }) {
  const [open, setOpen] = useState(false), [reason, setReason] = useState(''), [error, setError] = useState('');
  async function cancel(event: FormEvent) {
    event.preventDefault(); setError('');
    try { await cancelPlanPeriod(period.id, reason); onDone(`${period.vendor}'s ${period.name} period was ended.`); }
    catch (e) { setError(message(e, 'Could not end this period.')); }
  }
  return <li>
    <b>{period.vendor}</b><span>{period.name} · {longDate(period.startsAt)} to {longDate(period.endsAt)}</span><span>{period.source === 'admin_grant' ? `Granted: ${period.note}` : 'Paid'}</span>
    {open ? <form className={styles.inline} onSubmit={cancel}><input required minLength={10} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} placeholder="Why end this period?" /><button className={styles.secondary}>End period</button>{error && <span className={styles.error}>{error}</span>}</form>
      : <button type="button" className={styles.link} onClick={() => setOpen(true)}>End early</button>}
  </li>;
}
