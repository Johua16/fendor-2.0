import { NextResponse, after } from 'next/server';
import { database } from '@/lib/server/database';
import { config } from '@/lib/server/config';
import { vendorPlans } from '@/lib/server/vendor-plans';
import { flushPendingCommunications } from '@/lib/server/communication-runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// Paystack returns vendors here after paying for a plan. The payment is verified with Paystack
// before anything changes; the vendor is sent back to their Plans page with the outcome.
export async function GET(request: Request) {
  const { origin, outboxKey } = config();
  try {
    const result = await vendorPlans(database(), origin, outboxKey).callback(new URL(request.url).searchParams);
    after(() => flushPendingCommunications());
    return NextResponse.redirect(`${origin}/vendor/plans&payment=${result.status}`);
  } catch {
    return NextResponse.redirect(`${origin}/vendor/plans&payment=review`);
  }
}
