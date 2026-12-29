export type CatalogueProduct = {
// Catalogue products are priced by the server.
  id: string;
  title: string;
  description: string;
  category: string;
  imagePath: string | null;
  /** Extra images after the cover, in the vendor's order. Older API responses may omit it. */
  galleryPaths?: string[];
  variantId: string;
  priceKobo: number;
  /** Optional crossed-out "was" price; only set when higher than priceKobo. */
  compareAtKobo?: number | null;
  currency: 'NGN';
  /** 'out_of_stock' when nothing unreserved is left; quantities stay private. */
  availability: 'confirmation_required' | 'out_of_stock';
  /** False while the vendor has switched their store to closed. Older responses omit it (open). */
  vendorOpen?: boolean;
  vendor: { name: string; storeSlug: string };
  /** Present only once the ratings feature is live; null means no published reviews yet. */
  rating?: { average: number; count: number } | null;
  /** Live flash sale: priceKobo is already the sale price and compareAtKobo the regular price. */
  flashSale?: null | { id: string; title: string; percentOff: number; endsAt: string; fundedBy: 'vendor' | 'fendora' };
};
export type PublicStore = { name: string; slug: string; verifiedSince: string | null; headline?: string; tagline?: string; story?: string; accent?: string | null; logoPath?: string | null; bannerPath?: string | null };
export type StoreProduct = CatalogueProduct & { badge?: 'bestseller' | 'new' | null };
export type StoreBranding = { headline: string; tagline: string; story: string; accent: string | null; logoPath: string | null; bannerPath: string | null; version: number };
export type VendorProduct=CatalogueProduct&{status:'draft'|'under_review'|'approved'|'paused'|'rejected';version:number;reviewNote:string|null;sku:string;stockQuantity:number;reservedQuantity:number};

export type OrderRequest = {
  id: string;
  productVariantId: string;
  quantity: number;
  state: 'draft' | 'checking_availability' | 'reserved' | 'awaiting_payment' | 'confirmed' | 'preparing' | 'ready_for_dispatch' | 'out_for_delivery' | 'delivered' | 'unavailable' | 'cancelled' | 'delivery_failed' | 'returned' | 'refunded';
  version: number;
  product: { title: string; imagePath: string | null; unitPriceKobo: number; currency: 'NGN'; productVersion: number };
  giftDetails: { recipientName?: string; occasion?: string; relationship?: string; giftMessage?: string; packagingPreference?: string; packagingId?:string };
  reservationExpiresAt: string | null;
  reservationExpired: boolean;
  financialHold?: boolean;
  fundsRecorded?: boolean;
  orderConfirmed: boolean;
  quoteId?: string | null;
  acceptedQuoteId?: string | null;
  totalKobo?: number | null;
  archivedAt?: string | null;
  archiveNote?: string | null;
};

export type CheckoutSummary = {
  orderId: string;
  version: number;
  state: OrderRequest['state'];
  quote: null | { id: string; details: { productSubtotalKobo: number; packagingKobo: number; deliveryKobo: number; totalKobo: number; currency: 'NGN'; fulfilmentPlan: string; fulfilmentChecked: true; discountKobo?: number; promoCode?: string; flashSale?: { title: string; percentOff: number; savedKobo: number } } };
  acceptedQuoteId: string | null;
  orderConfirmed: boolean;
  financialHold?: boolean;
  reservationExpiresAt: string | null;
  reservationActive: boolean;
  fundsRecorded: boolean;
  netReceivedKobo: string;
  refundedKobo: string;
  paymentInstructions?: null | { bankName: string; accountName: string; accountNumber: string };
  reviewMode?: boolean;
  paymentProviders?: Array<'paystack'|'flutterwave'|'paypal'>;
  latestPayment?: null | { provider: 'paystack'|'flutterwave'|'paypal'; status: 'initializing'|'pending'|'succeeded'|'failed'|'cancelled'; updatedAt: string };
  receipt?: null | { id: string; received_kobo: string; provider: 'paystack'|'flutterwave'|'paypal'|null; verified_at: string|null };
};

