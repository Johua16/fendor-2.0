import { randomUUID } from 'node:crypto';
import type { Database, Sql } from './database.ts';
import { fail } from './identity.ts';
import { uuid, publicGate, columns, present, actor, type Row } from './catalogue.ts';
import { storeSlug, storeSlugPrefix } from '../store-slug.ts';
import { digest } from './security.ts';

// Public vendor storefronts. Only approved vendors that still hold the vendor role are visible.
// Exposes the business name, store link, approval date and vendor-chosen branding only: never contact details,
// pickup address, registration number, documents, stock quantities or the vendor's user id.
const approvedVendor = `a.status='approved' AND EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=a.user_id AND r.role='vendor')`;
type Branding = { headline: string | null; tagline: string | null; story: string | null; accent: string | null; logo_id: string | null; banner_id: string | null };
type VendorRow = { user_id: string; business_name: string; reviewed_at: Date | string | null } & Partial<Branding>;
export type PublicStore = { name: string; slug: string; verifiedSince: string | null; headline: string; tagline: string; story: string; accent: string | null; logoPath: string | null; bannerPath: string | null };
const media = (id: string | null | undefined) => id ? `/api/media/${id}` : null;
const presentStore = (row: VendorRow): PublicStore => ({
  name: row.business_name,
  slug: storeSlug(row.business_name, row.user_id),
  verifiedSince: row.reviewed_at ? new Date(row.reviewed_at).toISOString() : null,
  headline: row.headline ?? '', tagline: row.tagline ?? '', story: row.story ?? '', accent: row.accent ?? null,
  logoPath: media(row.logo_id), bannerPath: media(row.banner_id),
});
// Only the vendor's own non-rejected images are linked; the media route serves them publicly
// while the store is live.
const brandingJoin = `LEFT JOIN store_profiles sp ON sp.user_id=a.user_id`;
const brandingColumns = `sp.headline,sp.tagline,sp.story,sp.accent,
 (SELECT u.id FROM uploads u WHERE u.id=sp.logo_id AND u.owner_id=a.user_id AND u.status='approved') AS logo_id,
 (SELECT u.id FROM uploads u WHERE u.id=sp.banner_id AND u.owner_id=a.user_id AND u.status='approved') AS banner_id`;
const NEW_DAYS = 14, BESTSELLER_MIN_PAID = 3;

export function stores(db: Database) {
  return {
    async detail(slug: string, query: URLSearchParams, secret?: string) {
      if ([...query.keys()].some(k => !['limit', 'after'].includes(k) || query.getAll(k).length !== 1)) fail(400, 'INVALID_INPUT', 'Unsupported or repeated query parameter.');
      const raw = query.get('limit') ?? '50';
      if (!/^\d+$/.test(raw) || Number(raw) < 1 || Number(raw) > 50) fail(400, 'INVALID_INPUT', 'Invalid page size.');
      const limit = Number(raw), after = query.get('after'); if (after) uuid(after);
      const prefix = storeSlugPrefix(slug);
      if (!prefix) fail(404, 'NOT_FOUND', 'Store not found.');
      return db.transaction(async tx => {
        const candidates = (await tx.query<VendorRow>(`SELECT a.user_id,a.business_name,a.reviewed_at,${brandingColumns} FROM vendor_applications a ${brandingJoin}
          WHERE ${approvedVendor} AND left(replace(a.user_id::text,'-',''),6)=$1`, [prefix])).rows;
        // A shared id prefix is possible but rare: the full slug then decides.
        const vendor = candidates.length === 1 ? candidates[0] : candidates.find(c => storeSlug(c.business_name, c.user_id) === slug);
        if (!vendor) fail(404, 'NOT_FOUND', 'Store not found.');
        const rows = (await tx.query<Row>(`SELECT ${columns} FROM products p JOIN product_variants v ON v.product_id=p.id
          WHERE p.vendor_user_id=$1 AND ${publicGate} AND ($2::uuid IS NULL OR p.id>$2) ORDER BY p.id LIMIT $3`, [vendor.user_id, after, limit + 1])).rows;
        // Badges come from real data only: "new" for recent listings, "bestseller" for this store's
        // top products by verified-paid orders (at least three).
        const paid = (await tx.query<{ product_id: string; n: number }>(`SELECT v.product_id,count(*)::int AS n FROM order_requests o
          JOIN product_variants v ON v.id=o.product_variant_id WHERE o.vendor_id=$1 AND o.payment_verified GROUP BY v.product_id
          HAVING count(*)>=$2 ORDER BY n DESC,v.product_id LIMIT 3`, [vendor.user_id, BESTSELLER_MIN_PAID])).rows;
        const best = new Set(paid.map(p => p.product_id));
        const fresh = Date.now() - NEW_DAYS * 86400000;
        // Only the store's own vendor is offered the share tools (vendor feedback 2026-12-05).
        // The answer is a yes/no for the signed-in viewer; the vendor's id never leaves the server.
        const viewer = secret && /^[A-Za-z0-9_-]{43}$/.test(secret)
          ? (await tx.query<{ user_id: string }>('SELECT user_id FROM sessions WHERE token_hash=$1 AND expires_at>$2', [digest(secret), new Date()])).rows[0]?.user_id
          : undefined;
        return {
          store: presentStore(vendor),
          viewerOwnsStore: viewer === vendor.user_id,
          products: rows.slice(0, limit).map(r => ({ ...present(r), badge: best.has(r.id) ? 'bestseller' as const : new Date(r.created_at).getTime() >= fresh ? 'new' as const : null })),
          nextCursor: rows.length > limit ? rows[limit - 1].id : null,
        };
      });
    },
    async list() {
      const rows = (await db.query<VendorRow & { product_count: string | number }>(`SELECT a.user_id,a.business_name,a.reviewed_at,${brandingColumns},count(p.id) AS product_count
        FROM vendor_applications a JOIN products p ON p.vendor_user_id=a.user_id AND ${publicGate} ${brandingJoin}
        WHERE ${approvedVendor} GROUP BY a.user_id,a.business_name,a.reviewed_at,sp.headline,sp.tagline,sp.story,sp.accent,sp.logo_id,sp.banner_id ORDER BY lower(a.business_name),a.user_id LIMIT 200`)).rows;
      return { stores: rows.map(r => ({ ...presentStore(r), productCount: Number(r.product_count) })) };
    },
  };
}

