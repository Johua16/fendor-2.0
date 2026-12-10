'use client';
import Image from 'next/image';
import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { getStoreBranding, saveStoreBranding, uploadProductImage, type StoreBranding, type VendorProduct } from '../../lib/client/marketplace';
import { storeHref } from '../../lib/store-slug';
import { accentStyle } from '../customer/store-pages';
import { Icon } from '../ui/icon';
import styles from './store-customiser.module.css';

const naira = (kobo: number) => `₦${Math.round(kobo / 100).toLocaleString('en-NG')}`;
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w.replace(/[^a-z0-9]/gi, '').charAt(0).toUpperCase()).join('') || 'F';

// "Customise your store" (founder request, 2026-12-01): vendors brand their public store page.
export function StoreCustomiser({ name, slug, products }: { name: string; slug: string; products: VendorProduct[] }) {
  const [form, setForm] = useState<StoreBranding | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState<'' | 'logo' | 'banner' | 'save'>('');
  useEffect(() => { getStoreBranding().then(setForm).catch((e: unknown) => setNotice(e instanceof Error ? e.message : 'Could not load your store settings.')); }, []);
  const set = <K extends keyof StoreBranding>(key: K, value: StoreBranding[K]) => setForm((f) => f && { ...f, [key]: value });

  async function upload(kind: 'logo' | 'banner', file?: File) {
    if (!file) return;
    setBusy(kind); setNotice('');
    try { const r = await uploadProductImage(file); set(kind === 'logo' ? 'logoPath' : 'bannerPath', r.imagePath); setNotice(`${kind === 'logo' ? 'Logo' : 'Banner'} uploaded. Save to show it on your store.`); }
    catch (e) { setNotice(e instanceof Error ? e.message : 'The image could not be uploaded.'); }
    finally { setBusy(''); }
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    setBusy('save'); setNotice('');
    try { setForm(await saveStoreBranding(form)); setNotice('Saved. Your store page shows the changes now.'); }
    catch (e) { setNotice(e instanceof Error ? e.message : 'Could not save your store settings.'); }
    finally { setBusy(''); }
  }

  const live = products.filter((p) => p.status === 'approved').slice(0, 3);
  return <>
    <div className={styles.heading}>
      <div><small>STORE MANAGEMENT · BRANDING</small><h1>Customise your store</h1><p>Add your logo, a banner, a headline and a tagline, and choose your store colour. Customers see the changes as soon as you save.</p></div>
      <Link className={styles.view} href={storeHref(slug)} target="_blank" rel="noopener">View your store <Icon name="arrow-right" size={15} /></Link>
    </div>
    {notice && <div className={styles.notice} role="status">{notice}</div>}
    {!form ? <div className={styles.loading}>Loading your store settings…</div> : <div className={styles.layout}>
      <form className={styles.form} onSubmit={save}>
        <section>
          <h2>Logo and banner</h2>
          <div className={styles.images}>
            <label className={styles.drop}>
              <span className={styles.logoThumb}>{form.logoPath ? <Image src={form.logoPath} fill sizes="80px" alt="Your logo" unoptimized /> : initials(name)}</span>
              <b>{busy === 'logo' ? 'Uploading…' : form.logoPath ? 'Change logo' : 'Upload logo'}</b><small>Square image works best</small>
              <input type="file" accept="image/jpeg,image/png,image/webp" disabled={!!busy} onChange={(e) => upload('logo', e.target.files?.[0])} />
            </label>
            <label className={`${styles.drop} ${styles.bannerDrop}`}>
              <span className={styles.bannerThumb}>{form.bannerPath ? <Image src={form.bannerPath} fill sizes="320px" alt="Your banner" unoptimized /> : <Icon name="image" size={26} />}</span>
              <b>{busy === 'banner' ? 'Uploading…' : form.bannerPath ? 'Change banner' : 'Upload banner'}</b><small>Wide photo of your products, at least 1600 × 600</small>
              <input type="file" accept="image/jpeg,image/png,image/webp" disabled={!!busy} onChange={(e) => upload('banner', e.target.files?.[0])} />
            </label>
          </div>
          <div className={styles.removeRow}>
            {form.logoPath && <button type="button" onClick={() => set('logoPath', null)}>Remove logo</button>}
            {form.bannerPath && <button type="button" onClick={() => set('bannerPath', null)}>Remove banner</button>}
          </div>
        </section>
        <section>
          <h2>Headline and tagline</h2>
          <label>Headline<input maxLength={60} value={form.headline} onChange={(e) => set('headline', e.target.value)} placeholder="e.g. Cakes made for celebrations" /><small>{form.headline.length}/60 · shown large on your banner</small></label>
          <label>Tagline<input maxLength={120} value={form.tagline} onChange={(e) => set('tagline', e.target.value)} placeholder="e.g. Freshly baked in Abuja, delivered by Fendora" /><small>{form.tagline.length}/120 · keep it true: Fendora handles delivery and payment</small></label>
        </section>
        <section>
          <h2>Our story</h2>
          <p className={styles.hint}>A few warm lines about who you are, what you make and why customers love it. Shown on your store page under “Our story”.</p>
          <label>Your story<textarea rows={6} maxLength={600} value={form.story ?? ''} onChange={(e) => set('story', e.target.value)} placeholder="e.g. Mama’s Cakes started in my kitchen in Wuse in 2019. Every cake is baked to order with real butter, and we love making birthdays feel special." /><small>{(form.story ?? '').length}/600 · optional · leave a blank line between paragraphs</small></label>
        </section>
        <section>
          <h2>Store colour</h2>
          <p className={styles.hint}>Used for your buttons, badges and category filters. Leave it on Fendora colours, or pick any colour you like.</p>
          <div className={styles.colourRow}>
            <button type="button" className={styles.colourOption} aria-pressed={!form.accent} onClick={() => set('accent', null)}><span style={{ background: '#fd7a49' }} />Fendora colours</button>
            <label className={styles.colourOption} data-active={!!form.accent}><input type="color" value={form.accent ?? '#7c3aed'} onChange={(e) => set('accent', e.target.value.toLowerCase())} aria-label="Pick a store colour" /><span style={{ background: form.accent ?? 'conic-gradient(#f44, #fd4, #4d4, #4df, #44f, #f4f, #f44)' }} />{form.accent ? `Custom ${form.accent.toUpperCase()}` : 'Pick a custom colour'}</label>
          </div>
        </section>
        <section className={styles.auto}>
          <h2>Added automatically</h2>
          <p><Icon name="tag" size={15} /><span><b>Categories</b> come from your live products.</span></p>
          <p><Icon name="sparkles" size={15} /><span><b>New</b> shows on products for 14 days after you create them. <b>Bestseller</b> shows on your top products once each has 3 paid orders.</span></p>
          <p><Icon name="wallet" size={15} /><span><b>Sale prices</b>: add an original price when you edit a product, and it shows crossed out.</span></p>
          <p><Icon name="shield-check" size={15} /><span>Your contact details stay private. Customers order and get support through Fendora.</span></p>
        </section>
        <button className={styles.save} disabled={!!busy}>{busy === 'save' ? 'Saving…' : 'Save store'}</button>
      </form>

      <aside className={styles.preview} style={accentStyle(form.accent)} aria-label="Preview">
        <small className={styles.previewLabel}>PREVIEW</small>
        <div className={styles.pBanner} style={form.bannerPath ? undefined : { background: 'linear-gradient(120deg, #2a1b2e, #7a2e4f)' }}>
          {form.bannerPath && <Image src={form.bannerPath} fill sizes="420px" alt="" unoptimized />}
          <div><b>{form.headline || name}</b>{form.tagline && <span>{form.tagline}</span>}<i>Shop now</i></div>
        </div>
        <div className={styles.pIdentity}>
          <span className={styles.pLogo}>{form.logoPath ? <Image src={form.logoPath} fill sizes="56px" alt="" unoptimized /> : initials(name)}</span>
          <div><b>{name} <Icon name="shield-check" size={14} /></b><small>Verified by Fendora</small></div>
        </div>
        <div className={styles.pProducts}>
          {live.length ? live.map((p) => <div key={p.id}>
            <span>{p.imagePath ? <Image src={p.imagePath} fill sizes="120px" alt="" unoptimized /> : <Icon name="package" size={20} />}</span>
            <b>{p.title}</b>
            <em>{naira(p.priceKobo)}{p.compareAtKobo && p.compareAtKobo > p.priceKobo ? <s>{naira(p.compareAtKobo)}</s> : null}</em>
            <i>Add to cart</i>
          </div>) : <p>Publish a product to see it here.</p>}
        </div>
      </aside>
    </div>}
  </>;
}
