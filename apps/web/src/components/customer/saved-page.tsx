'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { addCartItem } from '../../lib/client/cart';
import type { SavedItem } from '../../lib/client/saved';
import { useWishlist } from '../../lib/client/use-wishlist';
import { entryToSavedItem } from '../../lib/client/wishlist';
import { CustomerHeader } from './customer-orders';
import { ProductArt } from './home-page';
import { Icon } from '../ui/icon';
import home from './home-page.module.css';
import styles from './saved-page.module.css';

const money = (value: number) => `₦${Math.round(value / 100).toLocaleString('en-NG')}`;

type Card = { key: string; productId: string; item: SavedItem | null; soldOut: boolean };

export function SavedPage() {
  const wishlist = useWishlist();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const account = wishlist.mode === 'account';
  const cards: Card[] = account
    ? wishlist.entries.map((entry) => ({ key: entry.productId, productId: entry.productId, item: entryToSavedItem(entry), soldOut: entry.product?.availability === 'out_of_stock' }))
    : wishlist.device.map((item) => ({ key: item.id, productId: item.productId ?? '', item, soldOut: false }));

  async function run(key: string, action: () => Promise<unknown>) {
    setBusy(key);
    try { await action(); } catch (error) { setNotice(error instanceof Error ? error.message : 'Fendora could not update your wishlist.'); } finally { setBusy(''); }
  }
  async function remove(card: Card) {
    await run(card.key, () => wishlist.remove(card.productId));
  }
  async function alert(card: Card) {
    await run(card.key, async () => {
      const result = await wishlist.toggleAlert(card.productId);
      if (result === 'sign-in') { window.location.href = '/login?next=/saved'; return; }
      setNotice(result ? `We will email you when ${card.item?.name ?? 'this product'} is back in stock.` : 'Back-in-stock alert turned off.');
    });
  }

  return <div className={home.page}><CustomerHeader />{notice && <button className={home.toast} onClick={() => setNotice('')}>{notice}<span>×</span></button>}<main className={`${home.shell} ${styles.main}`}>
    <div className={styles.head}><div><p className={home.kicker}>YOUR WISHLIST</p><h1>Products you want to revisit</h1><p>{account ? 'Your wishlist is saved to your Fendora account, so it follows you on every device. Turn on a back-in-stock alert for anything sold out.' : 'Keep a shortlist on this device, then add a product to your cart when you are ready to request availability.'}</p></div><Link href="/shop">Browse marketplace</Link></div>
    {wishlist.error && <p className={styles.deviceNote} role="alert">{wishlist.error}</p>}
    {!wishlist.ready ? <section className={styles.empty}>Loading your wishlist…</section> : cards.length === 0 ? <section className={styles.empty}><span><Icon name="heart" size={32}/></span><h2>Nothing saved yet</h2><p>Tap the heart on any product to keep it here. It’s an easy way to plan birthdays, anniversaries and thank-yous ahead of time.</p><Link href="/shop">Find a gift</Link></section> : <div className={styles.grid}>{cards.map((card) => {
      const item = card.item;
      if (!item) return <article key={card.key} className={styles.gone}><div className={styles.visual}><span>No longer listed</span></div><small>UNAVAILABLE</small><h2>This listing is no longer on Fendora</h2><p>The vendor paused or removed it. It comes back here if it returns.</p><div><button disabled={busy === card.key} onClick={() => remove(card)}>Remove</button></div></article>;
      return <article key={card.key} className={styles.linked}><div className={styles.visual}>{item.imagePath ? <Image src={item.imagePath} fill sizes="280px" alt="" /> : <ProductArt type={item.art} tint={item.tint} />}</div><small>{card.soldOut ? 'SOLD OUT RIGHT NOW' : 'APPROVED LISTING'}</small><h2><Link className={styles.cardLink} href={`/product/${item.productId}`}>{item.name}</Link></h2><p>{item.vendor}</p><strong>{money(item.priceKobo)}</strong><div>{card.soldOut
        ? <button disabled={busy === card.key} aria-pressed={wishlist.hasAlert(card.productId)} onClick={() => alert(card)}>{wishlist.hasAlert(card.productId) ? 'Alert on · turn off' : 'Notify me when back'}</button>
        : <button onClick={() => { addCartItem(item); setNotice(`Added to your cart: ${item.name}`); }}>Add to cart</button>}<button disabled={busy === card.key} onClick={() => remove(card)}>Remove</button></div></article>;
    })}</div>}
    <p className={styles.deviceNote}>{account ? 'Back-in-stock alerts arrive by email and in your Fendora notifications. The vendor still confirms stock before you pay.' : <>Saved on this browser only. <Link href="/login?next=/saved">Sign in</Link> to keep your wishlist on every device and get back-in-stock alerts.</>}</p>
  </main></div>;
}
