import { timingSafeEqual } from 'node:crypto';
import { database } from '@/lib/server/database';
import { opsStatus } from '@/lib/server/ops-status';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Separate from CRON_SECRET so a monitoring credential can be rotated or
// revoked without touching the email/operations worker.  Absent token means
// the endpoint is closed (fail closed), never open.
function authorised(request: Request) {
  const secret = process.env.MONITOR_TOKEN?.trim();
  const supplied = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!secret || secret.length < 32 || supplied.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(supplied), Buffer.from(secret));
}

export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'no-store' };
  if (!authorised(request)) return Response.json({ error: { code: 'UNAUTHORISED', message: 'Monitor access denied.' } }, { status: 401, headers });
  const db = database();
  try {
    const result = await opsStatus(db);
    // 200 for ok, 503 for degraded so simple HTTP monitors alert without parsing.
    return Response.json(result, { status: result.status === 'ok' ? 200 : 503, headers });
  } catch {
    console.error(JSON.stringify({ event: 'ops_status_failed' }));
    return Response.json({ status: 'unavailable' }, { status: 503, headers });
  } finally { await db.close(); }
}
