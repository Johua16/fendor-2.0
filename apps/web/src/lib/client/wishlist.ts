import type { CatalogueProduct } from './marketplace';
import type { SavedItem } from './saved';

// Account wishlist and back-in-stock alerts. Signed-out visitors keep the device-only saved list;
// once signed in, device items are copied to the account so they follow the customer everywhere.
export type WishlistEntry = { productId: string; savedAt: string; product: CatalogueProduct | null };
export type WishlistResponse = { items: WishlistEntry[]; restockAlerts: string[] };
type ErrorEnvelope = { error?: { code?: string; message?: string } };

export class WishlistApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}

async function call<T>(path: string, body?: unknown, fetcher: typeof fetch = fetch): Promise<T> {
  const response = await fetcher(path, body === undefined ? { credentials: 'same-origin' } : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const payload = await response.json().catch(() => ({})) as T & ErrorEnvelope;
  if (!response.ok) throw new WishlistApiError(response.status, payload.error?.code ?? 'REQUEST_FAILED', payload.error?.message ?? 'Fendora could not update your wishlist.');
  return payload;
}

export const getWishlist = (fetcher?: typeof fetch) => call<WishlistResponse>('/api/wishlist', undefined, fetcher);
export const addToWishlist = (productId: string, fetcher?: typeof fetch) => call<{ productId: string; saved: boolean }>('/api/wishlist', { productId }, fetcher);
export const removeFromWishlist = (productId: string, fetcher?: typeof fetch) => call<{ productId: string; saved: boolean }>('/api/wishlist/remove', { productId }, fetcher);
export const requestRestockAlert = (productId: string, fetcher?: typeof fetch) => call<{ productId: string; restockAlert: boolean }>('/api/restock-alerts', { productId }, fetcher);
export const cancelRestockAlert = (productId: string, fetcher?: typeof fetch) => call<{ productId: string; restockAlert: boolean }>('/api/restock-alerts/cancel', { productId }, fetcher);

/** Copies device-saved catalogue products to the account. Returns the ids that are safe to clear locally. */
export async function uploadDeviceSaved(items: SavedItem[], fetcher?: typeof fetch) {
  const done: string[] = [];
  for (const item of items) {
    const productId = item.productId ?? '';
    if (!/^[0-9a-f-]{36}$/i.test(productId)) { done.push(item.id); continue; }
    try { await addToWishlist(productId, fetcher); done.push(item.id); }
    // A listing that is no longer live cannot be saved; drop it instead of retrying forever.
    catch (error) { if (error instanceof WishlistApiError && error.status === 404) done.push(item.id); else if (error instanceof WishlistApiError && error.code === 'WISHLIST_FULL') break; else throw error; }
  }
  return done;
}

/** Shapes an account entry like a device-saved item so existing cart helpers can use it. */
export function entryToSavedItem(entry: WishlistEntry): SavedItem | null {
  const product = entry.product;
  if (!product) return null;
  const visual = product.category === 'fashion' ? { art: 'fashion', tint: '#d8ded8' } : product.category === 'home' ? { art: 'tea', tint: '#ead9cc' } : { art: 'bag', tint: '#ead8c6' };
  return { id: product.variantId, productId: product.id, variantId: product.variantId, name: product.title, vendor: product.vendor?.name ?? 'Approved Fendora vendor', priceKobo: product.priceKobo, oldPriceKobo: product.compareAtKobo ?? undefined, imagePath: product.imagePath, option: 'Standard finish', ...visual };
}
