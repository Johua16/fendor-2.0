// Pages that are the same for everyone (private data is loaded by the browser afterwards) are answered from
// static files written at build time by scripts/worker-shells.mjs, so they never start Next.js.
import { SHELL_ID, SHELL_STORE } from '../src/lib/shell-id.ts';

const ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const DYNAMIC = [new RegExp(`^/orders/(${ID})(?:/(?:checkout|delivery|remedy))?$`), new RegExp(`^/orders/bundles/(${ID})$`), new RegExp(`^/support/(${ID})$`)];

/** `from` is replaced with `to` in the file. */
export type Shell = { file: string; rsc: boolean; from?: string; to?: string };

/** The static file that answers this request, or null when Next.js must. */
export function shellFor(url: URL, headers: Headers, pages: ReadonlySet<string>): Shell | null {
  const rsc = headers.has('rsc'), segment = headers.get('next-router-segment-prefetch');
  let path = url.pathname, swap: Pick<Shell, 'from' | 'to'> = {};
  for (const pattern of DYNAMIC) { const id = pattern.exec(path)?.[1]; if (id) { swap = { from: SHELL_ID, to: id }; path = path.replace(id, SHELL_ID); break; } }
  if (path === '/shop') {
    // Only the plain shop and one category at a time were rendered in advance; searches and filters go to Next.js.
    const query = [...url.searchParams].filter(([key]) => key !== '_rsc');
    if (query.length > 1 || (query.length === 1 && query[0][0] !== 'category')) return null;
    if (query.length) path = `/shop@${query[0][1]}`;
  }
  if (!pages.has(path)) return null;
  const name = path === '/' ? 'index' : path.slice(1);
  if (!rsc) return { file: `${name}.html.txt`, rsc, ...swap };
  if (segment) return pages.has(`${path}#${segment}`) ? { file: `${name}.segments${segment}.segment.rsc.txt`, rsc, ...swap } : null;
  return headers.has('next-router-prefetch') ? null : { file: `${name}.rsc.txt`, rsc, ...swap };
}

/** Product and store pages are rendered by Next.js (own title and preview). These plain copies are used only if that fails. */
export function fallbackFor(pathname: string): Shell | null {
  const product = new RegExp(`^/product/(${ID})$`, 'i').exec(pathname)?.[1];
  if (product) return { file: 'fallback/product.html.txt', rsc: false, from: SHELL_ID, to: product };
  const store = /^\/store\/([a-z0-9-]{1,120}-[0-9a-f]{6})$/.exec(pathname)?.[1];
  return store ? { file: 'fallback/store.html.txt', rsc: false, from: SHELL_STORE, to: store } : null;
}
