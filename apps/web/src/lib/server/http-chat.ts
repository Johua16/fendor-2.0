import type { Database } from './database.ts';
import { body } from './http-input.ts';
import { fail } from './identity.ts';
import { chat, chatAdmin } from './chat.ts';

// Routes (all under /api):
//   customer  GET chat · GET chat/unread · GET chat/:id · POST chat (start) · POST chat/:id/messages · POST chat/:id/report
//   vendor    GET vendor/chat · GET vendor/chat/unread · GET vendor/chat/:id · POST vendor/chat/:id/messages · POST vendor/chat/:id/report
//   admin     GET admin/chat/reports · GET admin/chat/:id · POST admin/chat/reports/:id
function only(input: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(input).some(k => !allowed.includes(k))) fail(400, 'UNKNOWN_FIELD', 'Unexpected request fields.');
  return input;
}
export async function chatResponse(req: Request, path: string[], db: Database, secret: string | undefined, headers: Headers, settings: { outboxKey: string; origin: string }): Promise<Response | null> {
  const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
  if (path[0] === 'admin' && path[1] === 'chat') {
    const service = chatAdmin(db), rest = path.slice(2);
    if (req.method === 'GET' && rest.length === 1 && rest[0] === 'reports') return json(await service.reports(secret));
    if (req.method === 'GET' && rest.length === 1) return json(await service.read(secret, rest[0]));
    if (req.method === 'POST' && rest.length === 2 && rest[0] === 'reports') return json(await service.review(secret, rest[1], only(await body(req), ['decision', 'note'])));
    fail(404, 'NOT_FOUND', 'Endpoint not found.');
  }
  const role = path[0] === 'chat' ? 'customer' : path[0] === 'vendor' && path[1] === 'chat' ? 'vendor' : null;
  if (!role) return null;
  const service = chat(db, settings.outboxKey, settings.origin), rest = path.slice(role === 'customer' ? 1 : 2);
  if (req.method === 'GET') {
    if (rest.length === 0) return json(await service.list(secret, role));
    if (rest.length === 1 && rest[0] === 'unread') return json(await service.unread(secret, role));
    if (rest.length === 1) return json(await service.read(secret, role, rest[0]));
  } else if (req.method === 'POST') {
    if (role === 'customer' && rest.length === 0) return json(await service.start(secret, only(await body(req), ['storeSlug', 'productId', 'message', 'requestId'])), 201);
    if (rest.length === 2 && rest[1] === 'messages') return json(await service.send(secret, role, rest[0], only(await body(req), ['message', 'requestId'])), 201);
    if (rest.length === 2 && rest[1] === 'report') return json(await service.report(secret, role, rest[0], only(await body(req), ['reason'])), 201);
  }
  fail(404, 'NOT_FOUND', 'Endpoint not found.');
}
