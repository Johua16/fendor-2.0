// Payout providers. Provider-independent interface over (1) a manual bank transfer made by Fendora
// finance outside the app, (2) Paystack Transfers, (3) an in-memory sandbox for tests.
// Paystack facts this relies on (checked 14 Dec 2026, docs linked in docs/payouts/provider-research.md):
//  - Split payments/subaccounts settle at payment time; they cannot wait for delivery, so they are NOT used.
//  - Transfers are sent from the Paystack balance, need a registered business, take a unique
//    `reference` (safe retry), may need OTP or a Transfer Approval URL, and report
//    transfer.success / transfer.failed / transfer.reversed by signed webhook.
//  - GET /bank/resolve returns the account holder's name for an account number + bank code.
import { paystackWebhookValid } from './payment-providers.ts';

export type PayoutMethod = 'manual_bank_transfer' | 'paystack_transfer' | 'sandbox';
export type ResolvedAccount = { accountName: string };
export type TransferInput = { reference: string; amountKobo: number; recipientCode: string; reason: string };
export type TransferOutcome = { status: 'pending' | 'success' | 'failed' | 'otp' | 'unknown'; transferCode?: string; transferId?: string; providerStatus: string; reason?: string };
export type PayoutWebhook = { eventType: string; key: string; reference: string; payload: Record<string, unknown> };

