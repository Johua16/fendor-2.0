import { randomUUID } from 'node:crypto';
import type { Database, Sql } from './database.ts';
import { actor, availability, columns, present, publicGate, uuid, type Row } from './catalogue.ts';
import { fail } from './identity.ts';
import { notify } from './notifications.ts';

// Customer wishlists and "notify me when back in stock" alerts (founder request 2026-12-02).
// Customers only ever see public listings; stock quantities never leave the server.
export const WISHLIST_LIMIT = 200;
const OPEN = 'notified_at IS NULL AND cancelled_at IS NULL';

export function wishlist(db: Database) {
  async function publicProduct(tx: Sql, productId: string) {
    const row = (await tx.query<Row>(`SELECT ${columns} FROM products p JOIN product_variants v ON v.product_id=p.id WHERE p.id=$1 AND ${publicGate}`, [productId])).rows[0];
    if (!row) fail(404, 'NOT_FOUND', 'Product not found.');
    return row;
  }
  return {
    async list(secret: string | undefined) {
      return db.transaction(async tx => {
        const by = await actor(tx, secret, 'customer');
        const saved = (await tx.query<{ product_id: string; created_at: Date | string }>('SELECT product_id,created_at FROM wishlist_items WHERE user_id=$1 ORDER BY created_at DESC,product_id', [by])).rows;
        const ids = saved.map(s => s.product_id);
        const live = ids.length ? (await tx.query<Row>(`SELECT ${columns} FROM products p JOIN product_variants v ON v.product_id=p.id WHERE p.id=ANY($1::uuid[]) AND ${publicGate}`, [ids])).rows : [];
        const byId = new Map(live.map(r => [r.id, r]));
        const alerts = (await tx.query<{ product_id: string }>(`SELECT product_id FROM restock_alerts WHERE user_id=$1 AND ${OPEN}`, [by])).rows.map(r => r.product_id);
        // A listing that was taken down or paused stays on the list without its details, so the
        // customer can see it disappeared and remove it.
        return {
          items: saved.map(s => { const row = byId.get(s.product_id); return { productId: s.product_id, savedAt: new Date(s.created_at).toISOString(), product: row ? present(row) : null }; }),
          restockAlerts: alerts,
        };
      });
    },
    async add(secret: string | undefined, input: Record<string, unknown>) {
      const productId = uuid(input.productId);
      return db.transaction(async tx => {
        const by = await actor(tx, secret, 'customer');
        await tx.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [by]);
        await publicProduct(tx, productId);
        const count = Number((await tx.query<{ n: string }>('SELECT count(*) AS n FROM wishlist_items WHERE user_id=$1', [by])).rows[0].n);
        const exists = (await tx.query('SELECT 1 FROM wishlist_items WHERE user_id=$1 AND product_id=$2', [by, productId])).rows.length > 0;
        if (!exists && count >= WISHLIST_LIMIT) fail(409, 'WISHLIST_FULL', `Your wishlist holds up to ${WISHLIST_LIMIT} products. Remove one to save another.`);
        await tx.query('INSERT INTO wishlist_items(user_id,product_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [by, productId]);
        return { productId, saved: true };
      });
    },
    async remove(secret: string | undefined, input: Record<string, unknown>) {
      const productId = uuid(input.productId);
      return db.transaction(async tx => {
        const by = await actor(tx, secret, 'customer');
        await tx.query('DELETE FROM wishlist_items WHERE user_id=$1 AND product_id=$2', [by, productId]);
        return { productId, saved: false };
      });
    },
    async subscribe(secret: string | undefined, input: Record<string, unknown>) {
      const productId = uuid(input.productId);
      return db.transaction(async tx => {
        const by = await actor(tx, secret, 'customer');
        const row = await publicProduct(tx, productId);
        if (availability(row) !== 'out_of_stock') fail(409, 'IN_STOCK', 'This product is available now. Request it to order.');
        await tx.query(`INSERT INTO restock_alerts(id,user_id,product_id) VALUES($1,$2,$3) ON CONFLICT (user_id,product_id) WHERE ${OPEN} DO NOTHING`, [randomUUID(), by, productId]);
        return { productId, restockAlert: true };
      });
    },
    async unsubscribe(secret: string | undefined, input: Record<string, unknown>) {
      const productId = uuid(input.productId);
      return db.transaction(async tx => {
        const by = await actor(tx, secret, 'customer');
        await tx.query(`UPDATE restock_alerts SET cancelled_at=now() WHERE user_id=$1 AND product_id=$2 AND ${OPEN}`, [by, productId]);
        return { productId, restockAlert: false };
      });
    },
  };
}

/**
 * Sends one in-app notification and email per open alert whose listing is public and has
 * unreserved stock again, then closes the alert. Runs from the scheduled worker and after
 * writes, so every way stock comes back (vendor edit, expired hold, cancellation) is covered.
 */
export async function produceRestockAlerts(db: Database, key: string, origin: string, limit = 100) {
  return db.transaction(async tx => {
    const due = (await tx.query<{ id: string; user_id: string; product_id: string; title: string }>(`SELECT a.id,a.user_id,a.product_id,p.title FROM restock_alerts a
      JOIN products p ON p.id=a.product_id JOIN product_variants v ON v.product_id=p.id
      WHERE a.notified_at IS NULL AND a.cancelled_at IS NULL AND v.stock_quantity-v.reserved_quantity>0 AND ${publicGate}
      ORDER BY a.created_at,a.id LIMIT $1 FOR UPDATE OF a SKIP LOCKED`, [limit])).rows;
    for (const alert of due) {
      await notify(tx, alert.user_id, `restock:${alert.id}`, 'Back in stock on Fendora', `"${alert.title}" is available again. Request it soon; the vendor still confirms stock before you pay.`, key, origin, true, `/product/${alert.product_id}`, 'general', 55);
      await tx.query('UPDATE restock_alerts SET notified_at=now() WHERE id=$1', [alert.id]);
    }
    return due.length;
  });
}
