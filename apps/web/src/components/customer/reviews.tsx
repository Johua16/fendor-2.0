'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { getOrderReview, getProductReviews, getStoreReviews, OrderReviewState, PublicReview, ReviewPage, saveOrderReview } from '../../lib/client/reviews';
import styles from './reviews.module.css';

// Ratings and reviews: product page, store page and the customer's delivered order.
// Reviews come only from customers whose order Fendora delivered.

type Source = { kind: 'product' | 'store'; key: string };
const cache = new Map<string, Promise<ReviewPage>>();
function firstPage({ kind, key }: Source) {
  const id = `${kind}:${key}`;
  let pending = cache.get(id);
  if (!pending) {
    pending = kind === 'product' ? getProductReviews(key) : getStoreReviews(key);
    pending.catch(() => cache.delete(id));
    cache.set(id, pending);
  }
  return pending;
}
function useReviewPage(source: Source) {
  const [page, setPage] = useState<ReviewPage | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setPage(null); setFailed(false);
    firstPage(source).then((p) => { if (live) setPage(p); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [source.kind, source.key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { page, setPage, failed };
}

export function Stars({ value, size = 16, label }: { value: number; size?: number; label?: string }) {
  const rounded = Math.round(value * 2) / 2;
  return <span className={styles.stars} role="img" aria-label={label ?? `${value.toFixed(1)} out of 5 stars`} style={{ fontSize: size }}>
    {[1, 2, 3, 4, 5].map((n) => <span key={n} aria-hidden="true" className={rounded >= n ? styles.full : rounded >= n - 0.5 ? styles.half : styles.empty}>★</span>)}
  </span>;
}

/** Compact "★★★★☆ 4.3 (12 reviews)" line that links to the reviews section. Hidden until there is a review. */
export function RatingLine({ kind, id, href = '#reviews' }: { kind: 'product' | 'store'; id: string; href?: string }) {
  const { page } = useReviewPage({ kind, key: id });
  if (!page || !page.summary.count || page.summary.average === null) return null;
  const { average, count } = page.summary;
  return <a className={styles.ratingLine} href={href}><Stars value={average} size={15} /><b>{average.toFixed(1)}</b><span>({count} review{count === 1 ? '' : 's'})</span></a>;
}

function when(iso: string) { return new Date(iso).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' }); }

function ReviewList({ reviews, showProduct }: { reviews: PublicReview[]; showProduct?: boolean }) {
  return <ul className={styles.list}>{reviews.map((r) => <li key={r.id} className={styles.review}>
    <div className={styles.reviewHead}><Stars value={r.rating} size={14} label={`${r.rating} out of 5 stars`} /><b>{r.author}</b><span className={styles.verified}>Verified purchase</span></div>
    {showProduct && r.product && <Link className={styles.productLink} href={`/product/${r.product.id}`}>{r.product.title}</Link>}
    {r.body ? <p>{r.body}</p> : <p className={styles.muted}>Rated without a comment.</p>}
    <small>{when(r.createdAt)}{r.edited ? ' · edited' : ''}</small>
  </li>)}</ul>;
}

/** Full reviews section for a product page or a store page. */
export function ReviewsSection({ kind, id, title }: { kind: 'product' | 'store'; id: string; title?: string }) {
  const { page, setPage, failed } = useReviewPage({ kind, key: id });
  const [loadingMore, setLoadingMore] = useState(false);
  async function more() {
    if (!page?.nextCursor) return;
    setLoadingMore(true);
    try {
      const next = kind === 'product' ? await getProductReviews(id, page.nextCursor) : await getStoreReviews(id, page.nextCursor);
      setPage({ ...page, reviews: [...page.reviews, ...next.reviews], nextCursor: next.nextCursor });
    } catch { /* keep what is shown */ } finally { setLoadingMore(false); }
  }
  const heading = title ?? (kind === 'product' ? 'Customer reviews' : 'What customers say');
  if (failed) return null;
  return <section id="reviews" className={styles.section} aria-labelledby={`reviews-${kind}`}>
    <div className={styles.sectionHead}><div><p className={styles.kicker}>VERIFIED BUYERS ONLY</p><h2 id={`reviews-${kind}`}>{heading}</h2></div></div>
    {!page ? <p className={styles.muted} aria-live="polite">Loading reviews…</p> : !page.summary.count ? <div className={styles.emptyState}>
      <Stars value={0} size={22} label="No ratings yet" />
      <p><b>No reviews yet.</b> Only customers whose order Fendora has delivered can leave a review, so every rating here comes from a real purchase.</p>
    </div> : <div className={styles.layout}>
      <div className={styles.summary}>
        <strong>{page.summary.average?.toFixed(1)}</strong>
        <Stars value={page.summary.average ?? 0} size={20} />
        <span>{page.summary.count} review{page.summary.count === 1 ? '' : 's'}</span>
        <ol className={styles.bars} aria-label="Rating breakdown">{(['5', '4', '3', '2', '1'] as const).map((n) => {
          const count = page.summary.breakdown[n], pct = page.summary.count ? Math.round((count / page.summary.count) * 100) : 0;
          return <li key={n}><span>{n} ★</span><i><em style={{ width: `${pct}%` }} /></i><small>{count}</small></li>;
        })}</ol>
      </div>
      <div>
        <ReviewList reviews={page.reviews} showProduct={kind === 'store'} />
        {page.nextCursor && <button className={styles.more} disabled={loadingMore} onClick={more}>{loadingMore ? 'Loading…' : 'Show more reviews'}</button>}
      </div>
    </div>}
  </section>;
}

function StarInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const words = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];
  return <fieldset className={styles.starInput}><legend>Your rating</legend>
    {[1, 2, 3, 4, 5].map((n) => <label key={n} className={value >= n ? styles.on : ''}>
      <input type="radio" name="rating" value={n} checked={value === n} onChange={() => onChange(n)} />
      <span aria-hidden="true">★</span><span className={styles.srOnly}>{n} star{n === 1 ? '' : 's'}, {words[n]}</span>
    </label>)}
    <small>{value ? words[value] : 'Tap a star'}</small>
  </fieldset>;
}

/** On a delivered order: rate the gift, or see and edit the rating already given. */
export function OrderReviewCard({ orderId }: { orderId: string }) {
  const [state, setState] = useState<OrderReviewState | null>(null);
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState('');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    getOrderReview(orderId, controller.signal).then((s) => { setState(s); setRating(s.review?.rating ?? 0); setBody(s.review?.body ?? ''); setEditing(!s.review); }).catch(() => {});
    return () => controller.abort();
  }, [orderId]);
  if (!state?.eligible) return null;
  const review = state.review;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!rating) { setMessage('Choose a star rating first.'); return; }
    setSaving(true); setMessage('');
    try {
      const saved = await saveOrderReview(orderId, { rating, body, version: review?.version ?? 0 });
      setState({ ...state!, review: saved.review }); setEditing(false);
      cache.delete(`product:${state!.product.id}`);
      setMessage(review ? 'Your review has been updated.' : 'Thank you! Your review is now live on the product page.');
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Fendora could not save your review.'); } finally { setSaving(false); }
  }
  return <section className={styles.orderCard} aria-labelledby="rate-order">
    <h2 id="rate-order">{review ? 'Your review' : 'How was your gift?'}</h2>
    {review?.status === 'removed' ? <p className={styles.muted}>Fendora took this review down because it did not meet our review guidelines. <Link href="/support">Contact support</Link> if you think this is a mistake.</p>
      : review && !editing ? <>
        <div className={styles.reviewHead}><Stars value={review.rating} size={18} label={`You rated ${review.rating} out of 5`} /></div>
        {review.body && <p>{review.body}</p>}
        <div className={styles.actions}><button type="button" className={styles.secondary} onClick={() => setEditing(true)}>Edit review</button><Link href={`/product/${state.product.id}#reviews`}>See it on the product page</Link></div>
      </> : <form onSubmit={submit}>
        <p className={styles.muted}>Rate {state.product.title}. Your first name and last initial appear with your review; your contact details never do.</p>
        <StarInput value={rating} onChange={setRating} />
        <label className={styles.field}>Tell other customers about it (optional)<textarea value={body} maxLength={1000} rows={4} onChange={(e) => setBody(e.target.value)} placeholder="Was it as described? Did the recipient love it?" /><small>{body.length}/1000</small></label>
        <div className={styles.actions}><button className={styles.primary} disabled={saving}>{saving ? 'Saving…' : review ? 'Save changes' : 'Post review'}</button>{review && <button type="button" className={styles.secondary} onClick={() => { setEditing(false); setRating(review.rating); setBody(review.body); }}>Cancel</button>}</div>
      </form>}
    {message && <p className={styles.notice} role="status">{message}</p>}
  </section>;
}