// Vendor-managed store branding ("Customise your store"). Plain text only; images must be the
// vendor's own re-encoded uploads. Every save is recorded in operation_audit for Fendora.
function plain(value: unknown, name: string, max: number) {
  if (typeof value !== 'string') fail(400, 'INVALID_INPUT', `Check ${name}.`);
  const clean = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (clean.length > max) fail(400, 'INVALID_INPUT', `Keep the ${name} to ${max} characters.`);
  return clean;
}
// Like plain(), but keeps paragraph breaks (at most one blank line) for the store's "Our story".
function prose(value: unknown, name: string, max: number) {
  if (typeof value !== 'string') fail(400, 'INVALID_INPUT', `Check ${name}.`);
  const clean = value.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').split('\n').map(line => line.replace(/\s+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  if (clean.length > max) fail(400, 'INVALID_INPUT', `Keep the ${name} to ${max} characters.`);
  return clean;
}
export function storeProfile(db: Database) {
  async function read(tx: Sql, id: string) {
    const row = (await tx.query<Branding & { version: number }>('SELECT headline,tagline,story,accent,logo_id,banner_id,version FROM store_profiles WHERE user_id=$1', [id])).rows[0];
    return { headline: row?.headline ?? '', tagline: row?.tagline ?? '', story: row?.story ?? '', accent: row?.accent ?? null, logoPath: media(row?.logo_id), bannerPath: media(row?.banner_id), version: row?.version ?? 0 };
  }
  return {
    async get(secret: string | undefined) {
      return db.transaction(async tx => read(tx, await actor(tx, secret, 'vendor')));
    },
    async save(secret: string | undefined, input: Record<string, unknown>) {
      if (!Number.isSafeInteger(input.version) || Number(input.version) < 0) fail(400, 'INVALID_INPUT', 'Check version.');
      const headline = plain(input.headline, 'headline', 60), tagline = plain(input.tagline, 'tagline', 120);
      // Story is optional so older clients that don't send it keep the saved one.
      const story = input.story === undefined ? undefined : prose(input.story, 'story', 600);
      // Any colour the vendor picks; null keeps Fendora's palette (founder, 2026-12-01).
      const accent = input.accent === null || input.accent === undefined ? null : typeof input.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(input.accent) ? input.accent.toLowerCase() : fail(400, 'INVALID_INPUT', 'Choose a colour as #RRGGBB.');
      const image = (value: unknown, name: string) => {
        if (value === null || value === undefined) return null;
        if (typeof value !== 'string' || !/^\/api\/media\/[0-9a-f-]{36}$/.test(value)) fail(400, 'INVALID_INPUT', `Upload a ${name} image.`);
        return uuid(value.split('/').pop());
      };
      const logo = image(input.logoPath, 'logo'), banner = image(input.bannerPath, 'banner');
      return db.transaction(async tx => {
        const by = await actor(tx, secret, 'vendor');
        await tx.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [by]);
        for (const id of [logo, banner].filter(Boolean)) {
          if (!(await tx.query("SELECT id FROM uploads WHERE id=$1 AND owner_id=$2 AND purpose='product' AND status='approved'", [id, by])).rows.length) fail(400, 'IMAGE_REQUIRED', 'Use an image you uploaded to Fendora.');
        }
        const current = await read(tx, by);
        if (current.version !== input.version) fail(409, 'STALE_VERSION', 'Your store settings changed. Reload before saving.');
        await tx.query(`INSERT INTO store_profiles(user_id,headline,tagline,story,accent,logo_id,banner_id,version,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,1,now())
          ON CONFLICT(user_id) DO UPDATE SET headline=$2,tagline=$3,story=$4,accent=$5,logo_id=$6,banner_id=$7,version=store_profiles.version+1,updated_at=now()`, [by, headline, tagline, story ?? current.story, accent, logo, banner]);
        await tx.query('INSERT INTO operation_audit(id,actor_id,subject_id,action,note) VALUES($1,$2,$2,$3,$4)', [randomUUID(), by, 'store_profile_updated', 'Vendor updated store branding']);
        return read(tx, by);
      });
    },
  };
}
