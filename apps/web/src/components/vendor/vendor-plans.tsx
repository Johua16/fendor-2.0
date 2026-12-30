'use client';
import { useEffect, useState } from 'react';
import { longDate, naira, periodPrice, PlansError, startPlanCheckout, vendorPlansView, type Plan, type VendorPlansView } from '../../lib/client/plans';
import { Icon } from '../ui/icon';
import { VerifiedSeal } from '../ui/verified-badge';
import styles from './vendor-plans.module.css';

const MONTHS: [number, string][] = [[1, '1 month'], [3, '3 months'], [12, '12 months']];
const OUTCOME: Record<string, string> = {
  succeeded: 'Payment confirmed. Your plan is active.',
  pending: 'Paystack is still confirming your payment. This page updates when it clears.',
  failed: 'The payment was not completed. You have not been charged for a plan.',
  review: 'We could not confirm that payment yet. Fendora will check it and let you know.',
};

/** Vendor Plans page. Only reachable once VENDOR_PLAN_CHECKOUT_ENABLED is on (founder approval). */
export function VendorPlans() {
  const [view, setView] = useState<VendorPlansView | null>(null), [error, setError] = useState(''), [months, setMonths] = useState(1), [busy, setBusy] = useState(''), [notice, setNotice] = useState('');
  const load = () => vendorPlansView().then(setView).catch(e => setError(e instanceof Error ? e.message : 'Plans could not be loaded.'));
  useEffect(() => {
    const outcome = new URLSearchParams(window.location.search).get('payment');
    if (outcome && OUTCOME[outcome]) setNotice(OUTCOME[outcome]);
    void load();
  }, []);
  async function buy(plan: Plan) {
    setBusy(plan.code); setError('');
    try { const { url } = await startPlanCheckout(plan.code, months); window.location.assign(url); }
    catch (e) { setError(e instanceof PlansError ? e.message : 'Checkout could not start.'); setBusy(''); }
  }
  if (error && !view) return <div className={styles.page}><p className={styles.error} role="alert">{error}</p></div>;
  if (!view) return <div className={styles.page}><p className={styles.loading}>Loading plans…</p></div>;
  if (!view.enabled) return <div className={styles.page}><div className={styles.head}><small>FENDORA PLANS</small><h1>Premium plans are coming</h1><p>Fendora will offer optional paid plans with extra tools and visibility. Your store keeps everything it has today.</p></div></div>;
  const current = view.current, paid = view.plans.filter(p => p.code !== 'standard');
  return <div className={styles.page}>
    <div className={styles.head}>
      <div><small>FENDORA PLANS</small><h1>Grow your store with Premium</h1><p>Pay ahead for 1, 3 or 12 months by card, bank transfer or USSD. Nothing renews automatically, and your verified tick never depends on a plan.</p></div>
      <div className={styles.periods} role="group" aria-label="How long to pay for">{MONTHS.map(([m, label]) => <button key={m} type="button" aria-pressed={months === m} onClick={() => setMonths(m)}>{label}{m === 12 && <em>2 months free</em>}</button>)}</div>
    </div>
    {notice && <p className={styles.notice} role="status">{notice}</p>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    <section className={styles.current} aria-label="Your plan">
      <VerifiedSeal size={28} />
      <div><b>You are on {current.planName}</b><span>{current.endsAt ? `Paid until ${longDate(current.endsAt)}. Pay again any time to add more months.` : 'Free, with everything Fendora vendors have today.'}</span></div>
    </section>
    <div className={styles.grid}>
      {view.plans.map(plan => {
        const price = periodPrice(plan, months), isCurrent = plan.code === current.plan, featured = plan.rank === Math.max(...paid.map(p => p.rank)) && paid.length > 1;
        return <article key={plan.code} className={`${styles.plan} ${featured ? styles.featured : ''} ${isCurrent ? styles.isCurrent : ''}`}>
          {featured && <span className={styles.ribbon}>Most visibility</span>}
          <h2>{plan.name}</h2><p className={styles.summary}>{plan.summary}</p>
          <p className={styles.price}>{plan.code === 'standard' ? <strong>Free</strong> : <><strong>{naira(price)}</strong><span>for {months === 1 ? '1 month' : `${months} months`}</span></>}</p>
          {plan.code !== 'standard' && months === 12 && <p className={styles.saving}>Same as {naira(Number(plan.yearlyKobo) / 12)} a month</p>}
          <ul>{plan.perks.map(perk => <li key={perk}><Icon name="check" size={15} />{perk}</li>)}</ul>
          {plan.code === 'standard' ? <p className={styles.included}>{isCurrent ? 'Your current plan' : 'Always included'}</p>
            : <button type="button" className={styles.buy} disabled={!!busy} onClick={() => buy(plan)}>{busy === plan.code ? 'Opening Paystack…' : isCurrent ? `Add ${months === 1 ? '1 month' : `${months} months`}` : `Choose ${plan.name}`}</button>}
        </article>;
      })}
    </div>
    {view.periods.length > 0 && <section className={styles.card}><h2>Your plan periods</h2><ul className={styles.list}>{view.periods.map(p => <li key={p.id}><b>{p.name}</b><span>{longDate(p.startsAt)} to {longDate(p.endsAt)}</span><em>{p.source === 'admin_grant' ? 'Gift from Fendora' : 'Paid'}</em></li>)}</ul></section>}
    {view.payments.length > 0 && <section className={styles.card}><h2>Recent plan payments</h2><ul className={styles.list}>{view.payments.map(p => <li key={p.id}><b>{p.name} · {p.months} month{p.months === 1 ? '' : 's'}</b><span>{naira(p.amountKobo)} · {longDate(p.createdAt)}</span><em data-status={p.status}>{p.status === 'succeeded' ? 'Paid' : p.status === 'pending' ? 'Waiting' : 'Not completed'}</em></li>)}</ul></section>}
    <p className={styles.fine}>Plan payments are separate from your sales and payouts. Paid placements are always labelled for customers. Questions? Contact Fendora support.</p>
  </div>;
}
