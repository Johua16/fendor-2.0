import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ProductDetailPage } from '../../../components/customer/product-detail-page';
import { publicProduct } from '../../../lib/server/seo-data';
import { breadcrumbJsonLd, jsonLdScript, plainText, productJsonLd, SEO_CATEGORIES, SHARE_IMAGE, SITE_NAME } from '../../../lib/seo';

const fallback: Metadata = {
  title: 'Product details — Fendora',
  description: 'Review product, vendor, personalisation, and fulfilment information on Fendora.',
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function lookup(slug: string) {
  if (!UUID.test(slug)) return null;
  try { return await publicProduct(slug.toLowerCase()); } catch { return undefined; } // undefined = database unavailable
}

const naira = (kobo: number) => `₦${Math.round(kobo / 100).toLocaleString('en-NG')}`;

// Each product gets its own title, description, canonical URL and share preview.
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const product = await lookup(slug);
  if (!product) return product === null ? { title: 'Product not found — Fendora', robots: { index: false, follow: true } } : fallback;
  const title = `${product.title} by ${product.vendor.name} — Fendora`;
  const summary = plainText(product.description, 110);
  const description = plainText(`${naira(product.priceKobo)}. ${summary ? `${summary} ` : ''}From ${product.vendor.name}, a verified Fendora vendor. Stock is confirmed before you pay.`, 200);
  const path = `/product/${product.id}`;
  const images = product.imagePath ? [{ url: product.imagePath, alt: product.title }] : [SHARE_IMAGE];
  return {
    title, description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, siteName: SITE_NAME, type: 'website', locale: 'en_NG', images },
    twitter: { card: 'summary_large_image', title, description, images: images.map((image) => image.url) },
  };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = await lookup(slug);
  // A missing or unpublished product answers 404 instead of an empty page.
  // A database outage still renders the page, which shows its own error.
  if (product === null) notFound();
  const category = product ? SEO_CATEGORIES[product.category] : undefined;
  const structured = product ? [
    productJsonLd(product, product.rating),
    breadcrumbJsonLd([
      { name: 'Home', path: '/' }, { name: 'Shop', path: '/shop' },
      ...(category ? [{ name: category.label, path: `/shop?category=${product.category}` }] : []),
      { name: product.title, path: `/product/${product.id}` },
    ]),
  ] : null;
  return <>
    {structured && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(structured) }} />}
    <ProductDetailPage slug={slug} preview={product?.imagePath ? { title: product.title, imagePath: product.imagePath } : undefined} />
  </>;
}
