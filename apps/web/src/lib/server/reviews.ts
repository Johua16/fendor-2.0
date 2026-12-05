import { randomUUID } from 'node:crypto';
import type { Database, Sql } from './database.ts';
import { fail } from './identity.ts';
import { uuid, actor, publicGate } from './catalogue.ts';
import { notify } from './notifications.ts';
import { storeSlug, storeSlugPrefix } from '../store-slug.ts';

// Ratings and reviews (founder request 2026-12-02).
// - Only the customer of a delivered, payment-verified order can review it, once per order (editable).
// - Public output shows the rating, the text, the date and a short author name ("Ada O."): never an email,
//   phone, address, order id or user id.
// - Fendora admins can take a review down and restore it; nothing is deleted and every action is audited.
export type ReviewSummary = { average: number | null; count: number; breakdown: Record<'1' | '2' | '3' | '4' | '5', number> };
export type PublicReview = { id: string; rating: number; body: string; author: string; createdAt: string; edited: boolean; product?: { id: string; title: string } };
type ReviewRow = { id: string; rating: number; body: string; full_name: string | null; created_at: Date | string; updated_at: Date | string; product_id?: string; title?: string };

const MAX_BODY = 1000;
const emptySummary = (): ReviewSummary => ({ average: null, count: 0, breakdown: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 } });
const iso = (value: Date | string) => new Date(value).toISOString();

/** "Adaeze Okafor" -> "Adaeze O."; blank names become "Fendora customer". */
export function authorName(fullName: string | null | undefined) {
  const parts = (fullName ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Fendora customer';
  const first = parts[0].slice(0, 40);
  return parts.length > 1 ? `${first} ${[...parts[parts.length - 1]][0].toUpperCase()}.` : first;
}
function cleanBody(value: unknown) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') fail(400, 'INVALID_INPUT', 'Check your review.');
  // Plain text only; keep line breaks, drop other control characters.
  const clean = value.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (clean.length > MAX_BODY) fail(400, 'INVALID_INPUT', `Keep your review to ${MAX_BODY} characters.`);
  return clean;
}
function rating(value: unknown) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 5) fail(400, 'INVALID_INPUT', 'Choose a rating from 1 to 5 stars.');
  return value;
}
function note(value: unknown) {
  if (typeof value !== 'string' || value.trim().length < 5 || value.length > 500) fail(400, 'INVALID_INPUT', 'Add a short note (5 to 500 characters) explaining the action.');
  return value.trim();
}
function version(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) fail(400, 'INVALID_INPUT', 'Check version.');
  return value;
}
function page(query: URLSearchParams, allowed: string[] = ['limit', 'after']) {
  if ([...query.keys()].some(k => !allowed.includes(k) || query.getAll(k).length !== 1)) fail(400, 'INVALID_INPUT', 'Unsupported or repeated query parameter.');
  const raw = query.get('limit') ?? '20';
  if (!/^\d+$/.test(raw) || Number(raw) < 1 || Number(raw) > 50) fail(400, 'INVALID_INPUT', 'Invalid page size.');
  const after = query.get('after');
  return { limit: Number(raw), after: after ? uuid(after) : null };
}
const presentReview = (r: ReviewRow): PublicReview => ({
  id: r.id, rating: Number(r.rating), body: r.body, author: authorName(r.full_name), createdAt: iso(r.created_at),
  edited: new Date(r.updated_at).getTime() - new Date(r.created_at).getTime() > 60000,
  ...(r.product_id ? { product: { id: r.product_id, title: r.title ?? '' } } : {}),
});
async function summarise(tx: Sql, column: 'product_id' | 'vendor_user_id', id: string): Promise<ReviewSummary> {
  const rows = (await tx.query<{ rating: number; n: number }>(`SELECT rating,count(*)::int AS n FROM product_reviews WHERE ${column}=$1 AND status='published' GROUP BY rating`, [id])).rows;
  const summary = emptySummary();
  let total = 0;
  for (const row of rows) { summary.breakdown[String(row.rating) as keyof ReviewSummary['breakdown']] = Number(row.n); summary.count += Number(row.n); total += Number(row.rating) * Number(row.n); }
  summary.average = summary.count ? Math.round((total / summary.count) * 10) / 10 : null;
  return summary;
}
// Keyset pagination: newest first, id breaks ties. The cursor is a review id.
const keyset = `($2::uuid IS NULL OR (r.created_at,r.id) < (SELECT c.created_at,c.id FROM product_reviews c WHERE c.id=$2))`;
// The table arrives with migration 015. Until it is applied, public pages show "no reviews yet" instead of failing.
const missingTable = (error: unknown) => typeof error === 'object' && error !== null && (error as { code?: string }).code === '42P01';

