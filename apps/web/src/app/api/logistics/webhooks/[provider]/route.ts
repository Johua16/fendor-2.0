import { after } from 'next/server';
import { database } from '@/lib/server/database';
import { config } from '@/lib/server/config';
import { ApiError } from '@/lib/server/identity';
import { logisticsEnabled } from '@/lib/server/logistics';
import { logisticsApi } from '@/lib/server/logistics-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;
// Provider path segment -> logistics_providers.id
const PROVIDERS: Record<string, string> = { jamforte: 'jam-forte' };

/** Signed courier webhooks: verified on the raw body, stored once, then applied after the reply. */
export async function POST(request: Request, { params }: { params: Promise<{ provider: string }> }) {
  const providerId = PROVIDERS[(await params).provider];
  if (!providerId || !logisticsEnabled()) return Response.json({ error: 'Not found.' }, { status: 404 });
  const rawBody = await request.text();
  try {
    const service = logisticsApi(database(), config().outboxKey), eventId = await service.acceptWebhook(providerId, rawBody, request.headers);
    if (eventId) after(async () => { try { await service.processWebhook(eventId); } catch { console.error(JSON.stringify({ event: 'logistics_webhook_processing_failed', providerId, eventId })); } });
    return Response.json({ received: true, duplicate: !eventId });
  } catch (error) {
    if (error instanceof ApiError) return Response.json({ error: error.message }, { status: error.status });
    return Response.json({ error: 'Webhook could not be stored.' }, { status: 503 });
  }
}
