import type { Metadata, Viewport } from 'next';
import { AppInstall } from '@/components/ui/app-install';
import { ThemeToggle, themeInitScript } from '@/components/ui/theme-toggle';
import { ShopperBottomNav } from '@/components/ui/shopper-bottom-nav';
import { HOME_DESCRIPTION, HOME_TITLE, SHARE_IMAGE, SITE_NAME } from '@/lib/seo';
import './globals.css';
export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_ORIGIN?.startsWith('https://') ? process.env.APP_ORIGIN : 'https://fendoraworld.com'),
  title: HOME_TITLE,
  description: HOME_DESCRIPTION,
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 } },
  // Default share preview (WhatsApp, Facebook, X, LinkedIn); product and store pages set their own.
  openGraph: { type: 'website', siteName: SITE_NAME, locale: 'en_NG', title: HOME_TITLE, description: HOME_DESCRIPTION, images: [SHARE_IMAGE] },
  twitter: { card: 'summary_large_image', title: HOME_TITLE, description: HOME_DESCRIPTION, images: [SHARE_IMAGE.url] },
  formatDetection: { telephone: false },
  applicationName: 'Fendora',
  appleWebApp: { capable: true, title: 'Fendora', statusBarStyle: 'default' },
  icons: { icon: [{ url: '/icons/home/logo.svg', type: 'image/svg+xml' }, { url: '/app-icons/icon-192.png', sizes: '192x192', type: 'image/png' }], apple: '/app-icons/apple-touch-icon.png' }
};
export const viewport: Viewport = { themeColor: '#fe5a01', width: 'device-width', initialScale: 1 };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: themeInitScript }} /><link rel="preload" href="/fonts/jakarta-latin-v1.woff2" as="font" type="font/woff2" crossOrigin="" /><link rel="preload" href="/fonts/fraunces-latin-v1.woff2" as="font" type="font/woff2" crossOrigin="" /></head><body>{children}<ShopperBottomNav /><ThemeToggle /><AppInstall /></body></html>;
}
