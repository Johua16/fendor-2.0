import type { Metadata } from 'next';
import { VendorStorePage } from '../../../components/customer/store-pages';
import { database } from '../../../lib/server/database';
import { stores } from '../../../lib/server/stores';
import { storeSlugPrefix } from '../../../lib/store-slug';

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
    const description = `Shop ${store.name}, a Fendora-verified vendor. Gifts delivered in Nigeria, with stock confirmed before you pay.`;
    const image = products[0]?.imagePath ?? '/app-icons/icon-512.png';
    return {
      title, description,
      alternates: { canonical: `/store/${store.slug}` },
      openGraph: { title, description, url: `/store/${store.slug}`, siteName: 'Fendora', type: 'website', images: [{ url: image, alt: store.name }] },
      twitter: { card: 'summary_large_image', title, description, images: [image] },
    };
  } catch {
    return fallback;
  } finally {
    await db?.close().catch(() => undefined);
  }
}

export default async function StorePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <VendorStorePage slug={slug} />;
}
