import type { MetadataRoute } from 'next';
import { siteOrigin } from '@/lib/seo';

// Public pages are crawlable.  Private pages (account, admin, cart, checkout,
// orders, messages, vendor tools) are not blocked here on purpose: they send
// `X-Robots-Tag: noindex` from the middleware, and Google can only see that
// header on a page it is allowed to fetch.  API routes are blocked, except the
// product images served from /api/media/ so they can appear in search.
export default function robots(): MetadataRoute.Robots {
  const origin = siteOrigin();
  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/api/media/'],
      disallow: ['/api/'],
    },
    sitemap: `${origin}/sitemap.xml`,
  };
}