export type DeliveryZone = { id: string; name: string; state: string; city: string; version: number };
export type PackagingOption = {id:string;name:string;priceKobo:string};
export const listPackagingOptions=()=>requestJson<{options:PackagingOption[]}>('/api/packaging-options');
export const calculateOrderTotal=(id:string,version:number,packagingId:string,promoCode?:string)=>requestJson(`/api/orders/${encodeURIComponent(id)}/auto-quote`,{method:'POST',body:JSON.stringify({version,packagingId,...(promoCode?{promoCode}:{})})});
export type DeliveryPlan = { landmark?: string; deliveryMode?: 'standard' | 'scheduled' | 'surprise'; preferredTime?: string; contactBeforeArrival?: 'recipient' | 'sender'; senderPhone?: string; photoConsent?: boolean; mapLocation?: string; recipientShared?: boolean };
export type RecipientLocationStatus = { area: string; open: boolean; shared: boolean };
export const createLocationLink = (id: string) => requestJson<{ token: string }>(`/api/logistics/orders/${encodeURIComponent(id)}/location-link`, { method: 'POST', body: '{}' });
export const shareRecipientLocation = (token: string, point?: { latitude: number; longitude: number; accuracy: number }) => requestJson<RecipientLocationStatus>('/api/logistics/recipient-location', { method: 'POST', body: JSON.stringify({ token, ...point }) });
export type DeliveryDetails = DeliveryPlan & { zoneId:string; recipientName: string; phone: string; address: string; instructions: string; state: string; city: string; country: 'NG'; deliveryDate: string | null; proofId: string | null; trackingReference: string | null; attempts: number };
export type OrderHistoryEvent = { id: string; from_state: string; to_state: string; event_type: string; order_version: number; created_at: string };

type ErrorEnvelope = { error?: { code?: string; message?: string } };

export class MarketplaceApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: 'same-origin',
    headers: init?.body ? { 'Content-Type': 'application/json', ...init.headers } : init?.headers,
  });
  const payload = await response.json().catch(() => ({})) as T & ErrorEnvelope;
  if (!response.ok) {
    throw new MarketplaceApiError(response.status, payload.error?.code ?? 'REQUEST_FAILED', payload.error?.message ?? 'Fendor could not complete this request.');
  }
  return payload;
}

export type ProductSort = 'default' | 'newest' | 'popular' | 'price_asc' | 'price_desc' | 'rating';
export type ProductFilters = { q?: string; category?: string; limit?: number; after?: string; sort?: ProductSort; minPriceKobo?: number; maxPriceKobo?: number; minRating?: number };
export async function listProducts(filters: ProductFilters, signal?: AbortSignal) {
  const params = new URLSearchParams({ limit: String(filters.limit ?? 50) });
  if (filters.q) params.set('q', filters.q);
  if (filters.category) params.set('category', filters.category);
  if (filters.after) params.set('after', filters.after);
  if (filters.sort && filters.sort !== 'default') params.set('sort', filters.sort);
  if (filters.minPriceKobo !== undefined) params.set('minPriceKobo', String(filters.minPriceKobo));
  if (filters.maxPriceKobo !== undefined) params.set('maxPriceKobo', String(filters.maxPriceKobo));
  if (filters.minRating) params.set('minRating', String(filters.minRating));
  return requestJson<{ products: CatalogueProduct[]; nextCursor: string | null; ratingsAvailable?: boolean }>(`/api/products?${params}`, { signal });
}

export async function getStore(slug: string, after?: string, signal?: AbortSignal) {
  const params = new URLSearchParams({ limit: '50' });
  if (after) params.set('after', after);
  return requestJson<{ store: PublicStore; products: StoreProduct[]; nextCursor: string | null; viewerOwnsStore?: boolean }>(`/api/stores/${encodeURIComponent(slug)}?${params}`, { signal });
}

export async function listStores(signal?: AbortSignal) {
  return requestJson<{ stores: (PublicStore & { productCount: number })[] }>('/api/stores', { signal });
}

