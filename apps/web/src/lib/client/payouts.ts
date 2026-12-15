// Vendor earnings and payouts (client side). No bank numbers ever come back from these endpoints.
type ErrorEnvelope = { error?: { code?: string; message?: string } };
export class PayoutsError extends Error { constructor(public status: number, public code: string, message: string) { super(message); } }
async function request<T>(path: string, body?: Record<string, unknown>): Promise<T> {
  const response = await fetch(path, { method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const value = await response.json().catch(() => ({})) as T & ErrorEnvelope;
  if (!response.ok) throw new PayoutsError(response.status, value.error?.code ?? 'REQUEST_FAILED', value.error?.message ?? 'Fendora could not complete this request.');
  return value;
}

export type EarningState = 'earnings_pending' | 'delivery_verified' | 'payout_eligible' | 'payout_processing' | 'payout_paid' | 'payout_on_hold' | 'payout_failed' | 'payout_reversed' | 'order_cancelled' | 'refund_pending' | 'disputed';
/** Plain words for vendors. */
export const VENDOR_STATE: Record<EarningState, { label: string; tone: 'wait' | 'ready' | 'move' | 'done' | 'hold' | 'off' }> = {
  earnings_pending: { label: 'Waiting for delivery', tone: 'wait' },
  delivery_verified: { label: 'Delivered', tone: 'ready' },
  payout_eligible: { label: 'Ready to pay', tone: 'ready' },
  payout_processing: { label: 'On its way to your bank', tone: 'move' },
  payout_paid: { label: 'Paid', tone: 'done' },
  payout_on_hold: { label: 'On hold', tone: 'hold' },
  payout_failed: { label: 'Payment failed: Fendora is fixing it', tone: 'hold' },
  payout_reversed: { label: 'Returned by the bank: Fendora is fixing it', tone: 'hold' },
  order_cancelled: { label: 'Cancelled', tone: 'off' },
  refund_pending: { label: 'Refund in progress', tone: 'hold' },
  disputed: { label: 'Payment disputed', tone: 'hold' },
};
export type VendorEarning = { id: string; orderRef: string; product: string; quantity: number; saleKobo: number; feeKobo: number; earningsKobo: number; adjustmentsKobo: number; state: EarningState; holds: string[]; paidAt: string | null; createdAt: string; deliveryVerifiedAt: string | null };
export type VendorPayout = { id: string; reference: string; amountKobo: number; state: string; requestedAt: string; completedAt: string | null };
export type VendorSummary = {
  totals: { waitingForDeliveryKobo: number; readyKobo: number; onHoldKobo: number; onTheWayKobo: number; paidKobo: number; feesKobo: number; recoveriesKobo: number };
  setup: { agreementPublished: boolean; agreementAccepted: boolean; bankStatus: 'missing' | 'pending_verification' | 'verified'; bankName: string | null; bankLast4: string | null };
  earnings: VendorEarning[]; payouts: VendorPayout[]; recoveries: { id: string; amountKobo: number; reason: string; createdAt: string }[];
};
export type Agreement = { agreement: { id: string; version: number; title: string; body: string; bodySha256: string; publishedAt: string; tiers: { minUnitKobo: number; maxUnitKobo: number | null; rateBps: number }[] } | null; accepted: { accepted_at: string; agreement_version: number } | null; previous?: { agreement_version: number; accepted_at: string } | null };
export type PayoutAccount = { account: { status: 'pending_verification' | 'verified'; bankName: string; last4: string; accountName: string; version: number } | null; lastRejection: string | null };

export const vendorPayoutSummary = () => request<VendorSummary | { enabled: false }>('/api/vendor/payouts/summary');
export const vendorAgreement = () => request<Agreement>('/api/vendor/payouts/agreement');
export const acceptAgreement = (agreementId: string, bodySha256: string) => request<{ accepted: true; version: number }>('/api/vendor/payouts/agreement', { agreementId, bodySha256, accepted: true });
export const payoutBanks = () => request<{ banks: { code: string; name: string }[] }>('/api/vendor/payouts/banks');
export const payoutAccount = () => request<PayoutAccount>('/api/vendor/payouts/account');
export const savePayoutAccount = (input: { bankCode: string; accountNumber: string; accountName: string }) => request<{ status: string; bankName: string; last4: string; resolvedName?: string | null; nameMatches?: boolean | null }>('/api/vendor/payouts/account', input);
export const statementUrl = '/api/vendor/payouts/statement.csv';

// ---------------- admin ----------------
export const adminPayouts = <T>(path: string, body?: Record<string, unknown>) => request<T>(`/api/admin/payouts/${path}`, body);
export type AdminEarning = { id: string; orderId: string; vendorId: string; vendor: string | null; orderState: string; state: EarningState; holds: string[]; holdText: string[]; saleKobo: number; commissionKobo: number; payableKobo: number; customerPaidKobo: number; fendoraSubsidyKobo: number; isTest: boolean; calculation: string; scheduleVersion: number; deliveryVerifiedAt: string | null; deliveryEvidence: string | null; hasShipment: boolean; paymentReference: string | null; payoutReference: string | null; payoutState: string | null; payoutBlock: string | null; version: number; createdAt: string };
export type AdminPayout = { id: string; vendorId: string; vendor: string | null; amountKobo: number; method: string; state: string; reference: string; bankName: string; last4: string; providerStatus: string | null; bankReference: string | null; failureReason: string | null; requestedAt: string; approvedAt: string | null; completedAt: string | null; version: number; requestedBy: string; approvedBy: string | null };
export type AdminOverview = {
  flags: { ledger: boolean; payouts: boolean; arrangementApproved: boolean; automated: boolean; fourEyes: boolean; approverConfigured: boolean; releaseHours: number; method: string };
  earnings: { state: EarningState; count: number; payableKobo: number; commissionKobo: number }[]; ledger: { account: string; balanceKobo: number }[]; payouts: { state: string; count: number; amountKobo: number }[];
  refundExposureKobo: number; refundExposureCount: number; openRecoveriesKobo: number; pendingAccounts: number; agreementPublished: boolean;
};
export type AdminAccount = { id: string; vendorId: string; vendor: string | null; owner: string; bankName: string; last4: string; nameGiven: string; resolvedName: string | null; nameMatches: boolean | null; sharedWithAnotherVendor: boolean; identityDocumentApproved: boolean; identityDocuments: { id: string; status: 'pending' | 'approved' | 'rejected'; uploadedAt: string }[]; status: string; version: number; submittedAt: string };
export type Reconciliation = { ledgerStartedAt: string | null; trialBalanceKobo: number; accounts: { account: string; balanceKobo: number }[]; payoutsPaidKobo: number; payoutBankLedgerKobo: number; payoutsMatchLedger: boolean; issues: Record<string, unknown> };
