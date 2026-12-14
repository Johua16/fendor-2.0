import { randomUUID } from 'node:crypto';
import type { Sql } from './database.ts';
import { currentPolicies } from '../legal/policy-versions.ts';

export type AcceptanceMeta = { ip?: string | null; userAgent?: string | null };
type Policy = 'terms' | 'privacy' | 'vendor_terms';

/** Record that a user ticked a policy checkbox, against the policy versions the site shows right now.
 * The server decides the version, never the browser. Until migration 028 is applied the record is
 * skipped (logged) so sign-up keeps working; it never blocks or undoes the surrounding transaction. */
export async function recordPolicyAcceptance(tx: Sql, userId: string, policies: Policy[], source: 'signup' | 'vendor_application', text: string, meta: AcceptanceMeta = {}) {
  const v = currentPolicies();
  const version: Record<Policy, string> = { terms: v.terms, privacy: v.privacy, vendor_terms: v.vendorTerms };
  await tx.query('SAVEPOINT policy_acceptance');
  try {
    for (const policy of policies) await tx.query('INSERT INTO policy_acceptances(id,user_id,policy,version,source,acceptance_text,ip_address,user_agent) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
      [randomUUID(), userId, policy, version[policy], source, text, meta.ip?.slice(0, 64) ?? null, meta.userAgent?.slice(0, 300) ?? null]);
    await tx.query('RELEASE SAVEPOINT policy_acceptance');
  } catch (error) {
    await tx.query('ROLLBACK TO SAVEPOINT policy_acceptance');
    if ((error as { code?: string }).code !== '42P01') throw error;
    console.error(JSON.stringify({ event: 'policy_acceptance_skipped', reason: 'migration 028 not applied' }));
  }
}
export function requestMeta(req: Request): AcceptanceMeta {
  return { ip: req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null, userAgent: req.headers.get('user-agent') };
}
