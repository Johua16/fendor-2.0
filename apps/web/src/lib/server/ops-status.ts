import type { Sql } from './database.ts';

/**
 * Aggregate, PII-free operational signals for external monitoring.
 * Every value is a count or an age; no identifiers, references, emails or
 * amounts leave the database through this function.  Thresholds are
 * conservative defaults and can be tuned without a code change.
 */
export type OpsSignal = { name: string; value: number; threshold: number; breached: boolean };
export type OpsStatus = { status: 'ok' | 'degraded'; checkedAt: string; signals: OpsSignal[] };

export const OPS_THRESHOLDS = {
  // The Cloudflare cron runs every five minutes; allow three missed runs.
  workerSuccessAgeMinutes: 20,
  mailFailed: 0,
  mailProviderFailures24h: 3,
  webhookFailures: 0,
  stalePaymentAttempts: 0,
  financialHolds: 0,
  overdueAvailability: 5,
} as const;

export async function opsStatus(db: Sql, now = new Date()): Promise<OpsStatus> {
  const row = (await db.query<Record<string, number | null>>(`SELECT
    (SELECT extract(epoch FROM ($1::timestamptz - last_succeeded))/60 FROM worker_health WHERE name='operations') AS "workerSuccessAgeMinutes",
    (SELECT count(*)::int FROM email_outbox WHERE sent_at IS NULL AND attempts>=5 AND next_attempt_at<>'infinity'::timestamptz) AS "mailFailed",
    (SELECT count(*)::int FROM email_outbox WHERE provider_status IN ('failed','complained') AND created_at>=$1::timestamptz - interval '24 hours') AS "mailProviderFailures24h",
    (SELECT count(*)::int FROM payment_webhook_events WHERE status='failed') AS "webhookFailures",
    (SELECT count(*)::int FROM payment_attempts WHERE status IN ('initializing','pending') AND expires_at<=$1::timestamptz) AS "stalePaymentAttempts",
    (SELECT count(*)::int FROM order_requests WHERE financial_hold) AS "financialHolds",
    (SELECT count(*)::int FROM order_requests WHERE state='checking_availability' AND availability_deadline<$1::timestamptz) AS "overdueAvailability"`,
  [now.toISOString()])).rows[0];
  const signals = (Object.keys(OPS_THRESHOLDS) as (keyof typeof OPS_THRESHOLDS)[]).map((name) => {
    const threshold = OPS_THRESHOLDS[name];
    const raw = row[name];
    // A worker that has never succeeded is treated as infinitely stale.
    const value = raw === null || raw === undefined ? (name === 'workerSuccessAgeMinutes' ? Number.POSITIVE_INFINITY : 0) : Number(raw);
    return { name, value: Number.isFinite(value) ? Math.round(value * 10) / 10 : -1, threshold, breached: !Number.isFinite(value) || value > threshold };
  });
  return { status: signals.some((s) => s.breached) ? 'degraded' : 'ok', checkedAt: now.toISOString(), signals };
}
