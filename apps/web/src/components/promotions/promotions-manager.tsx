'use client';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { createFlashSale, createPromoCode, listPromotions, Promotions, PromoCode, PromoScope, FlashSale, setPromoCodeActive, stopFlashSale } from '../../lib/client/marketplace';
import { useLiveRefresh } from '../../lib/client/live';
import { Icon } from '../ui/icon';
import styles from './promotions-manager.module.css';

const naira = (kobo: number) => `₦${Math.round(kobo / 100).toLocaleString('en-NG')}`;
const when = (iso: string) => new Date(iso).toLocaleString('en-NG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
// <input type="datetime-local"> wants local time without a zone.
const local = (ms: number) => { const d = new Date(ms); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const toIso = (value: FormDataEntryValue | null) => value ? new Date(String(value)).toISOString() : undefined;

function saleStatus(sale: FlashSale, now: number) {
  if (sale.stoppedAt) return ['Stopped', 'off'] as const;
  if (new Date(sale.endsAt).getTime() <= now) return ['Ended', 'off'] as const;
  if (new Date(sale.startsAt).getTime() > now) return ['Scheduled', 'soon'] as const;
  return ['Live', 'live'] as const;
}
function codeStatus(code: PromoCode, now: number) {
  if (code.endsAt && new Date(code.endsAt).getTime() <= now) return ['Expired', 'off'] as const;
  if (!code.active) return ['Paused', 'off'] as const;
  if (new Date(code.startsAt).getTime() > now) return ['Scheduled', 'soon'] as const;
  if (code.maxRedemptions !== null && code.uses >= code.maxRedemptions) return ['Used up', 'off'] as const;
  return ['Active', 'live'] as const;
}

export function PromotionsManager({ scope }: { scope: PromoScope }) {
  const [data, setData] = useState<Promotions | null>(null), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string[]>([]), [filter, setFilter] = useState(''), [kind, setKind] = useState<'percent' | 'fixed'>('percent');
  const load = async (silent = false) => { try { setData(await listPromotions(scope)); } catch (e) { if (!silent) setNotice(e instanceof Error ? e.message : 'Could not load promotions.'); } };
  useEffect(() => { void load(); }, [scope]);
  useLiveRefresh(() => load(true));
  const now = data ? Date.now() : 0;
  const products = useMemo(() => (data?.products ?? []).filter(p => !filter || `${p.title} ${p.vendorName ?? ''}`.toLowerCase().includes(filter.toLowerCase())), [data, filter]);
  const who = scope === 'vendor' ? 'your store pays for the discount' : 'Fendora pays for the discount';

  async function run(action: () => Promise<unknown>, done: string, form?: HTMLFormElement) {
    setBusy(true); setNotice('');
    try { await action(); setNotice(done); form?.reset(); await load(true); return true; }
    catch (e) { setNotice(e instanceof Error ? e.message : 'Something went wrong. Please try again.'); return false; }
    finally { setBusy(false); }
  }
  async function addSale(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget, f = new FormData(form);
    if (!picked.length) { setNotice('Choose at least one product for the sale.'); return; }
    const ok = await run(() => createFlashSale(scope, { title: String(f.get('title') ?? ''), percentOff: Number(f.get('percent')), startsAt: toIso(f.get('starts'))!, endsAt: toIso(f.get('ends'))!, productIds: picked }), 'Flash sale saved. Customers see the sale price while it runs.', form);
    if (ok) setPicked([]);
  }
  async function addCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget, f = new FormData(form);
    const value = Number(f.get('value')), min = Number(f.get('min') || 0), limit = f.get('limit') ? Number(f.get('limit')) : null;
    await run(() => createPromoCode(scope, { code: String(f.get('code') ?? ''), kind, value: kind === 'percent' ? value : Math.round(value * 100), minSubtotalKobo: Math.round(min * 100), maxRedemptions: limit, startsAt: toIso(f.get('starts')), endsAt: toIso(f.get('ends')) ?? null }), 'Promo code created. Share it with customers to use at checkout.', form);
  }

  if (!data) return <div className={styles.loading}>{notice || 'Loading promotions…'}</div>;
  return <div className={styles.page}>
    <div className={styles.heading}><small>{scope === 'vendor' ? 'GROW YOUR SALES' : 'FENDORA PROMOTIONS'}</small><h1>Promo codes and flash sales</h1>
      <p>{scope === 'vendor' ? 'Run time-limited sales and discount codes on your own products. ' : 'Run Fendora-wide sales and codes on any product, and pause any vendor code if needed. '}For these, {who}. Prices are worked out by Fendora at checkout, and a customer always pays the exact total they accepted.</p></div>
    {notice && <p className={styles.notice} role="status">{notice}</p>}
    <div className={styles.grid}>
      <section className={styles.card}>
        <h2><Icon name="clock" /> New flash sale</h2>
        <p className={styles.hint}>A percentage off chosen products between two times. The sale price shows with the regular price crossed out, and customers who request during the sale keep that price.</p>
        <form className={styles.form} onSubmit={addSale}>
          <label>Sale name<input name="title" required minLength={2} maxLength={60} placeholder="e.g. Valentine’s weekend" /></label>
          <div className={styles.row}>
            <label>Percent off<input name="percent" type="number" min={1} max={90} required defaultValue={10} /></label>
            <label>Starts<input name="starts" type="datetime-local" required defaultValue={local(Date.now())} /></label>
            <label>Ends<input name="ends" type="datetime-local" required defaultValue={local(Date.now() + 86400000)} /></label>
          </div>
          <fieldset className={styles.products}><legend>Products ({picked.length} chosen)</legend>
            {data.products.length > 8 && <input className={styles.filter} value={filter} onChange={e => setFilter(e.target.value)} placeholder="Find a product" aria-label="Find a product" />}
            {data.products.length === 0 ? <p className={styles.hint}>{scope === 'vendor' ? 'Publish a product first.' : 'No live products yet.'}</p> : <div className={styles.list}>{products.map(p => <label key={p.id} className={styles.check}><input type="checkbox" checked={picked.includes(p.id)} onChange={e => setPicked(v => e.target.checked ? [...v, p.id] : v.filter(x => x !== p.id))} /><span>{p.title}{scope === 'admin' && p.vendorName && <small> · {p.vendorName}</small>}</span><b>{naira(Number(p.priceKobo))}</b></label>)}</div>}
          </fieldset>
          <button className={styles.primary} disabled={busy}>{busy ? 'Saving…' : 'Start flash sale'}</button>
        </form>
      </section>
      <section className={styles.card}>
        <h2><Icon name="tag" /> New promo code</h2>
        <p className={styles.hint}>Customers type the code when they calculate their total. It takes money off the product price only, not packaging or delivery. Each customer can use a code once.{scope === 'vendor' ? ' Your codes only work on your products.' : ' Fendora codes work on every vendor’s products.'}</p>
        <form className={styles.form} onSubmit={addCode}>
          <label>Code<input name="code" required pattern="[A-Za-z0-9]{3,20}" maxLength={20} placeholder="e.g. GIFT10" className={styles.code} /><small>3 to 20 letters or numbers.</small></label>
          <div className={styles.row}>
            <label>Discount type<select value={kind} onChange={e => setKind(e.target.value as 'percent' | 'fixed')}><option value="percent">Percent off</option><option value="fixed">Naira off</option></select></label>
            <label>{kind === 'percent' ? 'Percent off' : 'Naira off (₦)'}<input key={kind} name="value" type="number" required min={1} max={kind === 'percent' ? 90 : undefined} step={1} defaultValue={kind === 'percent' ? 10 : 1000} /></label>
          </div>
          <div className={styles.row}>
            <label>Minimum spend (₦)<input name="min" type="number" min={0} step={1} placeholder="None" /></label>
            <label>Total uses<input name="limit" type="number" min={1} step={1} placeholder="No limit" /></label>
          </div>
          <div className={styles.row}>
            <label>Starts<input name="starts" type="datetime-local" defaultValue={local(Date.now())} /></label>
            <label>Ends (optional)<input name="ends" type="datetime-local" /></label>
          </div>
          <button className={styles.primary} disabled={busy}>{busy ? 'Saving…' : 'Create code'}</button>
        </form>
      </section>
    </div>
    <section className={styles.card}>
      <h2>Flash sales</h2>
      {data.flashSales.length === 0 ? <p className={styles.hint}>No flash sales yet.</p> : <div className={styles.table}>{data.flashSales.map(sale => { const [label, tone] = saleStatus(sale, now); return <article key={sale.id}>
        <div><b>{sale.title}</b><span className={styles.pill} data-tone={tone}>{label}</span>{scope === 'admin' && <small className={styles.owner}>{sale.fendoraRun ? 'Fendora' : sale.vendorName ?? 'Vendor'}</small>}</div>
        <p>{sale.percentOff}% off · {when(sale.startsAt)} to {when(sale.endsAt)}</p>
        <p className={styles.hint}>{sale.products.map(p => p.title).join(', ')}</p>
        {tone !== 'off' && (scope === 'admin' || !sale.fendoraRun) && <button className={styles.secondary} disabled={busy} onClick={() => run(() => stopFlashSale(scope, sale.id), 'Flash sale stopped. Regular prices are back.')}>Stop sale</button>}
      </article>; })}</div>}
    </section>
    <section className={styles.card}>
      <h2>Promo codes</h2>
      {data.promoCodes.length === 0 ? <p className={styles.hint}>No promo codes yet.</p> : <div className={styles.table}>{data.promoCodes.map(code => { const [label, tone] = codeStatus(code, now); return <article key={code.id}>
        <div><b className={styles.code}>{code.code}</b><span className={styles.pill} data-tone={tone}>{label}</span>{scope === 'admin' && <small className={styles.owner}>{code.fendoraRun ? 'Fendora' : code.vendorName ?? 'Vendor'}</small>}</div>
        <p>{code.kind === 'percent' ? `${code.value}% off` : `${naira(Number(code.value))} off`}{Number(code.minSubtotalKobo) > 0 ? ` · min spend ${naira(Number(code.minSubtotalKobo))}` : ''}{code.maxRedemptions ? ` · ${code.maxRedemptions} uses` : ''}{code.endsAt ? ` · until ${when(code.endsAt)}` : ''}</p>
        <p className={styles.hint}>{code.uses} in use or paid · {code.paidUses} paid orders · {naira(Number(code.paidDiscountKobo))} discount given</p>
        {label !== 'Expired' && <button className={styles.secondary} disabled={busy} onClick={() => run(() => setPromoCodeActive(scope, code.id, !code.active), code.active ? `${code.code} paused.` : `${code.code} is active again.`)}>{code.active ? 'Pause code' : 'Resume code'}</button>}
      </article>; })}</div>}
    </section>
  </div>;
}
