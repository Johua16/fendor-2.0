// API requests answered by the same route files Next.js uses, without starting Next.js.
import * as catchAll from '../src/app/api/[...path]/route.ts';
import * as health from '../src/app/api/health/route.ts';
import * as ready from '../src/app/api/ready/route.ts';
import * as opsStatus from '../src/app/api/internal/ops-status/route.ts';
import * as operations from '../src/app/api/internal/operations-worker/route.ts';
import * as courier from '../src/app/api/logistics/webhooks/[provider]/route.ts';
import * as brevo from '../src/app/api/email/webhooks/brevo/route.ts';
import * as paymentCallback from '../src/app/api/payments/callback/[provider]/route.ts';
import * as paymentWebhook from '../src/app/api/payments/webhooks/[provider]/route.ts';
import * as transferApproval from '../src/app/api/payments/transfer-approval/paystack/route.ts';
import { apiRoute, type ApiRoute } from './routes.ts';

type Handler = (request: Request, context: { params: Promise<never> }) => Response | Promise<Response>;
type Methods = { GET?: unknown; POST?: unknown };
const FILES: Record<ApiRoute['file'], Methods> = { catchAll, health, ready, opsStatus, operations, courier, brevo, paymentCallback, paymentWebhook, transferApproval };

/** Null when Next.js should answer: other methods, the old review gate and unusual paths. */
export function directApi(request: Request, url: URL): (() => Promise<Response>) | null {
  const route = apiRoute(url.pathname);
  if (!route || (request.method !== 'GET' && request.method !== 'POST')) return null;
  const handler = FILES[route.file][request.method] as Handler | undefined;
  return handler ? async () => {
    try { return await handler(request, { params: Promise.resolve(route.params as never) }); }
    catch { console.error(JSON.stringify({ event: 'api_unhandled_error', route: route.file })); return new Response('Internal Server Error', { status: 500, headers: { 'Cache-Control': 'no-store' } }); }
  } : null;
}
