// Search-engine helpers shared by metadata, robots.txt, the sitemap and the
// middleware.  Kept free of server and React imports so they can be unit tested.
//
// Honesty rules (founder brief 2026-12-05): never invent prices, ratings,
// stock or reviews in structured data, never promise delivery beyond the
// launch area (Abuja only), and keep account, admin, checkout, customer-data
// and private pilot pages out of search results.

export const SITE_ORIGIN = 'https://fendoraworld.com';
export const SITE_NAME = 'Fendora';
export const LEGAL_NAME = 'Fendora Innovations Limited';
export const SHARE_IMAGE = { url: '/images/social/fendora-share.jpg', width: 1200, height: 630, alt: 'Fendora: gifts from verified Nigerian vendors' };
export const DELIVERY_NOTE = 'Delivery is currently available in Abuja.';

export const HOME_TITLE = 'Fendora: Send gifts to loved ones in Nigeria from verified vendors';
export const HOME_DESCRIPTION = 'Buy gifts in Nigeria from abroad or at home: flowers, cakes, hampers and personalised gifts from verified Nigerian vendors. Stock is confirmed before you pay. Delivery is currently available in Abuja.';

/** The configured https origin, or the official domain. */
export function siteOrigin(configured = process.env.APP_ORIGIN): string {
  return configured?.startsWith('https://') ? configured.replace(/\/$/, '') : SITE_ORIGIN;
}