export class PayoutProviderError extends Error {
  readonly status: number;
  /** true when the provider certainly did not create a transfer (safe to mark failed). */
  readonly definite: boolean;
  constructor(status: number, message: string, definite = false) { super(message); this.status = status; this.definite = definite; }
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? v as Json : {});
function secretKey() {
  const key = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!key) throw new PayoutProviderError(503, 'Paystack is not configured.', true);
  return key;
}
async function paystack(path: string, init: RequestInit = {}) {
  let response: Response;
  try { response = await fetch(`https://api.paystack.co${path}`, { ...init, headers: { Authorization: `Bearer ${secretKey()}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) }, signal: AbortSignal.timeout(15_000) }); }
  catch { throw new PayoutProviderError(504, 'Paystack did not answer in time.'); }
  const body = obj(await response.json().catch(() => ({})));
  // 4xx answers (bad recipient, insufficient balance, duplicate reference) mean nothing was sent; 5xx is ambiguous.
  if (!response.ok || body.status === false) throw new PayoutProviderError(response.status || 502, typeof body.message === 'string' ? body.message.slice(0, 300) : `Paystack request failed (${response.status}).`, response.status >= 400 && response.status < 500);
  return body;
}

// --- sandbox, for tests and local end-to-end runs only ---------------------------------------------
type SandboxTransfer = { reference: string; amountKobo: number; recipientCode: string; status: 'pending' | 'success' | 'failed' | 'reversed' };
export const sandboxBank = {
  transfers: new Map<string, SandboxTransfer>(),
  balanceKobo: 1_000_000_000,
  failNext: null as null | 'definite' | 'timeout',
  accounts: new Map<string, string>([['058:0123456789', 'ADA GIFTS LIMITED'], ['044:0000000001', 'CHIOMA OKAFOR']]),
  reset() { this.transfers.clear(); this.balanceKobo = 1_000_000_000; this.failNext = null; },
};

function sandboxAllowed() {
  return process.env.NODE_ENV !== 'production' && process.env.PAYOUT_SANDBOX === 'true';
}

export function payoutMethod(): PayoutMethod {
  if (process.env.PAYOUT_SANDBOX === 'true') {
    if (!sandboxAllowed()) throw new PayoutProviderError(503, 'The payout sandbox cannot run in production.', true);
    return 'sandbox';
  }
  return process.env.PAYOUT_AUTOMATED_TRANSFERS === 'true' ? 'paystack_transfer' : 'manual_bank_transfer';
}

export async function resolveAccount(bankCode: string, accountNumber: string): Promise<ResolvedAccount | null> {
  if (sandboxAllowed()) { const name = sandboxBank.accounts.get(`${bankCode}:${accountNumber}`); return name ? { accountName: name } : null; }
  if (!process.env.PAYSTACK_SECRET_KEY?.trim()) return null;
  try {
    const body = await paystack(`/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`);
    const name = obj(body.data).account_name;
    return typeof name === 'string' && name.trim() ? { accountName: name.trim().slice(0, 200) } : null;
  } catch { return null; }
}

export async function createRecipient(input: { bankCode: string; accountNumber: string; name: string }): Promise<string> {
  if (sandboxAllowed()) return `RCP_sandbox_${input.bankCode}_${input.accountNumber.slice(-4)}`;
  const body = await paystack('/transferrecipient', { method: 'POST', body: JSON.stringify({ type: 'nuban', name: input.name, account_number: input.accountNumber, bank_code: input.bankCode, currency: 'NGN' }) });
  const code = obj(body.data).recipient_code;
  if (typeof code !== 'string' || !/^RCP_[A-Za-z0-9]+$/.test(code)) throw new PayoutProviderError(502, 'Paystack returned an invalid recipient code.');
  return code;
}

export async function availableBalanceKobo(): Promise<number | null> {
  if (sandboxAllowed()) return sandboxBank.balanceKobo;
  const body = await paystack('/balance');
  const data = Array.isArray(body.data) ? body.data.map(obj) : [];
  const ngn = data.find(d => d.currency === 'NGN');
  return ngn && typeof ngn.balance === 'number' ? ngn.balance : null;
}

function outcome(data: Json): TransferOutcome {
  const status = String(data.status ?? '');
  const mapped: TransferOutcome['status'] = status === 'success' ? 'success' : ['failed', 'reversed', 'rejected', 'abandoned', 'blocked'].includes(status) ? 'failed' : status === 'otp' ? 'otp' : ['pending', 'processing', 'queued', 'received'].includes(status) ? 'pending' : 'unknown';
  return { status: mapped, providerStatus: status || 'unknown', transferCode: typeof data.transfer_code === 'string' ? data.transfer_code : undefined, transferId: data.id === undefined ? undefined : String(data.id), reason: typeof data.reason === 'string' ? data.reason : undefined };
}

export async function initiateTransfer(input: TransferInput): Promise<TransferOutcome> {
  if (sandboxAllowed()) {
    if (sandboxBank.failNext === 'timeout') { sandboxBank.failNext = null; sandboxBank.transfers.set(input.reference, { ...input, status: 'pending' }); throw new PayoutProviderError(504, 'Sandbox timeout after the transfer was created.'); }
    if (sandboxBank.failNext === 'definite') { sandboxBank.failNext = null; throw new PayoutProviderError(400, 'Sandbox rejected the transfer.', true); }
    const existing = sandboxBank.transfers.get(input.reference);
    if (existing) return { status: existing.status === 'reversed' ? 'failed' : existing.status, providerStatus: existing.status, transferCode: `TRF_${input.reference}` };
    if (sandboxBank.balanceKobo < input.amountKobo) throw new PayoutProviderError(400, 'Insufficient sandbox balance.', true);
    sandboxBank.balanceKobo -= input.amountKobo;
    sandboxBank.transfers.set(input.reference, { ...input, status: 'pending' });
    return { status: 'pending', providerStatus: 'pending', transferCode: `TRF_${input.reference}` };
  }
  const body = await paystack('/transfer', { method: 'POST', body: JSON.stringify({ source: 'balance', amount: input.amountKobo, currency: 'NGN', recipient: input.recipientCode, reference: input.reference.toLowerCase(), reason: input.reason.slice(0, 100) }) });
  return outcome(obj(body.data));
}

/** Look a transfer up by our reference. null means the provider has no such transfer. */
export async function verifyTransfer(reference: string): Promise<TransferOutcome | null> {
  if (sandboxAllowed()) { const t = sandboxBank.transfers.get(reference); return t ? { status: t.status === 'reversed' ? 'failed' : t.status, providerStatus: t.status, transferCode: `TRF_${reference}` } : null; }
  try { return outcome(obj((await paystack(`/transfer/verify/${encodeURIComponent(reference.toLowerCase())}`)).data)); }
  catch (error) { if (error instanceof PayoutProviderError && error.status === 404) return null; throw error; }
}

// --- webhooks --------------------------------------------------------------------------------------
/** Same signature rules as customer payments (modern whsec signature or legacy x-paystack-signature). */
export function paystackSignatureValid(rawBody: string, headers: Headers) {
  try { return paystackWebhookValid(rawBody, headers); } catch { return false; }
}
const PAYOUT_EVENTS = new Set(['transfer.success', 'transfer.failed', 'transfer.reversed', 'charge.dispute.create', 'charge.dispute.remind', 'charge.dispute.resolve']);
export function isPayoutEvent(eventType: string) { return PAYOUT_EVENTS.has(eventType); }
/**
 * Parse an already signature-checked Paystack event into the minimum we keep. Recipient bank details
 * that Paystack includes are deliberately dropped.
 */
export function parsePaystackPayoutEvent(rawBody: string): PayoutWebhook | null {
  const event = obj(JSON.parse(rawBody)), type = String(event.event ?? ''), data = obj(event.data);
  if (!PAYOUT_EVENTS.has(type)) return null;
  if (type.startsWith('transfer.')) {
    const reference = String(data.reference ?? '').toUpperCase();
    if (!/^FDP-[A-Z0-9-]{8,60}$/.test(reference)) return null;
    return { eventType: type, reference, key: `${type}:${reference}:${String(data.transfer_code ?? '')}`, payload: { status: data.status ?? null, amount: data.amount ?? null, transferCode: data.transfer_code ?? null, transferId: data.id ?? null, reason: typeof data.reason === 'string' ? data.reason.slice(0, 200) : null } };
  }
  const tx = obj(data.transaction), reference = String(tx.reference ?? '');
  if (!reference) return null;
  return { eventType: type, reference, key: `${type}:${String(data.id ?? reference)}:${String(data.status ?? '')}`, payload: { disputeId: data.id ?? null, status: data.status ?? null, transactionId: tx.id ?? null, refundAmount: data.refund_amount ?? null, resolution: data.resolution ?? null } };
}
