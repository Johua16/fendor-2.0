import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEC_2026_POLICIES } from '../src/lib/legal/public-policies-dec-2026.ts';
import { POLICY_SETS, PUBLISHED_POLICY_SET } from '../src/lib/legal/policy-versions.ts';

// Reviewer notes in the 14 Dec 2026 drafts that must be resolved (text changed) before they go live.
const BLOCKERS = [/\[/, /before publication/i, /must be confirmed/i, /subject to\s+confirmation/i, /as actually deployed/i, /once the production cookie inventory is confirmed/i];
function blockers() {
  const found: string[] = [];
  for (const [kind, policy] of Object.entries(DEC_2026_POLICIES)) for (const s of policy.sections) for (const text of [s.body, ...(s.points ?? [])])
    for (const pattern of BLOCKERS) if (pattern.test(text)) found.push(`${kind} / ${s.title}: ${text.match(new RegExp(`.{0,40}${pattern.source}.{0,40}`, 'i'))?.[0]}`);
  if (BLOCKERS.some(p => p.test(POLICY_SETS['dec-2026'].effective))) found.push('effective date not set');
  return found;
}

test('the 14 Dec 2026 drafts can only be published once every reviewer note is resolved', () => {
  const open = blockers();
  if (PUBLISHED_POLICY_SET === 'dec-2026') assert.deepEqual(open, [], 'resolve these before publishing');
  else assert.ok(open.length > 0, 'all notes resolved: the drafts are ready for the founder to approve');
});

test('the drafts keep the founder commission and consumer-rights wording', () => {
  const vendors = JSON.stringify(DEC_2026_POLICIES.vendors);
  assert.match(vendors, /10% where Product Price is up to and including NGN 100,000 \(including Product Prices below NGN 1,000\); it is 3% where Product Price exceeds NGN 100,000/);
  assert.match(JSON.stringify(DEC_2026_POLICIES.terms), /does not remove statutory rights|Nothing here establishes a blanket “no refund” rule/);
  for (const kind of ['terms', 'privacy', 'refunds', 'vendors'] as const) assert.ok(DEC_2026_POLICIES[kind].sections.length >= 10, kind);
});
