import type { MetadataRoute } from 'next';
import { SEO_CATEGORIES, siteOrigin } from '@/lib/seo';
import { sitemapEntries } from '@/lib/server/seo-data';

// Built on each request so new and removed listings show up straight away.
// Lists only canonical, indexable public pages: no account, cart, checkout,
// order, vendor, admin or search-result URLs.
export const dynamic = 'force-dynamic';

type Entry = MetadataRoute.Sitemap[number];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = siteOrigin();
  const page = (path: string, changeFrequency: Entry['changeFrequency'], priority: number, lastModified?: Date): Entry =>
    ({ url: `${origin}${path}`, changeFrequency, priority, ...(lastModified ? { lastModified } : {}) });
  const fixed: Entry[] = [
    page('/', 'daily', 1), page('/shop', 'daily', 0.9), page('/stores', 'daily', 0.8),
    ...Object.keys(SEO_CATEGORIES).map((category) => page(`/shop?category=${category}`, 'daily', 0.8)),
    page('/help', 'monthly', 0.5),
    page('/policies/terms', 'yearly', 0.3), page('/policies/privacy', 'yearly', 0.3), page('/policies/refunds', 'yearly', 0.3),
    page('/policies/returns', 'yearly', 0.3), page('/policies/vendor-agreement', 'yearly', 0.3),
  ];
  try {
    const { products, stores } = await sitemapEntries();
    return [
      ...fixed,
      ...stores.map((store) => page(`/store/${store.slug}`, 'weekly', 0.7, store.updatedAt ?? undefined)),
      ...products.map((product) => page(`/product/${product.id}`, 'weekly', 0.7, product.updatedAt)),
    ];
  } catch (error) {
    // The database is unavailable: still serve the fixed public pages.
    console.error(JSON.stringify({ event: 'sitemap_catalogue_unavailable', message: error instanceof Error ? error.message : 'unknown' }));
    return fixed;
  }
}
