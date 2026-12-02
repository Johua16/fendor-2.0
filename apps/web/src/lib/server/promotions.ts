import { randomUUID } from 'node:crypto';
import type { Database, Sql } from './database.ts';
import { actor, uuid } from './catalogue.ts';
import { fail, text } from './identity.ts';
import { MAX_PERCENT, promoDiscount } from '../promotion-pricing.ts';
export { flashSaleSql, salePrice, parseFlashSale, type FlashSaleInfo } from '../promotion-pricing.ts';

// Promo codes and flash sales (founder request 2026-12-02). Vendors run them on their own products
// and fund the discount; Fendora admins run them on any product and Fendora funds the discount.
// Prices are always worked out on the server: a flash sale changes the price snapshotted when the
// customer requests the item, a promo code reduces the product subtotal of the checkout quote.
export type Scope = 'vendor' | 'admin';
export type PromoRow = { id: string; code: string; vendor_user_id: string | null; kind: 'percent' | 'fixed'; value: string | number; min_subtotal_kobo: string | number; max_redemptions: number | null; starts_at: Date | string; ends_at: Date | string | null; active: boolean };

export function normaliseCode(value: unknown) {
  const code = text(value, 'promo code', 1, 40).replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z0-9]{3,20}$/.test(code)) fail(400, 'PROMO_INVALID', 'Promo codes use 3 to 20 letters or numbers.');
  return code;
}

// Uses that still count: the redemption's quote is the order's live quote, or the order was paid.
const liveUse = `EXISTS(SELECT 1 FROM order_requests o WHERE o.id=r.order_id AND (o.payment_verified OR (o.quote_id=r.quote_id AND o.state IN ('reserved','awaiting_payment'))))`;

/**
 * Applies a promo code inside the checkout transaction (order row already locked). Locks the code
 * row so concurrent checkouts cannot exceed a redemption limit.
 */
export async function applyPromo(tx: Sql, input: { code: unknown; orderId: string; customerId: string; vendorId: string; subtotalKobo: number; at: Date }) {
  const code = normaliseCode(input.code);
  const promo = (await tx.query<PromoRow>('SELECT * FROM promo_codes WHERE code=$1 FOR UPDATE', [code])).rows[0];
  if (!promo || !promo.active || (promo.vendor_user_id && promo.vendor_user_id !== input.vendorId)) fail(400, 'PROMO_INVALID', 'This promo code is not valid for this order.');
  if (new Date(promo.starts_at).getTime() > input.at.getTime()) fail(400, 'PROMO_NOT_STARTED', 'This promo code is not active yet.');
  if (promo.ends_at && new Date(promo.ends_at).getTime() <= input.at.getTime()) fail(400, 'PROMO_EXPIRED', 'This promo code has expired.');
  if (input.subtotalKobo < Number(promo.min_subtotal_kobo)) fail(400, 'PROMO_MINIMUM', `This code needs a product subtotal of at least ₦${Math.ceil(Number(promo.min_subtotal_kobo) / 100).toLocaleString('en-NG')}.`);
  const used = (await tx.query<{ total: number; mine: number }>(`SELECT count(*)::int AS total,count(*) FILTER (WHERE r.customer_id=$3)::int AS mine
    FROM promo_redemptions r WHERE r.promo_id=$1 AND r.order_id<>$2 AND ${liveUse}`, [promo.id, input.orderId, input.customerId])).rows[0];
  if (used.mine > 0) fail(400, 'PROMO_ALREADY_USED', 'You have already used this promo code.');
  if (promo.max_redemptions !== null && used.total >= promo.max_redemptions) fail(400, 'PROMO_USED_UP', 'This promo code has reached its limit.');
  const discount = promoDiscount(promo, input.subtotalKobo);
  if (discount < 1) fail(400, 'PROMO_MINIMUM', 'This order is too small for this promo code.');
  return { promoId: promo.id, code: promo.code, discountKobo: discount, fundedBy: promo.vendor_user_id ? 'vendor' as const : 'fendora' as const };
}

function integer(value: unknown, name: string, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) fail(400, 'INVALID_INPUT', `Check ${name}.`);
  return value;
}
function time(value: unknown, name: string) {
  const raw = text(value, name, 10, 40), at = new Date(raw);
  if (Number.isNaN(at.getTime())) fail(400, 'INVALID_INPUT', `Check ${name}.`);
  return at;
}

