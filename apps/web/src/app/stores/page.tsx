import type { Metadata } from 'next';
import { StoreDirectoryPage } from '../../components/customer/store-pages';
import { breadcrumbJsonLd, jsonLdScript, SHARE_IMAGE } from '../../lib/seo';

const title = 'Vendor stores — Fendora';
const description = 'Browse the stores of Fendora-verified Nigerian vendors and shop their gifts. Stock is confirmed before you pay.';

export const metadata: Metadata = {
  title, description,
  alternates: { canonical: '/stores' },
  openGraph: { type: 'website', siteName: 'Fendora', locale: 'en_NG', title, description, url: '/stores', images: [SHARE_IMAGE] },
};

export default function StoresPage() {
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(breadcrumbJsonLd([{ name: 'Home', path: '/' }, { name: 'Vendor stores', path: '/stores' }])) }} />
    <StoreDirectoryPage />
  </>;
}