export async function getProduct(id: string, signal?: AbortSignal) {
  return requestJson<{ product: CatalogueProduct }>(`/api/products/${encodeURIComponent(id)}`, { signal });
}
export async function listVendorProducts(signal?:AbortSignal){return requestJson<{products:VendorProduct[];nextCursor:string|null}>('/api/vendor/products?limit=50',{signal});}
export async function createVendorProduct(input:{title:string;description:string;category:string;imagePath:string|null;galleryPaths?:string[];priceKobo:number;compareAtKobo?:number|null;stockQuantity:number}){return requestJson<{product:VendorProduct}>('/api/vendor/products',{method:'POST',body:JSON.stringify(input)});}
export async function editVendorProduct(id:string,input:{version:number;title:string;description:string;category:string;imagePath:string|null;galleryPaths?:string[];priceKobo:number;compareAtKobo?:number|null;stockQuantity:number}){return requestJson<{product:VendorProduct}>(`/api/vendor/products/${encodeURIComponent(id)}/edit`,{method:'POST',body:JSON.stringify(input)});}
export async function submitVendorProduct(id:string,version:number){return requestJson<{product:VendorProduct}>(`/api/vendor/products/${encodeURIComponent(id)}/submit`,{method:'POST',body:JSON.stringify({version})});}
export async function pauseVendorProduct(id:string,version:number){return requestJson<{product:VendorProduct}>(`/api/vendor/products/${encodeURIComponent(id)}/pause`,{method:'POST',body:JSON.stringify({version})});}
export async function listVendorOrders(signal?:AbortSignal){return requestJson<{orders:OrderRequest[];nextCursor:string|null}>('/api/vendor/orders?limit=50',{signal});}
export async function vendorOrderAction(id:string,version:number,action:'reserve'|'decline'|'prepare'|'ready'){return requestJson<{order?:OrderRequest;orderId?:string;state:string;version:number}>(`/api/vendor/orders/${encodeURIComponent(id)}/${action}`,{method:'POST',body:JSON.stringify(action==='prepare'||action==='ready'?{version,note:action==='prepare'?'Vendor started preparing the verified order.':'Vendor confirmed the order is ready for Fendor dispatch.'}:{version})});}
export async function uploadProductImage(file:File){const response=await fetch('/api/uploads?purpose=product',{method:'POST',credentials:'same-origin',headers:{'Content-Type':file.type},body:file});const value=await response.json().catch(()=>({})) as {id?:string;imagePath?:string;status?:string;error?:{message?:string}};if(!response.ok)throw new MarketplaceApiError(response.status,'UPLOAD_FAILED',value.error?.message??'Fendor could not upload this image.');return value as {id:string;imagePath:string;status:'pending'};}
export type VendorProfile={user_id:string;document_id:string|null;window_start:string;window_end:string;version:number;phone:string;backupPhone:string;pickupAddress:string};
export async function getVendorProfile(){return requestJson<VendorProfile|null>('/api/vendor/profile');}
export type StoreStatus={open:boolean;version:number;updatedAt:string|null};
export async function getStoreStatus(){return requestJson<StoreStatus>('/api/vendor/store-status');}
export async function saveStoreStatus(input:{open:boolean;version:number}){return requestJson<{open:boolean;version:number}>('/api/vendor/store-status',{method:'POST',body:JSON.stringify(input)});}
export async function uploadVendorDocument(file:File){const response=await fetch('/api/uploads?purpose=document',{method:'POST',credentials:'same-origin',headers:{'Content-Type':file.type},body:file});const value=await response.json().catch(()=>({})) as {id?:string;status?:string;error?:{message?:string}};if(!response.ok)throw new MarketplaceApiError(response.status,'UPLOAD_FAILED',value.error?.message??'Fendor could not upload this document.');return value as {id:string;status:'pending'};}
export async function saveVendorProfile(input:{version:number;phone:string;backupPhone:string;pickupAddress:string;documentId?:string;windowStart?:string;windowEnd?:string}){return requestJson<{version:number;reviewRequired:boolean;documentPending:boolean}>('/api/vendor/profile',{method:'POST',body:JSON.stringify(input)});}

export async function createOrderRequest(productVariantId: string, quantity: number, clientRequestId: string) {
  return requestJson<{ order: OrderRequest }>('/api/orders', {
    method: 'POST',
    body: JSON.stringify({ clientRequestId, productVariantId, quantity }),
  });
}

export async function listOrderRequests(signal?: AbortSignal) {
  return requestJson<{ orders: OrderRequest[]; nextCursor: string | null }>('/api/orders?limit=50', { signal });
}