export function absoluteUrl(path: string, origin = siteOrigin()): string {
  if (/^https?:\/\//.test(path)) return path;
  return `${origin}${path.startsWith('/') ? path : `/${path}`}`;
}

// Listing categories (server/catalogue `categories`) with search-friendly copy.
export const SEO_CATEGORIES: Record<string, { label: string; title: string; description: string }> = {
  flowers: { label: 'Flowers', title: 'Send flowers in Nigeria', description: 'Flower bouquets and arrangements from verified Nigerian florists on Fendora. Stock is confirmed before you pay.' },
  cakes: { label: 'Cakes', title: 'Order cakes for loved ones in Nigeria', description: 'Celebration and birthday cakes from verified Nigerian bakers on Fendora. Stock is confirmed before you pay.' },
  hampers: { label: 'Hampers', title: 'Gift hampers in Nigeria', description: 'Gift hampers and food baskets from verified Nigerian vendors on Fendora. Stock is confirmed before you pay.' },
  'personalised-gifts': { label: 'Personalised gifts', title: 'Personalised gifts in Nigeria', description: 'Personalised and custom gifts from verified Nigerian vendors on Fendora, with your own gift message. Stock is confirmed before you pay.' },
  fashion: { label: 'Fashion', title: 'Fashion gifts in Nigeria', description: 'Clothing and fashion gifts from verified Nigerian vendors on Fendora. Stock is confirmed before you pay.' },
  home: { label: 'Home', title: 'Home gifts in Nigeria', description: 'Home and lifestyle gifts from verified Nigerian vendors on Fendora. Stock is confirmed before you pay.' },
  other: { label: 'Other gifts', title: 'More gift ideas in Nigeria', description: 'More gift ideas from verified Nigerian vendors on Fendora. Stock is confirmed before you pay.' },
};

export function seoCategory(value: string | string[] | undefined) {
  return typeof value === 'string' && Object.hasOwn(SEO_CATEGORIES, value) ? value : null;
}

// Pages that must never appear in search results: accounts, sign-in flows,
// cart, checkout and orders, customer messages and support, vendor and admin
// tools, and the former private pilot gate.  They answer with
// `X-Robots-Tag: noindex` (set in middleware) and are not in the sitemap.
// They are deliberately NOT disallowed in robots.txt: Google has to be able to
// fetch a page to see its noindex.
export const PRIVATE_PATH_PREFIXES = [
  '/account', '/admin', '/cart', '/forgot-password', '/login', '/messages', '/notifications', '/orders',
  '/password-created', '/reset-password', '/review-access', '/saved', '/share-location', '/signup', '/support', '/vendor',
  '/verify-email', '/welcome', '/api',
] as const;

export function isPrivatePath(pathname: string): boolean {
  return PRIVATE_PATH_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** Product images are served from /api/media, which crawlers may fetch. */
export function isCrawlableApiPath(pathname: string): boolean {
  return pathname.startsWith('/api/media/');
}

/** X-Robots-Tag value for a request, or null when the page may be indexed. */
export function robotsHeaderFor(hostname: string, pathname: string): string | null {
  // Only the official apex is indexable: previews, workers.dev and old hosts are not.
  if (hostname.toLowerCase() !== new URL(SITE_ORIGIN).hostname) return 'noindex, nofollow';
  if (isCrawlableApiPath(pathname)) return null;
  if (isPrivatePath(pathname)) return 'noindex, nofollow';
  return null;
}

// ---- Structured data (schema.org JSON-LD) ----

type JsonLd = Record<string, unknown>;

export function organizationJsonLd(origin = siteOrigin()): JsonLd {
  return {
    '@context': 'https://schema.org', '@type': 'Organization', '@id': `${origin}/#organization`,
    name: SITE_NAME, legalName: LEGAL_NAME, url: `${origin}/`,
    logo: { '@type': 'ImageObject', url: `${origin}/app-icons/icon-512.png`, width: 512, height: 512 },
    email: 'officialfendora@gmail.com',
    address: { '@type': 'PostalAddress', addressCountry: 'NG' },
  };
}

export function websiteJsonLd(origin = siteOrigin()): JsonLd {
  return {
    '@context': 'https://schema.org', '@type': 'WebSite', '@id': `${origin}/#website`,
    name: SITE_NAME, url: `${origin}/`, inLanguage: 'en-NG', publisher: { '@id': `${origin}/#organization` },
  };
}

export function breadcrumbJsonLd(items: { name: string; path: string }[], origin = siteOrigin()): JsonLd {
  return {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({ '@type': 'ListItem', position: index + 1, name: item.name, item: absoluteUrl(item.path, origin) })),
  };
}

export type SeoProduct = {
  id: string; title: string; description: string; category: string; imagePath: string | null; galleryPaths?: string[];
  priceKobo: number; currency: string; availability: string;
  vendor: { name: string; storeSlug: string };
  flashSale: { endsAt: string } | null;
};
export type SeoRating = { average: number | null; count: number };

/**
 * Product structured data built only from the live listing.  Price is the
 * price the customer is quoted today (a flash-sale price carries its end
 * date).  Availability is stated only when the listing is sold out: Fendora
 * confirms stock with the vendor before payment, so "in stock" is never
 * claimed.  A rating is included only when published customer reviews exist.
 */
export function productJsonLd(product: SeoProduct, rating: SeoRating | null, origin = siteOrigin()): JsonLd {
  const url = `${origin}/product/${product.id}`;
  const offer: JsonLd = {
    '@type': 'Offer', url, priceCurrency: product.currency || 'NGN', price: (product.priceKobo / 100).toFixed(2),
    seller: { '@type': 'Organization', name: product.vendor.name, url: `${origin}/store/${product.vendor.storeSlug}` },
  };
  if (product.flashSale?.endsAt) offer.priceValidUntil = product.flashSale.endsAt.slice(0, 10);
  if (product.availability === 'out_of_stock') offer.availability = 'https://schema.org/OutOfStock';
  const data: JsonLd = {
    '@context': 'https://schema.org', '@type': 'Product', '@id': `${url}#product`,
    name: product.title, description: plainText(product.description, 5000), sku: product.id, url,
    category: SEO_CATEGORIES[product.category]?.label ?? product.category,
    brand: { '@type': 'Brand', name: product.vendor.name },
    offers: offer,
  };
  if (product.imagePath) data.image = [product.imagePath, ...(product.galleryPaths ?? [])].map((path) => absoluteUrl(path, origin));
  if (rating && rating.count > 0 && rating.average !== null) {
    data.aggregateRating = { '@type': 'AggregateRating', ratingValue: rating.average, reviewCount: rating.count, bestRating: 5, worstRating: 1 };
  }
  return data;
}

/** Collapses whitespace and trims to a length, ending on a word where possible. */
export function plainText(value: string, max: number): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–-]+$/, '')}…`;
}

/** Serialises JSON-LD for a <script> tag without allowing it to close the tag. */
export function jsonLdScript(data: JsonLd | JsonLd[]): string {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}
