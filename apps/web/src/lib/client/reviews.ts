import { MarketplaceApiError } from './marketplace';

export type ReviewSummary = { average: number | null; count: number; breakdown: Record<'1' | '2' | '3' | '4' | '5', number> };
export type PublicReview = { id: string; rating: number; body: string; author: string; createdAt: string; edited: boolean; product?: { id: string; title: string } };
export type ReviewPage = { summary: ReviewSummary; reviews: PublicReview[]; nextCursor: string | null };
export type OwnReview = { id: string; rating: number; body: string; status: 'published' | 'removed'; version: number; createdAt: string; updatedAt: string };
export type OrderReviewState = { eligible: boolean; reason: string | null; product: { id: string; title: string }; review: OwnReview | null };
export type AdminReview = PublicReview & { orderId: string; status: 'published' | 'removed'; version: number; moderationNote: string | null; vendor: { name: string; storeSlug: string } };

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...init, credentials: 'same-origin', headers: init?.body ? { 'Content-Type': 'application/json' } : undefined });
  const payload = await response.json().catch(() => ({})) as T & { error?: { code?: string; message?: string } };
  if (!response.ok) throw new MarketplaceApiError(response.status, payload.error?.code ?? 'REQUEST_FAILED', payload.error?.message ?? 'Fendora could not complete this request.');
  return payload;
}
const more = (after?: string | null) => after ? `?after=${encodeURIComponent(after)}` : '';

export const getProductReviews = (id: string, after?: string | null, signal?: AbortSignal) => requestJson<ReviewPage>(`/api/products/${encodeURIComponent(id)}/reviews${more(after)}`, { signal });
export const getStoreReviews = (slug: string, after?: string | null, signal?: AbortSignal) => requestJson<ReviewPage>(`/api/stores/${encodeURIComponent(slug)}/reviews${more(after)}`, { signal });
export const getVendorReviews = (signal?: AbortSignal) => requestJson<ReviewPage>('/api/vendor/reviews', { signal });
export const getOrderReview = (orderId: string, signal?: AbortSignal) => requestJson<OrderReviewState>(`/api/reviews/orders/${encodeURIComponent(orderId)}`, { signal });
export const saveOrderReview = (orderId: string, input: { rating: number; body: string; version?: number }) =>
  requestJson<{ review: OwnReview }>(`/api/reviews/orders/${encodeURIComponent(orderId)}`, { method: 'POST', body: JSON.stringify(input) });
export const listAdminReviews = (status: 'published' | 'removed', after?: string | null) =>
  requestJson<{ reviews: AdminReview[]; nextCursor: string | null }>(`/api/admin/reviews?status=${status}${after ? `&after=${encodeURIComponent(after)}` : ''}`);
export const moderateReview = (id: string, action: 'remove' | 'restore', version: number, note: string) =>
  requestJson<{ review: { id: string; status: string; version: number } }>(`/api/admin/reviews/${encodeURIComponent(id)}/${action}`, { method: 'POST', body: JSON.stringify({ version, note }) });
