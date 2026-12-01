import type { MetadataRoute } from 'next';

// Web app manifest: lets customers install Fendora on their phone's home
// screen.  Served at /manifest.webmanifest and left open in the middleware so
// browsers can read it without the pilot review cookie.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Fendora — Personalised gifting',
    short_name: 'Fendora',
    description: 'Send personalised gifts from approved Nigerian vendors, with stock confirmed before you pay.',
    start_url: '/?source=app',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#fff8f6',
    theme_color: '#fe5a01',
    categories: ['shopping', 'lifestyle'],
    icons: [
      { src: '/app-icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/app-icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/app-icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ],
    shortcuts: [
      { name: 'Shop gifts', url: '/shop', icons: [{ src: '/app-icons/icon-192.png', sizes: '192x192' }] },
      { name: 'My orders', url: '/orders', icons: [{ src: '/app-icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Cart', url: '/cart', icons: [{ src: '/app-icons/icon-192.png', sizes: '192x192' }] }
    ]
  };
}
