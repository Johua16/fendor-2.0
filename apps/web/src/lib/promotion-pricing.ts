// Pure pricing rules for promo codes and flash sales (founder request 2026-12-02). No imports, so
// server modules and client components can share them without import cycles.
export type FlashSaleInfo = { id: string; title: string; percentOff: number; endsAt: string; fundedBy: 'vendor' | 'fendora' };
export const MAX_PERCENT = 90;
// The product subtotal never drops below ₦100 after a code, so a quote always has a real amount to pay.
export const MIN_SUBTOTAL_AFTER_DISCOUNT_KOBO = 10000;

/** Best live flash sale for product `p` at `time` (an SQL expression), as JSON or NULL. */
export function flashSaleSql(time: string) {
  return `(SELECT json_build_object('id',f.id,'title',f.title,'percentOff',f.percent_off,'endsAt',f.ends_at,'fundedBy',CASE WHEN f.vendor_user_id IS NULL THEN 'fendora' ELSE 'vendor' END)
   FROM flash_sale_products fp JOIN flash_sales f ON f.id=fp.sale_id
   WHERE fp.product_id=p.id AND f.stopped_at IS NULL AND f.starts_at<=${time} AND f.ends_at>${time}
   AND (f.vendor_user_id IS NULL OR f.vendor_user_id=p.vendor_user_id)
   ORDER BY f.percent_off DESC,f.ends_at,f.id LIMIT 1)`;
}

/** Sale price rounded down to whole naira, never below ₦1. */
export function salePrice(priceKobo: number, percentOff: number) {
  if (!Number.isSafeInteger(priceKobo) || priceKobo < 1 || !Number.isInteger(percentOff) || percentOff < 1 || percentOff > MAX_PERCENT) return priceKobo;
  const reduced = (BigInt(priceKobo) * BigInt(100 - percentOff)) / 100n;
  return Math.max(100, Number((reduced / 100n) * 100n));
}

export function parseFlashSale(value: unknown): FlashSaleInfo | null {
  if (!value) return null;
  const raw = (typeof value === 'string' ? JSON.parse(value) : value) as Record<string, unknown>;
  return { id: String(raw.id), title: String(raw.title), percentOff: Number(raw.percentOff), endsAt: new Date(String(raw.endsAt)).toISOString(), fundedBy: raw.fundedBy === 'fendora' ? 'fendora' : 'vendor' };
}

/** Discount on a product subtotal, capped so at least ₦100 of product value remains. */
export function promoDiscount(promo: { kind: 'percent' | 'fixed'; value: string | number }, subtotalKobo: number) {
  const value = Number(promo.value);
  const raw = promo.kind === 'percent' ? Number((BigInt(subtotalKobo) * BigInt(value)) / 100n) : value;
  return Math.max(0, Math.min(raw, subtotalKobo - MIN_SUBTOTAL_AFTER_DISCOUNT_KOBO));
}

