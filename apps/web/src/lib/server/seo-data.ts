import { cache } from 'react';
import { database } from './database';
import { catalogue, publicGate } from './catalogue';
import { ApiError } from './identity';
import { storeSlug } from '../store-slug';
import type { SeoProduct, SeoRating } from '../seo';

// Read-only lookups for page metadata, structured data and the sitemap.
// They see exactly what the public catalogue API shows: approved products of
// approved vendors.  Each lookup opens and closes its own short-lived client
// (Hyperdrive pools connections) and is de-duplicated per request with cache().

async function withDb<T>(run: (db: ReturnType<typeof database>) => Promise<T>): Promise<T> {
  const db = database();
  try { return await run(db); } finally { await db.close().catch(() => undefined); }
}

const notFound = (error: unknown) => error instanceof ApiError && (error.status === 404 || error.status === 400);

/** The public product, `null` when it does not exist or is not public, or throws on a database error. */
export const publicProduct = cache(async (id: string): Promise<(SeoProduct & { rating: SeoRating | null }) | null> => {
  try {
    return await withDb(async (db) => {
      const product = await catalogue(db).detail(id) as SeoProduct;
      return { ...product, rating: await productRating(db, product.id) };
    });
  } catch (error) {
    if (notFound(error)) return null;
    throw error;
  }
});

async function productRating(db: ReturnType<typeof database>, id: string): Promise<SeoRating | null> {
  try {
    const row = (await db.query<{ average: string | number | null; count: number }>(
      "SELECT round(avg(rating)::numeric,1) AS average,count(*)::int AS count FROM product_reviews WHERE product_id=$1 AND status='published'", [id])).rows[0];
    return row && Number(row.count) > 0 ? { average: Number(row.average), count: Number(row.count) } : null;
  } catch {
    return null; // Reviews table missing or unreadable: state no rating rather than fail the page.
  }
}

export type SitemapEntries = { products: { id: string; updatedAt: Date }[]; stores: { slug: string; updatedAt: Date | null }[] };

/** Every public product and store, for the sitemap.  Capped well below the 50,000-URL sitemap limit. */
export async function sitemapEntries(): Promise<SitemapEntries> {
  return withDb(async (db) => {
    const products = (await db.query<{ id: string; updated_at: Date | string }>(
      `SELECT p.id,p.updated_at FROM products p WHERE ${publicGate} ORDER BY p.updated_at DESC,p.id LIMIT 20000`)).rows;
    const stores = (await db.query<{ user_id: string; business_name: string; updated_at: Date | string | null }>(
      `SELECT a.user_id,a.business_name,max(p.updated_at) AS updated_at FROM vendor_applications a
        JOIN products p ON p.vendor_user_id=a.user_id AND ${publicGate}
        WHERE a.status='approved' GROUP BY a.user_id,a.business_name ORDER BY a.user_id LIMIT 5000`)).rows;
    return {
      products: products.map((row) => ({ id: row.id, updatedAt: new Date(row.updated_at) })),
      stores: stores.map((row) => ({ slug: storeSlug(row.business_name, row.user_id), updatedAt: row.updated_at ? new Date(row.updated_at) : null })),
    };
  });
}
