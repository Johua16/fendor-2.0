// Public vendor storefront links: /store/<business-name>-<first 6 hex of the vendor id>.
// The suffix keeps links unique and stable for lookup; the name part is cosmetic,
// so a renamed vendor's old links still resolve and are redirected to the current slug.
export const STORE_ID_LENGTH = 6;

export function storeSlug(businessName: string, vendorId: string): string {
  const name = businessName.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/g, '');
  return `${name || 'vendor'}-${vendorId.replace(/-/g, '').slice(0, STORE_ID_LENGTH).toLowerCase()}`;
}

/** Returns the id prefix from a well-formed store slug, or null. */
export function storeSlugPrefix(slug: string): string | null {
  if (slug.length > 80) return null;
  const match = /^[a-z0-9]+(?:-[a-z0-9]+)*-([0-9a-f]{6})$/.exec(slug);
  return match ? match[1] : null;
}

export const storeHref = (slug: string) => `/store/${slug}`;
