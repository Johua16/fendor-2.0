// Pure helpers for cloudflare/worker.ts, kept separate so they can be tested
// without building the OpenNext bundle.

const SCANNER_PATTERNS = [
  /\.(php\d?|asp|aspx|jsp|cgi|env|ini|sql|bak|old|swp|git)(\/|$)/i,
  /^\/(wp-admin|wp-content|wp-includes|wp-login|wordpress|xmlrpc|phpmyadmin|pma|cgi-bin|vendor\/phpunit|\.git|\.env|\.aws|\.ssh|\.vscode|\.DS_Store|server-status|actuator|boaform|HNAP1)(\/|$)/i,
];

/** Requests from vulnerability scanners for software Fendora does not run. */
export function isScannerProbe(pathname: string): boolean {
  return SCANNER_PATTERNS.some((pattern) => pattern.test(pathname));
}

export type EdgeCachePolicy = { browserSeconds: number; edgeSeconds: number; always: boolean };

const MEDIA = /^\/api\/media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Which GET requests may be answered from Cloudflare's edge cache.  Images are
 * stored only when the app itself marks them public (`always: false`).
 * Anything with a query string is left alone.
 */
export function edgeCachePolicy(url: URL): EdgeCachePolicy | null {
  if (url.search) return null;
  if (MEDIA.test(url.pathname)) return { browserSeconds: 3600, edgeSeconds: 3600, always: false };
  if (url.pathname === '/robots.txt' || url.pathname === '/manifest.webmanifest') return { browserSeconds: 3600, edgeSeconds: 3600, always: true };
  if (url.pathname === '/sitemap.xml') return { browserSeconds: 3600, edgeSeconds: 3600, always: true };
  return null;
}