type Settings = { outboxKey: string; origin: string };
export function reviews(db: Database, settings?: Settings) {
  async function eligibleOrder(tx: Sql, customer: string, orderId: string, lock = false) {
    const order = (await tx.query<{ id: string; state: string; payment_verified: boolean; vendor_id: string; product_id: string; title: string }>(`SELECT o.id,o.state,o.payment_verified,o.vendor_id,v.product_id,p.title
      FROM order_requests o JOIN product_variants v ON v.id=o.product_variant_id JOIN products p ON p.id=v.product_id
      WHERE o.id=$1 AND o.customer_id=$2${lock ? ' FOR SHARE OF o' : ''}`, [orderId, customer])).rows[0];
    if (!order) fail(404, 'NOT_FOUND', 'Order not found.');
    return order;
  }
  async function ownReview(tx: Sql, orderId: string) {
    const row = (await tx.query<{ id: string; rating: number; body: string; status: string; version: number; created_at: Date | string; updated_at: Date | string }>('SELECT id,rating,body,status,version,created_at,updated_at FROM product_reviews WHERE order_id=$1', [orderId])).rows[0];
    return row ? { id: row.id, rating: Number(row.rating), body: row.body, status: row.status as 'published' | 'removed', version: row.version, createdAt: iso(row.created_at), updatedAt: iso(row.updated_at) } : null;
  }
  async function audit(tx: Sql, by: string, subject: string, action: string, text: string) {
    await tx.query('INSERT INTO operation_audit(id,actor_id,subject_id,action,note) VALUES($1,$2,$3,$4,$5)', [randomUUID(), by, subject, action, text]);
  }
  async function resolveStore(tx: Sql, slug: string) {
    const prefix = storeSlugPrefix(slug);
    if (!prefix) fail(404, 'NOT_FOUND', 'Store not found.');
    const candidates = (await tx.query<{ user_id: string; business_name: string }>(`SELECT a.user_id,a.business_name FROM vendor_applications a WHERE a.status='approved'
      AND EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=a.user_id AND r.role='vendor') AND left(replace(a.user_id::text,'-',''),6)=$1`, [prefix])).rows;
    const vendor = candidates.length === 1 ? candidates[0] : candidates.find(c => storeSlug(c.business_name, c.user_id) === slug);
    if (!vendor) fail(404, 'NOT_FOUND', 'Store not found.');
    return vendor.user_id;
  }

  return {
    /** Public: reviews for one live product. */
    async forProduct(productId: string, query: URLSearchParams) {
      const id = uuid(productId), { limit, after } = page(query);
      return db.transaction(async tx => {
        if (!(await tx.query(`SELECT p.id FROM products p WHERE p.id=$1 AND ${publicGate}`, [id])).rows.length) fail(404, 'NOT_FOUND', 'Product not found.');
        try {
          const summary = await summarise(tx, 'product_id', id);
          const rows = (await tx.query<ReviewRow>(`SELECT r.id,r.rating,r.body,u.full_name,r.created_at,r.updated_at FROM product_reviews r JOIN users u ON u.id=r.customer_id
            WHERE r.product_id=$1 AND r.status='published' AND ${keyset} ORDER BY r.created_at DESC,r.id DESC LIMIT $3`, [id, after, limit + 1])).rows;
          return { summary, reviews: rows.slice(0, limit).map(presentReview), nextCursor: rows.length > limit ? rows[limit - 1].id : null };
        } catch (error) { if (missingTable(error)) return { summary: emptySummary(), reviews: [], nextCursor: null }; throw error; }
      });
    },
    /** Public: store-wide rating plus recent reviews across the vendor's products. */
    async forStore(slug: string, query: URLSearchParams) {
      const { limit, after } = page(query);
      return db.transaction(async tx => {
        const vendor = await resolveStore(tx, slug);
        try {
          const summary = await summarise(tx, 'vendor_user_id', vendor);
          const rows = (await tx.query<ReviewRow>(`SELECT r.id,r.rating,r.body,u.full_name,r.created_at,r.updated_at,p.id AS product_id,p.title FROM product_reviews r
            JOIN users u ON u.id=r.customer_id JOIN products p ON p.id=r.product_id
            WHERE r.vendor_user_id=$1 AND r.status='published' AND ${publicGate} AND ${keyset} ORDER BY r.created_at DESC,r.id DESC LIMIT $3`, [vendor, after, limit + 1])).rows;
          return { summary, reviews: rows.slice(0, limit).map(presentReview), nextCursor: rows.length > limit ? rows[limit - 1].id : null };
        } catch (error) { if (missingTable(error)) return { summary: emptySummary(), reviews: [], nextCursor: null }; throw error; }
      });
    },
    /** Customer: can this order be reviewed, and what did I already write? */
    async forOrder(secret: string | undefined, orderId: string) {
      const id = uuid(orderId);
      return db.transaction(async tx => {
        const customer = await actor(tx, secret, 'customer');
        const order = await eligibleOrder(tx, customer, id);
        const eligible = order.state === 'delivered' && order.payment_verified;
        return { eligible, reason: eligible ? null : 'You can rate this order after it has been delivered.', product: { id: order.product_id, title: order.title }, review: await ownReview(tx, id) };
      });
    },
    /** Customer: create or update the review for a delivered order. */
    async save(secret: string | undefined, orderId: string, input: Record<string, unknown>) {
      const id = uuid(orderId), stars = rating(input.rating), text = cleanBody(input.body);
      return db.transaction(async tx => {
        const customer = await actor(tx, secret, 'customer');
        const order = await eligibleOrder(tx, customer, id, true);
        if (order.state !== 'delivered' || !order.payment_verified) fail(409, 'NOT_DELIVERED', 'You can rate this order after it has been delivered.');
        const existing = (await tx.query<{ id: string; status: string; version: number }>('SELECT id,status,version FROM product_reviews WHERE order_id=$1 FOR UPDATE', [id])).rows[0];
        if (!existing) {
          if (input.version !== undefined && input.version !== 0) fail(409, 'STALE_VERSION', 'Your review changed. Reload before saving.');
          const reviewId = randomUUID();
          // ON CONFLICT covers a double-submit racing the SELECT above.
          const inserted = (await tx.query(`INSERT INTO product_reviews(id,order_id,product_id,vendor_user_id,customer_id,rating,body) VALUES($1,$2,$3,$4,$5,$6,$7)
            ON CONFLICT(order_id) DO NOTHING RETURNING id`, [reviewId, id, order.product_id, order.vendor_id, customer, stars, text])).rows;
          if (!inserted.length) fail(409, 'STALE_VERSION', 'Your review changed. Reload before saving.');
          await audit(tx, customer, reviewId, 'review_created', `${stars}-star review for order ${id}`);
          if (settings) await notify(tx, order.vendor_id, `review:${reviewId}`, 'New customer review', `A customer rated "${order.title}" ${stars} out of 5. See it on your store page.`, settings.outboxKey, settings.origin, false, '/vendor');
        } else {
          if (existing.status === 'removed') fail(409, 'REVIEW_REMOVED', 'Fendora has taken this review down. Contact support if you think this is a mistake.');
          if (input.version !== undefined && input.version !== existing.version) fail(409, 'STALE_VERSION', 'Your review changed. Reload before saving.');
          await tx.query('UPDATE product_reviews SET rating=$2,body=$3,version=version+1,updated_at=now() WHERE id=$1', [existing.id, stars, text]);
          await audit(tx, customer, existing.id, 'review_updated', `${stars}-star review for order ${id}`);
        }
        return { review: await ownReview(tx, id) };
      });
    },
    /** Vendor: reviews of my products (read-only; vendors cannot remove reviews). */
    async forVendor(secret: string | undefined, query: URLSearchParams) {
      const { limit, after } = page(query);
      return db.transaction(async tx => {
        const vendor = await actor(tx, secret, 'vendor');
        const summary = await summarise(tx, 'vendor_user_id', vendor);
        const rows = (await tx.query<ReviewRow>(`SELECT r.id,r.rating,r.body,u.full_name,r.created_at,r.updated_at,p.id AS product_id,p.title FROM product_reviews r
          JOIN users u ON u.id=r.customer_id JOIN products p ON p.id=r.product_id
          WHERE r.vendor_user_id=$1 AND r.status='published' AND ${keyset} ORDER BY r.created_at DESC,r.id DESC LIMIT $3`, [vendor, after, limit + 1])).rows;
        return { summary, reviews: rows.slice(0, limit).map(presentReview), nextCursor: rows.length > limit ? rows[limit - 1].id : null };
      });
    },
    /** Admin: moderation queue. */
    async forAdmin(secret: string | undefined, query: URLSearchParams) {
      const { limit, after } = page(query, ['limit', 'after', 'status']);
      const status = query.get('status') ?? 'published';
      if (!['published', 'removed'].includes(status)) fail(400, 'INVALID_INPUT', 'Unsupported status.');
      return db.transaction(async tx => {
        await actor(tx, secret, 'admin');
        const rows = (await tx.query<ReviewRow & { order_id: string; status: string; version: number; moderation_note: string | null; vendor_name: string | null; vendor_user_id: string }>(`SELECT r.id,r.rating,r.body,u.full_name,r.created_at,r.updated_at,
          p.id AS product_id,p.title,r.order_id,r.status,r.version,r.moderation_note,r.vendor_user_id,
          (SELECT a.business_name FROM vendor_applications a WHERE a.user_id=r.vendor_user_id) AS vendor_name
          FROM product_reviews r JOIN users u ON u.id=r.customer_id JOIN products p ON p.id=r.product_id
          WHERE r.status=$1 AND ($2::uuid IS NULL OR (r.created_at,r.id) < (SELECT c.created_at,c.id FROM product_reviews c WHERE c.id=$2)) ORDER BY r.created_at DESC,r.id DESC LIMIT $3`, [status, after, limit + 1])).rows;
        return {
          reviews: rows.slice(0, limit).map(r => ({ ...presentReview(r), orderId: r.order_id, status: r.status, version: r.version, moderationNote: r.moderation_note, vendor: { name: r.vendor_name ?? 'Fendora vendor', storeSlug: storeSlug(r.vendor_name ?? '', r.vendor_user_id) } })),
          nextCursor: rows.length > limit ? rows[limit - 1].id : null,
        };
      });
    },
    /** Admin: take a review down or put it back. */
    async moderate(secret: string | undefined, reviewId: string, action: 'remove' | 'restore', input: Record<string, unknown>) {
      const id = uuid(reviewId), expected = version(input.version), reason = note(input.note);
      return db.transaction(async tx => {
        const by = await actor(tx, secret, 'admin');
        const next = action === 'remove' ? 'removed' : 'published';
        const changed = (await tx.query<{ id: string; status: string; version: number }>(`UPDATE product_reviews SET status=$2,moderation_note=$3,moderated_by=$4,moderated_at=now(),version=version+1
          WHERE id=$1 AND version=$5 AND status<>$2 RETURNING id,status,version`, [id, next, reason, by, expected])).rows[0];
        if (!changed) {
          if (!(await tx.query('SELECT 1 FROM product_reviews WHERE id=$1', [id])).rows.length) fail(404, 'NOT_FOUND', 'Review not found.');
          fail(409, 'STALE_VERSION', 'This review changed. Reload before acting.');
        }
        await audit(tx, by, id, action === 'remove' ? 'review_removed' : 'review_restored', reason);
        return { review: changed };
      });
    },
  };
}
