import type { Metadata } from 'next';
import { VendorStorePage } from '../../../components/customer/store-pages';
import { database } from '../../../lib/server/database';
import { stores } from '../../../lib/server/stores';
import { storeSlugPrefix } from '../../../lib/store-slug';
import { ApiError } from '../../../lib/server/identity';
import { breadcrumbJsonLd, jsonLdScript, SHARE_IMAGE } from '../../../lib/seo';
import { notFound } from 'next/navigation';

const fallback: Metadata = {
  title: 'Vendor store — Fendora',
  description: 'Shop approved products from a Fendora-verified vendor. Exact stock is confirmed before checkout.',
};

// Gives shared store links a proper preview (vendor name) on WhatsApp, Instagram, X and Facebook.
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  if (!storeSlugPrefix(slug)) return fallback;
  let db: ReturnType<typeof database> | undefined;
  try {
    db = database();
    const { store, products } = await stores(db).detail(slug, new URLSearchParams({ limit: '1' }));
    const title = `${store.name} on Fendora`;
    const description = `Shop gifts from ${store.name}, a Fendora-verified vendor in Nigeria. Stock is confirmed before you pay.`;
    const image = products[0]?.imagePath ?? SHARE_IMAGE.url;
    return {
      title, description,
      alternates: { canonical: `/store/${store.slug}` },
      openGraph: { title, description, url: `/store/${store.slug}`, siteName: 'Fendora', type: 'website', images: [{ url: image, alt: store.name }] },
      twitter: { card: 'summary_large_image', title, description, images: [image] },
    };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return { ...fallback, title: 'Store not found — Fendora', robots: { index: false, follow: true } };
    return fallback;
  } finally {
    await db?.close().catch(() => undefined);
  }
}

async function storeName(slug: string): Promise<{ name: string; slug: string } | null | undefined> {
  if (!storeSlugPrefix(slug)) return null;
  const db = database();
  try {
    const { store } = await stores(db).detail(slug, new URLSearchParams({ limit: '1' }));
    return { name: store.name, slug: store.slug };
  } catch (error) {
    return error instanceof ApiError && error.status === 404 ? null : undefined; // undefined = database unavailable
  } finally {
    await db.close().catch(() => undefined);
  }
}

export default async function StorePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await storeName(slug);
  // An unknown store answers 404 instead of an empty page; a database outage still renders the page.
  if (store === null) notFound();
  const breadcrumbs = store ? breadcrumbJsonLd([{ name: 'Home', path: '/' }, { name: 'Vendor stores', path: '/stores' }, { name: store.name, path: `/store/${store.slug}` }]) : null;
  return <>
    {breadcrumbs && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(breadcrumbs) }} />}
    <VendorStorePage slug={slug} />
  </>;
}
