import type { Metadata } from 'next';
import { StorefrontPage } from '../../components/customer/storefront-page';
import { breadcrumbJsonLd, jsonLdScript, SEO_CATEGORIES, seoCategory, SHARE_IMAGE } from '../../lib/seo';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// Category pages (/shop?category=cakes) get their own title, description and
// canonical URL.  Sorting and price/rating filters point back to the category
// (or /shop); search results are kept out of the index.
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const params = await searchParams;
  const category = seoCategory(params.category);
  const searching = typeof params.q === 'string' && params.q.trim() !== '';
  const info = category ? SEO_CATEGORIES[category] : null;
  const title = info ? `${info.title} — Fendora` : 'Shop gifts from verified Nigerian vendors — Fendora';
  const description = info ? info.description : 'Browse flowers, cakes, hampers and personalised gifts from verified Nigerian vendors on Fendora. Stock is confirmed before you pay. Delivery is currently available in Abuja.';
  const canonical = category ? `/shop?category=${category}` : '/shop';
  return {
    title, description,
    alternates: { canonical },
    ...(searching ? { robots: { index: false, follow: true } } : {}),
    openGraph: { title, description, url: canonical, siteName: 'Fendora', type: 'website', locale: 'en_NG', images: [SHARE_IMAGE] },
    twitter: { card: 'summary_large_image', title, description, images: [SHARE_IMAGE.url] },
  };
}

export default async function ShopPage({ searchParams }: Props) {
  const category = seoCategory((await searchParams).category);
  const breadcrumbs = breadcrumbJsonLd([
    { name: 'Home', path: '/' }, { name: 'Shop', path: '/shop' },
    ...(category ? [{ name: SEO_CATEGORIES[category].label, path: `/shop?category=${category}` }] : []),
  ]);
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(breadcrumbs) }} />
    <StorefrontPage />
  </>;
}
