// Stands in for `next/server` when the Worker runs an API route directly (see `alias` in wrangler.jsonc).
import { getCloudflareContext } from '@opennextjs/cloudflare';
/** Runs after the reply is sent, like Next.js. */
export function after(task: Promise<unknown> | (() => unknown)) {
  const { ctx } = getCloudflareContext();
  ctx.waitUntil((async () => { await new Promise(done => setTimeout(done, 0)); await (typeof task === 'function' ? task() : task); })().catch(() => console.error(JSON.stringify({ event: 'after_task_failed' }))));
}
export class NextResponse extends Response {
  static redirect(url: string | URL, status = 307) { return new Response(null, { status, headers: { Location: String(url) } }); }
}
