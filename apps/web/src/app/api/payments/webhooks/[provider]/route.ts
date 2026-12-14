import { database } from '@/lib/server/database';
import { config } from '@/lib/server/config';
import { onlinePayments } from '@/lib/server/online-payments';
import { verifyWebhook, type PaymentProvider } from '@/lib/server/payment-providers';
import { isPayoutEvent, parsePaystackPayoutEvent, paystackSignatureValid } from '@/lib/server/payout-providers';
import { payouts } from '@/lib/server/payouts';
import { flushPendingCommunications } from '@/lib/server/communication-runtime';
import { after } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;
const supported = new Set(['paystack', 'flutterwave', 'paypal']);

export async function POST(request: Request, { params }: { params: Promise<{ provider: string }> }) {
  const provider = (await params).provider;
  if (!supported.has(provider)) return Response.json({ error: 'Unsupported provider.' }, { status: 404 });
  const rawBody = await request.text();
  // Transfer (vendor payout) and dispute events: stored once, then confirmed with Paystack by reference before anything changes.
  if (provider === 'paystack') {
    let type = '';
    try { type = String((JSON.parse(rawBody) as { event?: unknown }).event ?? ''); } catch { /* handled below */ }
    if (isPayoutEvent(type)) {
      if (!paystackSignatureValid(rawBody, request.headers)) return Response.json({ error: 'Webhook could not be verified.' }, { status: 401 });
      const payoutEvent = parsePaystackPayoutEvent(rawBody);
      if (!payoutEvent || process.env.PAYOUT_LEDGER_ENABLED !== 'true') return Response.json({ received: true });
      try {
        const service = payouts(database(), config().outboxKey), eventId = await service.acceptWebhook('paystack', payoutEvent);
        if (!eventId) return Response.json({ error: 'Webhook could not be stored.' }, { status: 503 });
        after(async () => { try { await service.processWebhook(eventId); } catch { console.error(JSON.stringify({ event: 'payout_webhook_processing_failed', eventId })); } });
        return Response.json({ received: true });
      } catch { return Response.json({ error: 'Webhook could not be stored.' }, { status: 503 }); }
    }
  }
  let event;
  try { event = await verifyWebhook(provider as PaymentProvider, rawBody, request.headers); }
  catch { return Response.json({ error: 'Webhook could not be verified.' }, { status: 401 }); }
  if (!event) return Response.json({ received: true });
  try {
    const service = onlinePayments(database(), config().origin), eventId = await service.acceptWebhook(provider as PaymentProvider, event);
    if (!eventId) return Response.json({ error: 'Webhook could not be stored.' }, { status: 503 });
    after(async()=>{try { await service.processWebhook(eventId); await flushPendingCommunications(); } catch { console.error(JSON.stringify({event:'payment_webhook_processing_failed',provider,eventId})); }});
    return Response.json({ received: true });
  } catch {
    return Response.json({ error: 'Webhook could not be stored.' }, { status: 503 });
  }
}
