import openNextWorker from '../.open-next/worker.js';
import { runWithCloudflareRequestContext } from '../.open-next/cloudflare/init.js';
import shells from '../.open-next/shells.json';
import { edgeCachePolicy, isScannerProbe } from './edge';
import { directApi } from './api';
import { finish, isPrefetch, officialRedirect, RENDER_HEADER, renderSafely, shellResponse } from './fast';

const pages = new Set<string>(shells.pages);

type Bindings = {
  CRON_SECRET?: string;
  WORKER_SELF_REFERENCE: Fetcher;
  ASSETS: Fetcher;
};

/**
 * Workers Free allows about 10 ms of CPU per request, and every request that
 * reaches Next.js costs several times that.  These run first:
 *
 * - Vulnerability-scanner probes (/wp-admin, *.php, /.env ...) get a plain 404
 *   without starting Next.js; each used to cost ~250 ms of CPU.
 * - Public product images, robots.txt, sitemap.xml and the web manifest are kept
 *   in Cloudflare's free edge cache, so repeat views skip decrypting the image
 *   or querying the catalogue.  Only responses the app marks `public` are
 *   stored, so private uploads are never cached.
 * - Pages that are the same for everyone come from static files (shells.ts), and
 *   API routes run directly (api.ts).  Next.js answers everything else, in a
 *   separate call that is retried if Cloudflare stops it (fast.ts).
 * - Public product and store pages are kept for five minutes per deployment.
 */
async function answer(request: Request, url: URL, env: Bindings, ctx: ExecutionContext): Promise<Response> {
  const direct = directApi(request, url);
  if (direct) return finish(await runWithCloudflareRequestContext(request, env, ctx, direct), url);
  if (request.method !== 'GET' || request.headers.has(RENDER_HEADER) || url.pathname.startsWith('/api/')) return openNextWorker.fetch(request, env, ctx);
  const shell = await shellResponse(request, url, env.ASSETS, pages);
  if (shell) return shell;
  // Browsers load links on the screen in advance. For pages only Next.js can make, that would start it dozens of
  // times per visit: answer "nothing to load in advance", and the page is fetched when the link is clicked.
  if (isPrefetch(request)) return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  if (request.headers.has('rsc') || url.search || !/^\/(?:product|store)\/[\w-]+$/.test(url.pathname)) return renderSafely(request, url, env.WORKER_SELF_REFERENCE, env.ASSETS);

  const cache = (caches as unknown as { default: Cache }).default;
  const key = new Request(`${url.origin}${url.pathname}?__build=${shells.build}`);
  const hit = await cache.match(key);
  const response = hit ?? await renderSafely(request, url, env.WORKER_SELF_REFERENCE, env.ASSETS);
  const page = new Response(response.body, response);
  if (!hit && page.status === 200 && !page.headers.has('Set-Cookie')) {
    const stored = page.clone();
    stored.headers.set('Cache-Control', 'public, s-maxage=300');
    stored.headers.delete('Vary');
    ctx.waitUntil(cache.put(key, stored));
  }
  page.headers.set('Cache-Control', 'private, no-cache, no-store, max-age=0, must-revalidate');
  return page;
}

export default {
  async fetch(request: Request, env: Bindings, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (isScannerProbe(url.pathname)) {
      return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=86400', 'X-Robots-Tag': 'noindex' } });
    }
    const redirect = officialRedirect(url);
    if (redirect) return redirect;
    const policy = request.method === 'GET' ? edgeCachePolicy(url) : null;
    if (!policy) return answer(request, url, env, ctx);

    const cache = (caches as unknown as { default: Cache }).default;
    // The key is the URL alone (no cookies): only public, identical-for-everyone responses are stored.
    const key = new Request(url.toString(), { method: 'GET' });
    const hit = await cache.match(key);
    if (hit) return hit;
    const response = await answer(request, url, env, ctx);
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
