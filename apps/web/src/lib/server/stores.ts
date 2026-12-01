import type { Database } from './database.ts';
import { fail } from './identity.ts';
import { uuid, publicGate, columns, present, type Row } from './catalogue.ts';
import { storeSlug, storeSlugPrefix } from '../store-slug.ts';

// Public vendor storefronts. Only approved vendors that still hold the vendor role are visible.
// Exposes the business name, store link and approval date only: never contact details,
// pickup address, registration number, documents, stock quantities or the vendor's user id.
const approvedVendor = `a.status='approved' AND EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=a.user_id AND r.role='vendor')`;
type VendorRow = { user_id: string; business_name: string; reviewed_at: Date | string | null };
export type PublicStore = { name: string; slug: string; verifiedSince: string | null };
const presentStore = (row: VendorRow): PublicStore => ({
  name: row.business_name,
  slug: storeSlug(row.business_name, row.user_id),
  verifiedSince: row.reviewed_at ? new Date(row.reviewed_at).toISOString() : null,
});

export function stores(db: Database) {
  return {
    async detail(slug: string, query: URLSearchParams) {
      if ([...query.keys()].some(k => !['limit', 'after'].includes(k) || query.getAll(k).length !== 1)) fail(400, 'INVALID_INPUT', 'Unsupported or repeated query parameter.');
      const raw = query.get('limit') ?? '50';
      if (!/^\d+$/.test(raw) || Number(raw) < 1 || Number(raw) > 50) fail(400, 'INVALID_INPUT', 'Invalid page size.');
      const limit = Number(raw), after = query.get('after'); if (after) uuid(after);
      const prefix = storeSlugPrefix(slug);
      if (!prefix) fail(404, 'NOT_FOUND', 'Store not found.');
      return db.transaction(async tx => {
        const candidates = (await tx.query<VendorRow>(`SELECT a.user_id,a.business_name,a.reviewed_at FROM vendor_applications a
          WHERE ${approvedVendor} AND left(replace(a.user_id::text,'-',''),6)=$1`, [prefix])).rows;
        // A shared id prefix is possible but rare: the full slug then decides.
        const vendor = candidates.length === 1 ? candidates[0] : candidates.find(c => storeSlug(c.business_name, c.user_id) === slug);
        if (!vendor) fail(404, 'NOT_FOUND', 'Store not found.');
        const rows = (await tx.query<Row>(`SELECT ${columns} FROM products p JOIN product_variants v ON v.product_id=p.id
          WHERE p.vendor_user_id=$1 AND ${publicGate} AND ($2::uuid IS NULL OR p.id>$2) ORDER BY p.id LIMIT $3`, [vendor.user_id, after, limit + 1])).rows;
        return {
          store: presentStore(vendor),
          products: rows.slice(0, limit).map(r => present(r)),
          nextCursor: rows.length > limit ? rows[limit - 1].id : null,
        };
      });
    },
    async list() {
      const rows = (await db.query<VendorRow & { product_count: string | number }>(`SELECT a.user_id,a.business_name,a.reviewed_at,count(p.id) AS product_count
        FROM vendor_applications a JOIN products p ON p.vendor_user_id=a.user_id AND ${publicGate}
        WHERE ${approvedVendor} GROUP BY a.user_id,a.business_name,a.reviewed_at ORDER BY lower(a.business_name),a.user_id LIMIT 200`)).rows;
      return { stores: rows.map(r => ({ ...presentStore(r), productCount: Number(r.product_count) })) };
    },
  };
}
