// The Worker's fast path. Workers Free stops a request after about 10 ms of computing, and starting Next.js alone
// can cost more, which showed visitors "Error 1102". Same rules as src/middleware.ts and next.config.ts.
import { officialRedirectUrl } from '../src/lib/official-origin.ts';
import { robotsHeaderFor } from '../src/lib/seo.ts';
import { HSTS_HEADER, SECURITY_HEADERS } from '../src/lib/security-headers.ts';
import { fallbackFor, shellFor, type Shell } from './shells.ts';

/** A Worker binding: the static files, or this Worker itself. */
export type Fetches = { fetch(request: Request): Promise<Response> };

export function finish(response: Response, url: URL) {
  const out = new Response(response.body, response);
  for (const { key, value } of [...SECURITY_HEADERS, HSTS_HEADER]) out.headers.set(key, value);
  const robots = robotsHeaderFor(url.hostname, url.pathname);
  if (robots) out.headers.set('X-Robots-Tag', robots);
  return out;
}
export function officialRedirect(url: URL) {
  const target = officialRedirectUrl(url.toString());
  return target ? new Response(null, { status: 308, headers: { Location: target.toString() } }) : null;
}
async function serve(shell: Shell, url: URL, assets: Fetches, status = 200) {
  const file = await assets.fetch(new Request(new URL(`/_shells/${shell.file}`, url.origin)));
  if (file.status !== 200) return null;
  const headers = new Headers({
    'Content-Type': shell.rsc ? 'text/x-component' : 'text/html; charset=utf-8',
    'Cache-Control': 'private, no-cache, no-store, max-age=0, must-revalidate',
    Vary: 'rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch',
    'x-fendora-shell': '1',
  });
  const segment = shell.file.includes('.segments/');
  if (shell.rsc && !shell.file.startsWith('shop')) headers.set('x-nextjs-prerender', '1');
  if (shell.rsc && !segment && !shell.file.startsWith('shop')) headers.set('x-nextjs-stale-time', '300');
  if (segment) headers.set('x-nextjs-postponed', '2');
  if (status !== 200) headers.set('Retry-After', '30');
  return finish(new Response(shell.from && shell.to ? (await file.text()).replaceAll(shell.from, shell.to) : file.body, { status, headers }), url);
}
/** Null when Next.js must answer. */
export async function shellResponse(request: Request, url: URL, assets: Fetches, pages: ReadonlySet<string>) {
  const shell = request.method === 'GET' ? shellFor(url, request.headers, pages) : null;
  return shell && serve(shell, url, assets);
}
export const isPrefetch = (request: Request) => request.headers.has('rsc') && request.headers.has('next-router-prefetch');
/** Marks the Worker's call to itself, so that call goes straight to Next.js. A visitor sending it gains nothing. */
export const RENDER_HEADER = 'x-fendora-render';
/**
 * A page only Next.js can make: rendered in a separate call to this Worker, so that when Cloudflare stops it for
 * using too much computing, it is tried once more and then a plain copy is shown instead of "Error 1102".
 */
export async function renderSafely(request: Request, url: URL, self: Fetches, assets: Fetches) {
  const headers = new Headers(request.headers); headers.set(RENDER_HEADER, '1');
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await self.fetch(new Request(url, { headers, redirect: 'manual' }));
      if (response.status < 500) return response;
      await response.body?.cancel();
    } catch { /* stopped by Cloudflare: try again */ }
    console.warn(JSON.stringify({ event: 'page_render_failed', attempt }));
  }
  const fallback = request.headers.has('rsc') ? null : fallbackFor(url.pathname);
  return (fallback && await serve(fallback, url, assets, 503)) ?? finish(new Response('This page is busy. Please refresh in a moment.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '30' } }), url);
}
