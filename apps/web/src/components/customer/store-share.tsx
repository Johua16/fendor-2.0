'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { storeHref } from '../../lib/store-slug';
import { Icon } from '../ui/icon';
import styles from './store-share.module.css';

const PUBLIC_ORIGIN = 'https://fendoraworld.com';

/** The public, shareable address of a store. Uses the live domain so links copied from previews still work. */
export function storeUrl(slug: string) {
  const origin = typeof window !== 'undefined' && /^https:\/\/(www\.)?fendoraworld\.com$/.test(window.location.origin) ? window.location.origin : PUBLIC_ORIGIN;
  return `${origin.replace('://www.', '://')}${storeHref(slug)}`;
}

/** Link, copy, share and QR code for a vendor storefront. Used in the vendor hub and on the public store page. */
export function StoreShare({ slug, name, audience }: { slug: string; name: string; audience: 'vendor' | 'customer' }) {
  const url = storeUrl(slug);
  const [svg, setSvg] = useState('');
  const [notice, setNotice] = useState('');
  const [canShare, setCanShare] = useState(false);

  useEffect(() => {
    setCanShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function');
    // Dark modules on white with a quiet zone: scans reliably in print and on screens in either theme.
    QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 2, color: { dark: '#19120f', light: '#ffffff' } })
      .then(setSvg).catch(() => setSvg(''));
  }, [url]);

  async function copy() {
    try { await navigator.clipboard.writeText(url); setNotice('Link copied'); }
    catch { setNotice('Copy failed. Press and hold the link to copy it.'); }
  }
  async function share() {
    try { await navigator.share({ title: `${name} on Fendora`, text: `Shop ${name} on Fendora`, url }); }
    catch { /* the person closed the share sheet */ }
  }
  async function download() {
    try {
      const png = await QRCode.toDataURL(url, { errorCorrectionLevel: 'M', margin: 3, width: 1024, color: { dark: '#19120f', light: '#ffffff' } });
      const a = document.createElement('a');
      a.href = png; a.download = `fendora-store-qr-${slug}.png`; a.click();
      setNotice('QR code saved');
    } catch { setNotice('Could not create the QR code image.'); }
  }
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`Shop ${name} on Fendora: ${url}`)}`;

  return <section className={styles.share} aria-label={`Share ${name}`}>
    <div className={styles.text}>
      <small>{audience === 'vendor' ? 'SHARE YOUR STORE' : 'SHARE THIS STORE'}</small>
      <h2>{audience === 'vendor' ? 'Your store link' : `Share ${name}`}</h2>
      <p>{audience === 'vendor' ? 'Put this link in your social media bio and posts, or print the QR code for your shop. Customers land straight on your Fendora store.' : 'Send this store to a friend, or scan the QR code on another phone.'}</p>
      <div className={styles.link}><span>{url.replace('https://', '')}</span><button type="button" onClick={copy}><Icon name="check" size={15}/> Copy link</button></div>
      <div className={styles.actions}>
        {canShare && <button type="button" onClick={share}>Share…</button>}
        <a href={whatsapp} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>
        <button type="button" onClick={download}>Download QR code</button>
      </div>
      {notice && <p className={styles.notice} role="status">{notice}</p>}
    </div>
    <figure className={styles.qr}>
      {svg ? <div role="img" aria-label={`QR code for ${url}`} dangerouslySetInnerHTML={{ __html: svg }} /> : <div className={styles.qrPlaceholder} aria-hidden="true" />}
      <figcaption>Scan to visit {name}</figcaption>
    </figure>
  </section>;
}
