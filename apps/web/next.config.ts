import type { NextConfig } from 'next';
import { fileURLToPath } from 'node:url';

const repositoryRoot = fileURLToPath(new URL('../../', import.meta.url));
const cloudflarePackaging = process.env.NEXT_PRIVATE_STANDALONE === 'true';

const config: NextConfig = {
  // OpenNext packages the traced server files from this standard Next output.
  // Netlify ignores it, so this remains compatible with the current host.
  output: 'standalone',
  poweredByHeader: false,
  // Workers cannot load Sharp's native image-processing binary. Keep normal
  // Next image optimisation for the existing Node/Netlify host, while serving
  // the approved static and API media paths directly in the Cloudflare pilot.
  ...(cloudflarePackaging ? { images: { unoptimized: true } } : {}),
  // OpenNext supplies its own app-root tracing mode.  Keeping the historical
  // repository root for normal Next/Netlify builds preserves shared server
  // module tracing without triggering the adapter's monorepo packaging bug.
  ...(cloudflarePackaging ? {} : {
    outputFileTracingRoot: repositoryRoot,
    turbopack: { root: repositoryRoot },
  }),
  async headers() {
    return [{ source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }, { key: 'Service-Worker-Allowed', value: '/' }] }, { source: '/:path*', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
      // Report-only first: browsers log violations without blocking anything. Enforce after a quiet week.
      { key: 'Content-Security-Policy-Report-Only', value: "default-src 'self'; script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https://cloudflareinsights.com; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
      ...(process.env.NODE_ENV === 'production' ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }] : [])
    ] }];
  }
};
export default config;
