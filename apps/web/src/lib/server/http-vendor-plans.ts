import type { Database } from './database.ts';
import { body } from './http-input.ts';
import { fail } from './identity.ts';
import { vendorPlans } from './vendor-plans.ts';
// Vendor Premium plan routes (see vendor-plans.ts for the two switches). Return null for paths they do not own.
//  Vendor GET  /api/vendor/plans                          → { enabled:false } until checkout is switched on
//         POST /api/vendor/plans/checkout                 {planCode,months}
//  Admin  GET  /api/admin/plans                           → { enabled:false } until VENDOR_PLANS_ENABLED
//         POST /api/admin/plans/grants                    {vendorId,planCode,months,note}
//         POST /api/admin/plans/periods/:id/cancel        {reason}
//         POST /api/admin/plans/:code                     {version,name,summary,perks,monthlyKobo,yearlyKobo,active}
export async function vendorPlansResponse(req: Request, path: string[], db: Database, secret: string | undefined, headers: Headers, settings: { outboxKey: string; origin?: string }): Promise<Response | null> {
  const vendor = path[0] === 'vendor' && path[1] === 'plans', admin = path[0] === 'admin' && path[1] === 'plans';
  if (!vendor && !admin) return null;
  const service = vendorPlans(db, settings.origin ?? '', settings.outboxKey), p = path.slice(2), json = (v: unknown) => Response.json(v, { headers });
  const fields = async (allowed: string[]) => {
    const input = await body(req);
    if (Object.keys(input).some(k => !allowed.includes(k))) fail(400, 'UNKNOWN_FIELD', 'Unexpected request fields.');
    return input;
  };
  if (vendor) {
    if (req.method === 'GET' && p.length === 0) return json(await service.vendorView(secret));
    if (req.method === 'POST' && p.length === 1 && p[0] === 'checkout') return json(await service.startCheckout(secret, await fields(['planCode', 'months'])));
    fail(404, 'NOT_FOUND', 'Endpoint not found.');
  }
  if (req.method === 'GET' && p.length === 0) return json(await service.adminView(secret));
  if (req.method === 'POST') {
    if (p.length === 1 && p[0] === 'grants') return json(await service.grant(secret, await fields(['vendorId', 'planCode', 'months', 'note'])));
    if (p.length === 3 && p[0] === 'periods' && p[2] === 'cancel') return json(await service.cancelPeriod(secret, p[1], await fields(['reason'])));
    if (p.length === 1 && /^[a-z][a-z0-9_]{1,30}$/.test(p[0])) return json(await service.savePlan(secret, p[0], await fields(['version', 'name', 'summary', 'perks', 'monthlyKobo', 'yearlyKobo', 'active'])));
  }
  fail(404, 'NOT_FOUND', 'Endpoint not found.');
}
