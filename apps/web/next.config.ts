import type { NextConfig } from 'next';
import { fileURLToPath } from 'node:url';
import { HSTS_HEADER, SECURITY_HEADERS } from './src/lib/security-headers.ts';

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
      ...SECURITY_HEADERS,
      ...(process.env.NODE_ENV === 'production' ? [HSTS_HEADER] : [])
    ] }];
  }
};
export default config;
