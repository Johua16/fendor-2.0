import type { Metadata, Viewport } from 'next';
import { AppInstall } from '@/components/ui/app-install';
import { ThemeToggle, themeInitScript } from '@/components/ui/theme-toggle';
import { ShopperBottomNav } from '@/components/ui/shopper-bottom-nav';
import './globals.css';
export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_ORIGIN?.startsWith('https://') ? process.env.APP_ORIGIN : 'https://fendoraworld.com'),
  title: 'Fendora — Personalised gifting from approved Nigerian vendors',
  description: 'Choose an approved product, personalise the gift and follow stock confirmation, preparation and delivery through Fendora.',
  robots: { index: true, follow: true },
  applicationName: 'Fendora',
  appleWebApp: { capable: true, title: 'Fendora', statusBarStyle: 'default' },
  icons: { icon: [{ url: '/icons/home/logo.svg', type: 'image/svg+xml' }, { url: '/app-icons/icon-192.png', sizes: '192x192', type: 'image/png' }], apple: '/app-icons/apple-touch-icon.png' }
};
export const viewport: Viewport = { themeColor: '#fe5a01', width: 'device-width', initialScale: 1 };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: themeInitScript }} /></head><body>{children}<ShopperBottomNav /><ThemeToggle /><AppInstall /></body></html>;
}
