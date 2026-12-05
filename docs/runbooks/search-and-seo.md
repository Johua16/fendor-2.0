# Search engines and technical SEO

How fendoraworld.com is made discoverable in Google, and what must stay out of
search. Code lives in `apps/web/src/lib/seo.ts` (rules and structured data),
`apps/web/src/lib/server/seo-data.ts` (read-only catalogue lookups),
`apps/web/src/app/robots.ts`, `apps/web/src/app/sitemap.ts` and
`apps/web/src/middleware.ts`.

## Rules

- Only `https://fendoraworld.com` is indexable. Every other host (www, the
  workers.dev pilot, preview URLs) answers `X-Robots-Tag: noindex, nofollow`;
  www and the old Netlify host also 308-redirect to the apex.
- Private pages answer `X-Robots-Tag: noindex, nofollow` from the middleware:
  `/account`, `/admin`, `/cart`, `/forgot-password`, `/login`, `/messages`,
  `/notifications`, `/orders` (including checkout and delivery), `/password-created`,
  `/reset-password`, `/review-access`, `/saved`, `/signup`, `/support`,
  `/vendor`, `/verify-email`, `/welcome` and `/api`. Add any new private route
  to `PRIVATE_PATH_PREFIXES`.
- These pages are **not** disallowed in robots.txt on purpose. Google only sees
  a noindex on a page it is allowed to fetch; a robots.txt block can leave a
  bare URL in results.
- robots.txt blocks `/api/` except `/api/media/`, so product photos can be
  crawled and shown in image results.
- Shop search results (`/shop?q=…`) are `noindex, follow`. Sorting and
  price/rating filters canonicalise to the category or `/shop`.

## Sitemap

`/sitemap.xml` is built on each request from the public catalogue: home, shop,
stores, the seven category pages (`/shop?category=…`), help, policies, every
public store and every public product (approved product of an approved
vendor, exactly what the catalogue API shows). If the database is unavailable
it still serves the fixed pages.

## Metadata and structured data

- Unique titles, descriptions and canonical URLs for home, shop, each
  category, stores, each store, each product, help and policies.
- Product and store metadata is rendered on the server (the page body itself
  is still client-rendered; Google renders JavaScript).
- Missing or unpublished products and stores answer HTTP 404.
- JSON-LD: Organization and WebSite on the home page; BreadcrumbList on shop,
  categories, stores, store and product pages; Product on product pages.
- Product data uses the listing only: today's quoted price in NGN (a flash
  sale adds `priceValidUntil`), the vendor as seller, the product photo.
  `InStock` is never claimed, because stock is confirmed with the vendor
  before payment; only `OutOfStock` is stated. `aggregateRating` appears only
  when published customer reviews exist. No review text is marked up.
- Copy must stay honest: delivery is currently available in Abuja only. Do not
  promise nationwide delivery in titles, descriptions or structured data.
- Default share preview: `public/images/social/fendora-share.jpg` (1200×630).
  Products use their own photo.

## Google Search Console

- Domain property `fendoraworld.com`, verified 2026-12-05 by a DNS TXT record
  `google-site-verification=…` at the zone apex in Cloudflare. **Do not delete
  that TXT record**; Search Console re-checks it and verification is lost
  without it.
- Owner: the founder's Google account (signed in to Chrome on the founder's Mac).
- After a release that changes URLs: Search Console → Sitemaps → resubmit
  `https://fendoraworld.com/sitemap.xml`; URL Inspection → Request indexing for
  the home page and any key new pages.

## Checks after a deploy

1. `https://fendoraworld.com/robots.txt` matches `robots.ts`.
2. `https://fendoraworld.com/sitemap.xml` lists products and stores.
3. Home and a product page have no `X-Robots-Tag` header; `/account` and
   `/cart` have `X-Robots-Tag: noindex, nofollow`.
4. Google's Rich Results Test on a product URL shows Product and
   BreadcrumbList with no errors.
5. Search Console URL Inspection → Test live URL on the home page reports
   "URL is available to Google".
