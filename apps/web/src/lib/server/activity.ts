import type {Database} from './database.ts';
// Founder direction 2026-12-01: vendors publish their own products; Fendora monitors every step of
// products, payment, checkout and delivery. Read-only. No customer contact details, delivery
// addresses or payment references leave this endpoint.
export const deliveryStates=['confirmed','preparing','ready_for_dispatch','out_for_delivery','delivery_failed'] as const;
export async function adminActivity(db:Database) {
 const events=(await db.query(`SELECT * FROM (
   SELECT e.id::text AS id,'order' AS kind,e.event_type AS action,e.from_state AS "from",e.to_state AS "to",e.created_at AS "at",
    o.id::text AS "subjectId",o.product_snapshot->>'title' AS title,va.business_name AS vendor
   FROM order_events e JOIN order_requests o ON o.id=e.order_id LEFT JOIN vendor_applications va ON va.user_id=o.vendor_id
   UNION ALL
   SELECT pe.id::text,'product',pe.note,pe.from_status,pe.to_status,pe.created_at,p.id::text,p.title,va.business_name
   FROM product_events pe JOIN products p ON p.id=pe.product_id LEFT JOIN vendor_applications va ON va.user_id=p.vendor_user_id
  ) x ORDER BY "at" DESC,id LIMIT 100`)).rows;
 const deliveries=(await db.query(`SELECT o.id::text AS id,o.state,o.quantity,o.financial_hold AS "financialHold",o.product_snapshot->>'title' AS title,
   va.business_name AS vendor,d.delivery_date AS "deliveryDate",z.name AS zone,z.city,d.tracking_reference AS "trackingReference",
   coalesce(d.attempts,0) AS attempts,(SELECT max(e.created_at) FROM order_events e WHERE e.order_id=o.id) AS "updatedAt"
  FROM order_requests o LEFT JOIN order_deliveries d ON d.order_id=o.id LEFT JOIN delivery_zones z ON z.id=d.zone_id
  LEFT JOIN vendor_applications va ON va.user_id=o.vendor_id
  WHERE o.state=ANY($1::text[]) OR (o.state='delivered' AND EXISTS(SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.to_state='delivered' AND e.created_at>now()-interval '7 days'))
  ORDER BY d.delivery_date NULLS LAST,o.created_at LIMIT 200`,[[...deliveryStates]])).rows;
 const summary=(await db.query(`SELECT
   (SELECT count(*)::int FROM products p WHERE p.status='approved') AS "liveProducts",
   (SELECT count(*)::int FROM product_events WHERE to_status='approved' AND created_at>=date_trunc('day',now() AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos') AS "publishedToday",
   (SELECT count(*)::int FROM order_requests WHERE state='awaiting_payment') AS "awaitingPayment",
   (SELECT count(*)::int FROM payment_records WHERE status='verified' AND verified_at>=date_trunc('day',now() AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos') AS "paidToday",
   (SELECT coalesce(sum(received_kobo),0)::text FROM payment_records WHERE status='verified' AND verified_at>=date_trunc('day',now() AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos') AS "paidTodayKobo",
   (SELECT count(*)::int FROM order_requests WHERE financial_hold) AS "financialHolds"`)).rows[0];
 return {summary,deliveries,events};
}
