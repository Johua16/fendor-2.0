import type { Metadata } from 'next';
import { HomePage } from '../components/customer/home-page';
import { HOME_DESCRIPTION, HOME_TITLE, jsonLdScript, organizationJsonLd, SHARE_IMAGE, SITE_NAME, websiteJsonLd } from '../lib/seo';

export const metadata: Metadata = {
  alternates: { canonical: '/' },
  openGraph: { type: 'website', siteName: SITE_NAME, locale: 'en_NG', title: HOME_TITLE, description: HOME_DESCRIPTION, url: '/', images: [SHARE_IMAGE] },
};

export default function Home() {
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript([organizationJsonLd(), websiteJsonLd()]) }} />
    <HomePage />
  </>;
}