export async function getOrderRequest(id: string, signal?: AbortSignal) {
  return requestJson<{ order: OrderRequest }>(`/api/orders/${encodeURIComponent(id)}`, { signal });
}

export async function saveOrderPersonalisation(id: string, version: number, giftDetails: OrderRequest['giftDetails']) {
  return requestJson<{ order: OrderRequest }>(`/api/orders/${encodeURIComponent(id)}/personalise`, {
    method: 'POST', body: JSON.stringify({ version, giftDetails }),
  });
}

export async function cancelOrderRequest(id: string, version: number) {
  return requestJson<{ order: OrderRequest }>(`/api/orders/${encodeURIComponent(id)}/cancel`, {
    method: 'POST', body: JSON.stringify({ version }),
  });
}

export async function getCheckoutSummary(id: string, signal?: AbortSignal) {
  return requestJson<CheckoutSummary>(`/api/orders/${encodeURIComponent(id)}/checkout`, { signal });
}

export async function acceptOrderQuote(id: string, version: number, quoteId: string, totalKobo: number) {
  return requestJson<{ orderId: string; state: 'awaiting_payment'; version: number }>(`/api/orders/${encodeURIComponent(id)}/accept-quote`, {
    method: 'POST', body: JSON.stringify({ version, quoteId, totalKobo }),
  });
}
export async function startOnlinePayment(id:string,provider:'paystack'|'flutterwave'|'paypal'){return requestJson<{confirmed:boolean;url:string|null}>(`/api/orders/${encodeURIComponent(id)}/pay`,{method:'POST',body:JSON.stringify({provider})});}

export async function listDeliveryZones(signal?: AbortSignal) {
  return requestJson<{ zones: DeliveryZone[] }>('/api/delivery-zones', { signal });
}

export async function getDeliveryDetails(id: string, signal?: AbortSignal) {
  return requestJson<DeliveryDetails | null>(`/api/orders/${encodeURIComponent(id)}/delivery`, { signal });
}

/** Delivery price for an area, before the total is calculated. feeKobo is null when none can be shown yet. */
export const getDeliveryPrice = (id: string, zoneId: string, mode: string, signal?: AbortSignal) => requestJson<{ feeKobo: number | null; live: boolean }>(`/api/orders/${encodeURIComponent(id)}/delivery-price?${new URLSearchParams({ zoneId, mode })}`, { signal });
export async function saveDeliveryDetails(id: string, input: DeliveryPlan & { version: number; zoneId: string; recipientName: string; phone: string; address: string; instructions: string; deliveryDate: string }) {
  return requestJson<{ orderId: string; state: string; version: number }>(`/api/orders/${encodeURIComponent(id)}/delivery`, { method: 'POST', body: JSON.stringify(input) });
}

export async function getOrderHistory(id: string, signal?: AbortSignal) {
  return requestJson<{ events: OrderHistoryEvent[] }>(`/api/orders/${encodeURIComponent(id)}/history`, { signal });
}
export async function getStoreBranding(){return requestJson<StoreBranding>('/api/vendor/store');}
export async function saveStoreBranding(input:Omit<StoreBranding,'version'>&{version:number}){return requestJson<StoreBranding>('/api/vendor/store',{method:'POST',body:JSON.stringify(input)});}
export type SalesPeriod='7d'|'30d'|'90d'|'12m'|'all';
export type VendorPayoutStatus='eligible'|'in_progress'|'on_hold';
export type VendorSalesSummary={period:SalesPeriod;currency:'NGN';generatedAt:string;
  totals:{salesKobo:number;previousSalesKobo:number|null;deliveredKobo:number;paidOrders:number;previousPaidOrders:number|null;deliveredOrders:number;unitsSold:number;averageOrderKobo:number;openRequests:number;openRequestsKobo:number;cancelledOrders:number;reversedOrders:number;requests:number};
  series:{key:string;label:string;salesKobo:number;orders:number}[];
  topProducts:{productVariantId:string;title:string;imagePath:string|null;units:number;orders:number;salesKobo:number}[];
  payouts:{eligibleKobo:number;inProgressKobo:number;onHoldKobo:number;more:number;orders:{orderId:string;reference:string;title:string;quantity:number;salesKobo:number;orderedAt:string;deliveredAt:string|null;status:VendorPayoutStatus}[]}};
