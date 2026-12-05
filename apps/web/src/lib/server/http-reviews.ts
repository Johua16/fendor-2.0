import type { Database } from './database.ts';
import { body } from './http-input.ts';
import { fail } from './identity.ts';
import { reviews } from './reviews.ts';
// Routes for ratings and reviews. Returns null for paths it does not own.
//  GET  /api/products/:id/reviews            public
//  GET  /api/stores/:slug/reviews            public
//  GET  /api/reviews/orders/:orderId         customer: eligibility + own review
//  POST /api/reviews/orders/:orderId         customer: {rating, body, version?}
//  GET  /api/vendor/reviews                  vendor: reviews of own products
//  GET  /api/admin/reviews?status=           admin: moderation list
//  POST /api/admin/reviews/:id/remove|restore admin: {version, note}
export async function reviewResponse(req: Request, path: string[], db: Database, secret: string | undefined, headers: Headers, settings?: { outboxKey: string; origin: string }): Promise<Response | null> {
  const publicRoute = path.length === 3 && ['products', 'stores'].includes(path[0]) && path[2] === 'reviews';
  const customerRoute = path[0] === 'reviews';
  const vendorRoute = path[0] === 'vendor' && path[1] === 'reviews';
  const adminRoute = path[0] === 'admin' && path[1] === 'reviews';
  if (!publicRoute && !customerRoute && !vendorRoute && !adminRoute) return null;
  const service = reviews(db, settings), query = new URL(req.url).searchParams;
  const fields = async (allowed: string[]) => {
    const input = await body(req);
    if (Object.keys(input).some(k => !allowed.includes(k))) fail(400, 'UNKNOWN_FIELD', 'Unexpected request fields.');
    return input;
  };
  if (req.method === 'GET') {
    if (publicRoute) return Response.json(path[0] === 'products' ? await service.forProduct(path[1], query) : await service.forStore(path[1], query), { headers });
    if (customerRoute && path.length === 3 && path[1] === 'orders') return Response.json(await service.forOrder(secret, path[2]), { headers });
    if (vendorRoute && path.length === 2) return Response.json(await service.forVendor(secret, query), { headers });
    if (adminRoute && path.length === 2) return Response.json(await service.forAdmin(secret, query), { headers });
  } else if (req.method === 'POST') {
    if (customerRoute && path.length === 3 && path[1] === 'orders') return Response.json(await service.save(secret, path[2], await fields(['rating', 'body', 'version'])), { headers });
    if (adminRoute && path.length === 4 && ['remove', 'restore'].includes(path[3])) return Response.json(await service.moderate(secret, path[2], path[3] as 'remove' | 'restore', await fields(['version', 'note'])), { headers });
  }
  fail(404, 'NOT_FOUND', 'Endpoint not found.');
}