export function promotions(db: Database, now: () => number = Date.now) {
  async function audit(tx: Sql, by: string, subject: string, action: string, note: string) {
    await tx.query('INSERT INTO operation_audit(id,actor_id,subject_id,action,note) VALUES($1,$2,$3,$4,$5)', [randomUUID(), by, subject, action, note.slice(0, 1000)]);
  }
  async function owned(tx: Sql, table: 'flash_sales' | 'promo_codes', id: string, by: string, scope: Scope) {
    const row = (await tx.query<{ id: string; vendor_user_id: string | null }>(`SELECT id,vendor_user_id FROM ${table} WHERE id=$1 FOR UPDATE`, [uuid(id)])).rows[0];
    // Vendors manage only their own; admins manage Fendora's and can stop any vendor's.
    if (!row || (scope === 'vendor' && row.vendor_user_id !== by)) fail(404, 'NOT_FOUND', 'Promotion not found.');
    return row;
  }
  return {
    async list(secret: string | undefined, scope: Scope) {
      return db.transaction(async tx => {
        const by = await actor(tx, secret, scope), at = new Date(now());
        const own = scope === 'vendor' ? 'WHERE x.vendor_user_id=$1' : '';
        const args = scope === 'vendor' ? [by] : [];
        const sales = (await tx.query(`SELECT x.id,x.title,x.percent_off AS "percentOff",x.starts_at AS "startsAt",x.ends_at AS "endsAt",x.stopped_at AS "stoppedAt",
          x.vendor_user_id IS NULL AS "fendoraRun",va.business_name AS "vendorName",
          coalesce((SELECT json_agg(json_build_object('id',p.id,'title',p.title) ORDER BY p.title) FROM flash_sale_products fp JOIN products p ON p.id=fp.product_id WHERE fp.sale_id=x.id),'[]') AS products
          FROM flash_sales x LEFT JOIN vendor_applications va ON va.user_id=x.vendor_user_id ${own} ORDER BY x.ends_at DESC,x.id LIMIT 200`, args)).rows;
        const codes = (await tx.query(`SELECT x.id,x.code,x.kind,x.value::text AS value,x.min_subtotal_kobo::text AS "minSubtotalKobo",x.max_redemptions AS "maxRedemptions",
          x.starts_at AS "startsAt",x.ends_at AS "endsAt",x.active,x.vendor_user_id IS NULL AS "fendoraRun",va.business_name AS "vendorName",
          (SELECT count(*)::int FROM promo_redemptions r WHERE r.promo_id=x.id AND ${liveUse}) AS uses,
          (SELECT count(*)::int FROM promo_redemptions r JOIN order_requests o ON o.id=r.order_id WHERE r.promo_id=x.id AND o.payment_verified) AS "paidUses",
          (SELECT coalesce(sum(r.discount_kobo),0)::text FROM promo_redemptions r JOIN order_requests o ON o.id=r.order_id AND o.quote_id=r.quote_id WHERE r.promo_id=x.id AND o.payment_verified) AS "paidDiscountKobo"
          FROM promo_codes x LEFT JOIN vendor_applications va ON va.user_id=x.vendor_user_id ${own} ORDER BY x.created_at DESC,x.id LIMIT 200`, args)).rows;
        const products = (await tx.query(`SELECT p.id,p.title,v.price_kobo::text AS "priceKobo",va.business_name AS "vendorName" FROM products p JOIN product_variants v ON v.product_id=p.id
          LEFT JOIN vendor_applications va ON va.user_id=p.vendor_user_id WHERE p.status='approved' ${scope === 'vendor' ? 'AND p.vendor_user_id=$1' : ''} ORDER BY va.business_name,p.title LIMIT 500`, args)).rows;
        return { now: at.toISOString(), flashSales: sales, promoCodes: codes, products };
      });
    },
    async createFlashSale(secret: string | undefined, scope: Scope, input: Record<string, unknown>) {
      const title = text(input.title, 'sale name', 2, 60), percentOff = integer(input.percentOff, 'discount percentage', 1, MAX_PERCENT);
      const startsAt = time(input.startsAt, 'start time'), endsAt = time(input.endsAt, 'end time');
      if (!Array.isArray(input.productIds) || input.productIds.length < 1 || input.productIds.length > 100) fail(400, 'INVALID_INPUT', 'Choose between 1 and 100 products.');
      const productIds = [...new Set(input.productIds.map(uuid))];
      if (endsAt.getTime() <= startsAt.getTime()) fail(400, 'INVALID_INPUT', 'The sale must end after it starts.');
      if (endsAt.getTime() - startsAt.getTime() > 31 * 86400000) fail(400, 'INVALID_INPUT', 'Flash sales can run for at most 31 days.');
      if (endsAt.getTime() <= now()) fail(400, 'INVALID_INPUT', 'The end time has already passed.');
      return db.transaction(async tx => {
        const by = await actor(tx, secret, scope);
        const found = (await tx.query<{ id: string; vendor_user_id: string }>('SELECT id,vendor_user_id FROM products WHERE id=ANY($1::uuid[])', [productIds])).rows;
        if (found.length !== productIds.length || (scope === 'vendor' && found.some(p => p.vendor_user_id !== by))) fail(400, 'INVALID_INPUT', scope === 'vendor' ? 'Choose products from your own store.' : 'Choose existing products.');
        const id = randomUUID();
        await tx.query('INSERT INTO flash_sales(id,vendor_user_id,created_by,title,percent_off,starts_at,ends_at) VALUES($1,$2,$3,$4,$5,$6,$7)', [id, scope === 'vendor' ? by : null, by, title, percentOff, startsAt, endsAt]);
        for (const product of productIds) await tx.query('INSERT INTO flash_sale_products(sale_id,product_id) VALUES($1,$2)', [id, product]);
        await audit(tx, by, id, 'flash_sale_created', `${scope === 'vendor' ? 'Vendor' : 'Fendora'} flash sale "${title}" ${percentOff}% off ${productIds.length} product(s), ${startsAt.toISOString()} to ${endsAt.toISOString()}`);
        return { id };
      });
    },
    async stopFlashSale(secret: string | undefined, scope: Scope, id: string) {
      return db.transaction(async tx => {
        const by = await actor(tx, secret, scope), sale = await owned(tx, 'flash_sales', id, by, scope);
        await tx.query('UPDATE flash_sales SET stopped_at=coalesce(stopped_at,$2) WHERE id=$1', [sale.id, new Date(now())]);
        await audit(tx, by, sale.id, 'flash_sale_stopped', `${scope === 'vendor' ? 'Vendor' : 'Fendora'} stopped a flash sale`);
        return { id: sale.id, stopped: true };
      });
    },
    async createCode(secret: string | undefined, scope: Scope, input: Record<string, unknown>) {
      const code = normaliseCode(input.code), kind = input.kind === 'percent' || input.kind === 'fixed' ? input.kind : fail(400, 'INVALID_INPUT', 'Choose a percentage or fixed discount.');
      const value = kind === 'percent' ? integer(input.value, 'discount percentage', 1, MAX_PERCENT) : integer(input.value, 'discount amount', 100, Number.MAX_SAFE_INTEGER);
      const minSubtotal = input.minSubtotalKobo === undefined || input.minSubtotalKobo === null ? 0 : integer(input.minSubtotalKobo, 'minimum spend', 0, Number.MAX_SAFE_INTEGER);
      const maxRedemptions = input.maxRedemptions === undefined || input.maxRedemptions === null ? null : integer(input.maxRedemptions, 'usage limit', 1, 1000000);
      const startsAt = input.startsAt === undefined || input.startsAt === null ? new Date(now()) : time(input.startsAt, 'start time');
      const endsAt = input.endsAt === undefined || input.endsAt === null ? null : time(input.endsAt, 'end time');
      if (endsAt && endsAt.getTime() <= startsAt.getTime()) fail(400, 'INVALID_INPUT', 'The code must end after it starts.');
      return db.transaction(async tx => {
        const by = await actor(tx, secret, scope);
        if ((await tx.query('SELECT 1 FROM promo_codes WHERE code=$1', [code])).rows.length) fail(409, 'PROMO_EXISTS', 'That code is already taken. Try another.');
        const id = randomUUID();
        await tx.query('INSERT INTO promo_codes(id,code,vendor_user_id,created_by,kind,value,min_subtotal_kobo,max_redemptions,starts_at,ends_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(code) DO NOTHING', [id, code, scope === 'vendor' ? by : null, by, kind, value, minSubtotal, maxRedemptions, startsAt, endsAt]);
        await audit(tx, by, id, 'promo_code_created', `${scope === 'vendor' ? 'Vendor' : 'Fendora'} promo code ${code}: ${kind === 'percent' ? `${value}%` : `₦${value / 100}`} off`);
        return { id, code };
      });
    },
    async setCodeActive(secret: string | undefined, scope: Scope, id: string, input: Record<string, unknown>) {
      if (typeof input.active !== 'boolean') fail(400, 'INVALID_INPUT', 'Choose on or off.');
      return db.transaction(async tx => {
        const by = await actor(tx, secret, scope), promo = await owned(tx, 'promo_codes', id, by, scope);
        await tx.query('UPDATE promo_codes SET active=$2 WHERE id=$1', [promo.id, input.active]);
        await audit(tx, by, promo.id, input.active ? 'promo_code_resumed' : 'promo_code_paused', `${scope === 'vendor' ? 'Vendor' : 'Fendora'} ${input.active ? 'resumed' : 'paused'} a promo code`);
        return { id: promo.id, active: input.active };
      });
    },
  };
}
