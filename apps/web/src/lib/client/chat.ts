export type ChatRole = 'customer' | 'vendor';
export type ChatStore = { name: string; slug: string };
export type ChatProduct = { id: string; title: string } | null;
export type ChatSummary = { id: string; status: 'open' | 'closed'; store: ChatStore; customer: string; product: ChatProduct; preview: string; lastMessageAt: string; unread: boolean; awaitingReply?: boolean };
export type ChatMessage = { id: string; mine?: boolean; from: 'customer' | 'vendor'; body: string; masked: boolean; createdAt: string };
export type ChatThread = { id: string; status: 'open' | 'closed'; closedReason: string | null; store: ChatStore; customer: string; product: ChatProduct; reported?: boolean; messages: ChatMessage[] };
export type ChatReport = { id: string; conversationId: string; reportedBy: ChatRole; automatic?: boolean; reason: string; status: 'open' | 'dismissed' | 'actioned'; reviewNote: string | null; createdAt: string; reviewedAt: string | null; conversationStatus: 'open' | 'closed'; store: ChatStore; customer: string; product: ChatProduct };
type ErrorEnvelope = { error?: { code?: string; message?: string } };

export class ChatError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}
async function request<T>(path: string, body?: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', signal, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const payload = await response.json().catch(() => ({})) as T & ErrorEnvelope;
  if (!response.ok) throw new ChatError(response.status, payload.error?.code ?? 'REQUEST_FAILED', payload.error?.message ?? 'Fendora could not complete this request.');
  return payload;
}
const base = (role: ChatRole) => role === 'customer' ? '/api/chat' : '/api/vendor/chat';

export const listChats = (role: ChatRole, signal?: AbortSignal) => request<{ conversations: ChatSummary[] }>(base(role), undefined, signal);
export const getChat = (role: ChatRole, id: string, signal?: AbortSignal) => request<ChatThread>(`${base(role)}/${encodeURIComponent(id)}`, undefined, signal);
export const startChat = (input: { storeSlug?: string; productId?: string; message: string; requestId: string }) => request<{ id: string; masked: boolean }>('/api/chat', input);
export const sendChat = (role: ChatRole, id: string, message: string, requestId: string) => request<{ id: string; masked: boolean }>(`${base(role)}/${encodeURIComponent(id)}/messages`, { message, requestId });
export const reportChat = (role: ChatRole, id: string, reason: string) => request<{ id: string; status: 'open' }>(`${base(role)}/${encodeURIComponent(id)}/report`, { reason });

export const listChatReports = (signal?: AbortSignal) => request<{ reports: ChatReport[] }>('/api/admin/chat/reports', undefined, signal);
export const getReportedChat = (id: string, signal?: AbortSignal) => request<ChatThread>(`/api/admin/chat/${encodeURIComponent(id)}`, undefined, signal);
export const reviewChatReport = (id: string, decision: 'dismiss' | 'close' | 'reopen', note: string) => request<{ id: string; decision: string; conversationStatus: string }>(`/api/admin/chat/reports/${encodeURIComponent(id)}`, { decision, note });
export const unreadChats = (role: ChatRole, signal?: AbortSignal) => request<{ unread: number; latestAt: string | null }>(`${base(role)}/unread`, undefined, signal);
