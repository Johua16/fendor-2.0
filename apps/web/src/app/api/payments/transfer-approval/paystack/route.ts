import { database } from '@/lib/server/database';
import { config } from '@/lib/server/config';
import { payouts } from '@/lib/server/payouts';
import { paystackSignatureValid } from '@/lib/server/payout-providers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 10;

// Paystack Transfer Approval URL (Dashboard → Developers → Transfer approvals). Paystack asks before
// moving money; we answer 200 only for a transfer Fendora itself initiated, for the exact amount, to
// the vendor's verified recipient, while the payout is still processing. Anything else gets 400, so
// a leaked API key alone cannot pay anyone. Must answer within a few seconds.
export async function POST(request: Request) {
  if (process.env.PAYOUT_AUTOMATED_TRANSFERS !== 'true') return Response.json({ approved: false }, { status: 400 });
  const raw = await request.text();
  // Paystack signs these requests like webhooks; refuse anything unsigned.
  if (!paystackSignatureValid(raw, request.headers)) return Response.json({ approved: false }, { status: 400 });
  let payload: Record<string, unknown> = {};
  try { const parsed = JSON.parse(raw) as Record<string, unknown>; payload = (parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed) as Record<string, unknown>; } catch { return Response.json({ approved: false }, { status: 400 }); }
  try {
    const ok = await payouts(database(), config().outboxKey).approveTransferRequest(payload);
    return Response.json({ approved: ok }, { status: ok ? 200 : 400 });
  } catch { return Response.json({ approved: false }, { status: 400 }); }
}
