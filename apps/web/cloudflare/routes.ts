// Which route file answers an API path. Must match the folders in src/app/api (checked by test/worker-fast-path.test.ts).
export type ApiRoute = { file: 'catchAll' | 'health' | 'ready' | 'opsStatus' | 'operations' | 'courier' | 'brevo' | 'paymentCallback' | 'paymentWebhook' | 'transferApproval'; params: Record<string, string | string[]> };
const EXACT: Record<string, ApiRoute['file']> = { health: 'health', ready: 'ready', 'internal/ops-status': 'opsStatus', 'internal/operations-worker': 'operations', 'email/webhooks/brevo': 'brevo', 'payments/transfer-approval/paystack': 'transferApproval' };
const PROVIDER: Record<string, ApiRoute['file']> = { 'logistics/webhooks': 'courier', 'payments/callback': 'paymentCallback', 'payments/webhooks': 'paymentWebhook' };

export function apiRoute(pathname: string): ApiRoute | null {
  if (!/^\/api(?:\/[\w.~-]+)+$/.test(pathname) || /\/\.{1,2}(?:\/|$)/.test(pathname)) return null; // encoded or odd paths go to Next.js
  const path = pathname.slice(5).split('/'), key = path.join('/');
  if (key === 'review-access') return null;
  if (Object.hasOwn(EXACT, key)) return { file: EXACT[key], params: {} };
  const parent = path.slice(0, 2).join('/');
  if (path.length === 3 && Object.hasOwn(PROVIDER, parent)) return { file: PROVIDER[parent], params: { provider: path[2] } };
  return { file: 'catchAll', params: { path } };
}