export const getVendorSales=(period:SalesPeriod,signal?:AbortSignal)=>requestJson<VendorSalesSummary>(`/api/vendor/sales?period=${period}`,{signal});

export type OrderUpdateChannel = 'sms' | 'whatsapp';
export type OrderUpdateSettings = { available: boolean; channels: OrderUpdateChannel[]; preference: null | { channel: OrderUpdateChannel; phone: string; enabled: boolean; version: number } };
export const getOrderUpdateSettings = (signal?: AbortSignal) => requestJson<OrderUpdateSettings>('/api/account/order-updates', { signal });
export const saveOrderUpdateSettings = (input: { enabled: boolean; channel?: OrderUpdateChannel; phone?: string; version?: number }) =>
  requestJson<{ enabled: boolean; channel?: OrderUpdateChannel; phone?: string; version: number }>('/api/account/order-updates', { method: 'POST', body: JSON.stringify(input) });

// Promo codes and flash sales. Vendors manage their own; admins manage Fendora's and see everyone's.
export type PromoScope = 'vendor' | 'admin';
export type FlashSale = { id: string; title: string; percentOff: number; startsAt: string; endsAt: string; stoppedAt: string | null; fendoraRun: boolean; vendorName: string | null; products: { id: string; title: string }[] };
export type PromoCode = { id: string; code: string; kind: 'percent' | 'fixed'; value: string; minSubtotalKobo: string; maxRedemptions: number | null; startsAt: string; endsAt: string | null; active: boolean; fendoraRun: boolean; vendorName: string | null; uses: number; paidUses: number; paidDiscountKobo: string };
export type Promotions = { now: string; flashSales: FlashSale[]; promoCodes: PromoCode[]; products: { id: string; title: string; priceKobo: string; vendorName: string | null }[] };
export const listPromotions = (scope: PromoScope) => requestJson<Promotions>(`/api/${scope}/promotions`);
export const createFlashSale = (scope: PromoScope, input: { title: string; percentOff: number; startsAt: string; endsAt: string; productIds: string[] }) => requestJson<{ id: string }>(`/api/${scope}/promotions/flash-sales`, { method: 'POST', body: JSON.stringify(input) });
export const stopFlashSale = (scope: PromoScope, id: string) => requestJson(`/api/${scope}/promotions/flash-sales/${encodeURIComponent(id)}/stop`, { method: 'POST', body: '{}' });
export const createPromoCode = (scope: PromoScope, input: { code: string; kind: 'percent' | 'fixed'; value: number; minSubtotalKobo?: number; maxRedemptions?: number | null; startsAt?: string; endsAt?: string | null }) => requestJson<{ id: string; code: string }>(`/api/${scope}/promotions/codes`, { method: 'POST', body: JSON.stringify(input) });
export const setPromoCodeActive = (scope: PromoScope, id: string, active: boolean) => requestJson(`/api/${scope}/promotions/codes/${encodeURIComponent(id)}/active`, { method: 'POST', body: JSON.stringify({ active }) });

// Combined deliveries (multi-vendor gift bundles). Available only when /api/logistics/status says bundles: true.
export type DeliveryBundle = { id: string; reference: string; state: 'awaiting_quote' | 'quoted' | 'booked' | 'split' | 'cancelled'; stateText: string; version: number; deliveryTotalKobo: number | null; expiresAt: string | null;
  orders: { orderId: string; title: string; vendor: string | null; quantity: number; state: string; paid: boolean; deliveryShareKobo: number | null; orderTotalKobo: number | null }[] };
export const logisticsStatus = () => requestJson<{ enabled: boolean; bundles?: boolean }>('/api/logistics/status');
export const createDeliveryBundle = (orderIds: string[]) => requestJson<DeliveryBundle>('/api/logistics/bundles', { method: 'POST', body: JSON.stringify({ orderIds }) });
export const getDeliveryBundle = (id: string) => requestJson<DeliveryBundle>(`/api/logistics/bundles/${encodeURIComponent(id)}`);
export const leaveDeliveryBundle = (id: string) => requestJson<DeliveryBundle>(`/api/logistics/bundles/${encodeURIComponent(id)}/leave`, { method: 'POST', body: '{}' });
