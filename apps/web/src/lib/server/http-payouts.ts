import type { Database } from './database.ts';
import { body } from './http-input.ts';
import { fail } from './identity.ts';
import { payouts } from './payouts.ts';
import { payoutFlags } from './payout-ledger.ts';
// Vendor earnings and payout routes. Return null for paths they do not own.
// Reads work once migration 027 is applied; every money step also needs PAYOUTS_ENABLED and
// PAYOUT_PROVIDER_ARRANGEMENT_APPROVED (see docs/payouts/runbook.md). Bank numbers are never returned.
//  Vendor GET  /api/vendor/payouts/summary | statement.csv | agreement | agreement.txt | banks | account
//         POST /api/vendor/payouts/agreement          {agreementId,bodySha256,accepted}
//         POST /api/vendor/payouts/account            {bankCode,accountNumber,accountName}
//  Admin  GET  /api/admin/payouts/overview | earnings?state=&vendorId= | earnings/:id | payouts?state= | accounts?status= | reconciliation | export.csv | agreement-draft
//         POST /api/admin/payouts/orders/:orderId/verify-delivery   {method,evidenceUploadIds,evidenceChecked,note,exceptionApproved?}
//         POST /api/admin/payouts/earnings/:id/holds               {kind,reason}
//         POST /api/admin/payouts/holds/:id/release                {note}
//         POST /api/admin/payouts/earnings/:id/refund-allocation   {amountKobo,kind,bearer?,note,requestKey}
//         POST /api/admin/payouts/earnings/:id/clear-block         {note,bankChecked}
//         POST /api/admin/payouts/adjustments/:id/waive            {note}
//         POST /api/admin/payouts/accounts/:id/review              {version,decision,note,identityChecked?,documentedException?,idNameMatches?}
//         POST /api/admin/payouts/payouts                          {vendorId,requestKey}
//         POST /api/admin/payouts/payouts/:id/approve              {version,fundsConfirmed?,note?}
//         POST /api/admin/payouts/payouts/:id/paid                 {version,bankReference,bankTransferChecked,note?}
//         POST /api/admin/payouts/payouts/:id/failed               {version,reason}
//         POST /api/admin/payouts/payouts/:id/cancel               {version,reason}
//         POST /api/admin/payouts/payouts/:id/reconcile            {}
//         POST /api/admin/payouts/payouts/:id/retry                {}
//         POST /api/admin/payouts/accounts/:id/request-id          {}  (ask the vendor to upload their ID)
//         POST /api/admin/payouts/agreement/publish                {confirm,legalReviewReference,noticeDays?}
const POST_FIELDS: Record<string, string[]> = {
  'verify-delivery': ['method', 'evidenceUploadIds', 'evidenceChecked', 'note', 'exceptionApproved'],
  holds: ['kind', 'reason'], release: ['note'], 'refund-allocation': ['amountKobo', 'kind', 'bearer', 'note', 'requestKey'],
  'clear-block': ['note', 'bankChecked'], waive: ['note'], review: ['version', 'decision', 'note', 'identityChecked', 'documentedException', 'idNameMatches'],
  'request-id': [],
  approve: ['version', 'fundsConfirmed', 'note'], paid: ['version', 'bankReference', 'bankTransferChecked', 'note'], failed: ['version', 'reason'], cancel: ['version', 'reason'], reconcile: [], retry: [],
};
export async function payoutsResponse(req: Request, path: string[], db: Database, secret: string | undefined, headers: Headers, settings: { outboxKey: string; origin?: string }): Promise<Response | null> {
  const vendor = path[0] === 'vendor' && path[1] === 'payouts', admin = path[0] === 'admin' && path[1] === 'payouts';
  if (!vendor && !admin) return null;
  const service = payouts(db, settings.outboxKey, settings.origin ?? ''), p = path.slice(2), json = (v: unknown) => Response.json(v, { headers });
  // Ledger switched off: the pages show their "not switched on" view and nothing touches the 027 tables,
  // so this build is safe to deploy before migration 027 is applied.
  if (!payoutFlags().ledger) {
    if (req.method === 'GET' && p.length === 1 && (p[0] === 'summary' || p[0] === 'overview')) return json({ enabled: false });
    fail(503, 'PAYOUT_LEDGER_OFF', 'Vendor earnings are not switched on yet.');
  }
  const fields = async (allowed: string[]) => {
    const input = await body(req);
    if (Object.keys(input).some(k => !allowed.includes(k))) fail(400, 'UNKNOWN_FIELD', 'Unexpected request fields.');
    return input;
  };
  const csv = (content: string, name: string) => new Response(content, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
  if (vendor) {
    if (req.method === 'GET' && p.length === 1) {
      if (p[0] === 'summary') return json(await service.vendorSummary(secret));
      if (p[0] === 'statement.csv') return csv(await service.vendorStatementCsv(secret), 'fendora-earnings-statement.csv');
      if (p[0] === 'agreement.txt') { const copy = await service.agreementCopy(secret); return new Response(copy.text, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename="fendora-vendor-agreement-v${copy.version}.txt"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } }); }
      if (p[0] === 'agreement') return json(await service.vendorAgreement(secret));
      if (p[0] === 'banks') return json({ banks: service.banks() });
      if (p[0] === 'account') return json(await service.payoutAccount(secret));
    }
    if (req.method === 'POST' && p.length === 1) {
      if (p[0] === 'agreement') return json(await service.acceptAgreement(secret, await fields(['agreementId', 'bodySha256', 'accepted']), { ip: req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null, userAgent: req.headers.get('user-agent') }));
      if (p[0] === 'account') return json(await service.submitPayoutAccount(secret, await fields(['bankCode', 'accountNumber', 'accountName'])));
    }
    fail(404, 'NOT_FOUND', 'Endpoint not found.');
  }
  const query = new URL(req.url).searchParams;
  if (req.method === 'GET') {
    if (p.length === 1) {
      switch (p[0]) {
        case 'overview': return json(await service.overview(secret));
        case 'earnings': return json(await service.adminEarnings(secret, query));
        case 'payouts': return json(await service.adminPayouts(secret, query));
        case 'accounts': return json(await service.accounts(secret, query.get('status') === 'verified' ? 'verified' : query.get('status') === 'rejected' ? 'rejected' : 'pending_verification'));
        case 'reconciliation': return json(await service.reconciliation(secret));
        case 'export.csv': return csv(await service.exportCsv(secret), 'fendora-payout-ledger.csv');
        case 'agreement-draft': return json(await service.draftAgreement(secret));
      }
    }
    if (p.length === 2 && p[0] === 'earnings') return json(await service.earningDetail(secret, p[1]));
  } else if (req.method === 'POST') {
    if (p.length === 1 && p[0] === 'payouts') return json(await service.createPayout(secret, await fields(['vendorId', 'requestKey'])));
    if (p.length === 2 && p[0] === 'agreement' && p[1] === 'publish') return json(await service.publishAgreement(secret, await fields(['confirm', 'legalReviewReference', 'noticeDays'])));
    if (p.length === 3) {
      const [kind, id, action] = p;
      if (kind === 'orders' && action === 'verify-delivery') return json(await service.verifyDelivery(secret, id, await fields(POST_FIELDS[action])));
      if (kind === 'earnings' && action === 'holds') return json(await service.placeHold(secret, id, await fields(POST_FIELDS.holds)));
      if (kind === 'holds' && action === 'release') return json(await service.releaseHold(secret, id, await fields(POST_FIELDS.release)));
      if (kind === 'earnings' && action === 'refund-allocation') return json(await service.allocateRefund(secret, id, await fields(POST_FIELDS[action])));
      if (kind === 'earnings' && action === 'clear-block') return json(await service.clearPayoutBlock(secret, id, await fields(POST_FIELDS[action])));
      if (kind === 'adjustments' && action === 'waive') return json(await service.waiveRecovery(secret, id, await fields(POST_FIELDS.waive)));
      if (kind === 'accounts' && action === 'request-id') { await fields(POST_FIELDS['request-id']); return json(await service.requestIdDocument(secret, id)); }
      if (kind === 'accounts' && action === 'review') return json(await service.reviewAccount(secret, id, await fields(POST_FIELDS.review)));
      if (kind === 'payouts' && POST_FIELDS[action]) {
        const input = await fields(POST_FIELDS[action]);
        switch (action) {
          case 'approve': return json(await service.approvePayout(secret, id, input));
          case 'paid': return json(await service.recordManualPaid(secret, id, input));
          case 'failed': return json(await service.markFailed(secret, id, input));
          case 'cancel': return json(await service.cancelPayout(secret, id, input));
          case 'reconcile': return json(await service.reconcilePayout(secret, id));
          case 'retry': return json(await service.retryTransfer(secret, id));
        }
      }
    }
  }
  fail(404, 'NOT_FOUND', 'Endpoint not found.');
}
