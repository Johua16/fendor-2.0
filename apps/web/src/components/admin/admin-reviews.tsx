'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AdminReview, listAdminReviews, moderateReview } from '../../lib/client/reviews';
import { storeHref } from '../../lib/store-slug';
import { Stars } from '../customer/reviews';
import { Icon } from '../ui/icon';
import styles from './admin-dashboard.module.css';

// Review moderation: customers who received their order write reviews; Fendora can take one down
// (hidden, never deleted) and restore it. Every action needs a note and is recorded in the audit log.
export function AdminReviews() {
  const [status, setStatus] = useState<'published' | 'removed'>('published');
  const [items, setItems] = useState<AdminReview[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState('');
  const [notice, setNotice] = useState('');
  const load = (next = status) => { setLoading(true); return listAdminReviews(next).then((r) => { setItems(r.reviews); setCursor(r.nextCursor); }).catch((e: unknown) => setNotice(e instanceof Error ? e.message : 'Could not load reviews.')).finally(() => setLoading(false)); };
  useEffect(() => { void load(status); }, [status]); // eslint-disable-line react-hooks/exhaustive-deps
  async function more() { if (!cursor) return; try { const r = await listAdminReviews(status, cursor); setItems((x) => [...x, ...r.reviews]); setCursor(r.nextCursor); } catch (e) { setNotice(e instanceof Error ? e.message : 'Could not load more reviews.'); } }
  async function act(review: AdminReview, action: 'remove' | 'restore') {
    if (note.trim().length < 5) { setNotice('Write a short note first (why you are taking it down or restoring it). It is kept in the audit log.'); return; }
    try { await moderateReview(review.id, action, review.version, note.trim()); setNote(''); setNotice(action === 'remove' ? 'Review taken down. It no longer shows on the product or store page.' : 'Review restored and visible again.'); await load(); }
    catch (e) { setNotice(e instanceof Error ? e.message : 'Could not update the review.'); }
  }
  return <>
    <div className={styles.heading}><small>MARKETPLACE TRUST</small><h1>Ratings &amp; reviews</h1><p>Only customers whose order was delivered can review it. Take down anything abusive, off-topic or containing personal details; it is hidden, not deleted, and you can restore it.</p></div>
    <label className={styles.review}>Moderation note<textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why you are taking this review down or restoring it…" /></label>
    {notice && <div className={styles.notice}>{notice}</div>}
    <div className={styles.filterChips} role="group" aria-label="Filter reviews">
      {(['published', 'removed'] as const).map((s) => <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)}>{s === 'published' ? 'Live' : 'Taken down'}</button>)}
    </div>
    <section className={styles.panel}><h2>{status === 'published' ? 'Live reviews' : 'Taken-down reviews'}</h2>
      {loading ? <p>Loading reviews…</p> : items.map((r) => <div className={styles.upload} key={r.id}>
        <span>
          <b><Stars value={r.rating} size={14} label={`${r.rating} out of 5`} /> {r.author} on <Link href={`/product/${r.product?.id}`} target="_blank">{r.product?.title}</Link></b>
          <small>{r.vendor.name} · order {r.orderId.slice(0, 8).toUpperCase()} · {new Date(r.createdAt).toLocaleString('en-NG')}{r.edited ? ' · edited' : ''}</small>
          {r.body && <small style={{ whiteSpace: 'pre-line' }}>“{r.body}”</small>}
          {r.moderationNote && <small>Note: {r.moderationNote}</small>}
        </span>
        <div><Link href={storeHref(r.vendor.storeSlug)} target="_blank">Store</Link>{r.status === 'published' ? <button className={styles.reject} onClick={() => act(r, 'remove')}>Take down</button> : <button onClick={() => act(r, 'restore')}>Restore</button>}</div>
      </div>)}
      {!loading && !items.length && <div className={styles.empty}><Icon name="message-circle" size={28} /><p>{status === 'published' ? 'No customer reviews yet.' : 'No reviews have been taken down.'}</p></div>}
      {cursor && <button type="button" onClick={more}>Show more</button>}
    </section>
  </>;
}
