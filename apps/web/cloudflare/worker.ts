import openNextWorker from '../.open-next/worker.js';
import { edgeCachePolicy, isScannerProbe } from './edge';

type Bindings = {
  CRON_SECRET?: string;
  WORKER_SELF_REFERENCE: Fetcher;
};

/**
 * Workers Free allows about 10 ms of CPU per request, and every request that
 * reaches Next.js costs several times that.  Two cheap guards run first:
 *
 * - Vulnerability-scanner probes (/wp-admin, *.php, /.env ...) get a plain 404
 *   without starting Next.js; each used to cost ~250 ms of CPU.
 * - Public product images, robots.txt, sitemap.xml and the web manifest are kept
 *   in Cloudflare's free edge cache, so repeat views skip decrypting the image
 *   or querying the catalogue.  Only responses the app marks `public` are
 *   stored, so private uploads are never cached.
 */
export default {
  async fetch(request: Request, env: Bindings, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (isScannerProbe(url.pathname)) {
      return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=86400', 'X-Robots-Tag': 'noindex' } });
    }
    const policy = request.method === 'GET' ? edgeCachePolicy(url) : null;
    if (!policy) return openNextWorker.fetch(request, env, ctx);

    const cache = (caches as unknown as { default: Cache }).default;
    // The key is the URL alone (no cookies): only public, identical-for-everyone responses are stored.
    const key = new Request(url.toString(), { method: 'GET' });
    const hit = await cache.match(key);
    if (hit) return hit;
    const response = await openNextWorker.fetch(request, env, ctx);
    const cacheControl = response.headers.get('Cache-Control') ?? '';
    if (response.status === 200 && (policy.always || /\bpublic\b/.test(cacheControl)) && !response.headers.has('Set-Cookie')) {
      const stored = new Response(response.body, response);
      stored.headers.set('Cache-Control', `public, max-age=${policy.browserSeconds}, s-maxage=${policy.edgeSeconds}`);
      ctx.waitUntil(cache.put(key, stored.clone()));
      return stored;
    }
    return response;
  },
  async scheduled(_event: ScheduledEvent, env: Bindings, ctx: ExecutionContext) {
    if (!env.CRON_SECRET || env.CRON_SECRET.length < 32) {
      console.error(JSON.stringify({ event: 'scheduled_worker_missing_secret' }));
      return;
    }
    const request = new Request('https://fendora-internal/api/internal/operations-worker', {
      headers: { authorization: `Bearer ${env.CRON_SECRET}` },
    });
    ctx.waitUntil(env.WORKER_SELF_REFERENCE.fetch(request).then(async (response) => {
      if (!response.ok) console.error(JSON.stringify({ event: 'scheduled_worker_failed', status: response.status }));
    }).catch(() => console.error(JSON.stringify({ event: 'scheduled_worker_failed' }))));
  },
};
