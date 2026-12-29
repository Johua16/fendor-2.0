// "Share my location": the customer sends the recipient a private link; one tap puts the phone's position on the
// order for the rider. The link is signed, so nothing extra is stored. It stops working after 14 days, when the
// recipient's phone, address or area changes, or once a rider has been booked. The page behind it shows only the
// delivery area: no names, address, gift or prices. The customer is told that a location arrived, not where it is.
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Database, Sql } from './database.ts';
import { fail } from './identity.ts';
import { lockOrder } from './operations-common.ts';
import { seal, unseal } from './security.ts';
import { fitsArea, parseMapPoint } from '../logistics/map-point.ts';

const LINK_DAYS = 14, MAX_ACCURACY_METRES = 1000;
const OPEN_ORDERS = ['checking_availability', 'reserved', 'confirmed', 'preparing', 'ready_for_dispatch'];
const OPEN_SHIPMENTS = ['awaiting_vendor_confirmation', 'awaiting_logistics_quotation', 'awaiting_logistics_acceptance', 'ready_for_payment', 'paid', 'preparing_parcel', 'ready_for_pickup'];
type Details = { phone?: string; address?: string; deliveryMode?: string; mapPoint?: unknown; mapLocation?: string; pointFrom?: string } & Record<string, unknown>;

/** The recipient's own location is private to Fendora and the rider: the customer only learns that it arrived. */
export function hideSharedPoint(details: Record<string, unknown>) {
  if (details.pointFrom !== 'recipient') return details;
  const rest = { ...details }; delete rest.mapPoint; delete rest.mapLocation; delete rest.pointFrom;
  return { ...rest, recipientShared: true };
}
/** Saving the form again keeps what the recipient shared, unless the customer gives a place or changes who or where. */
export function keepSharedPoint(old: Details | null, sameZone: boolean, next: { phone: string; address: string; deliveryMode: string }) {
  return old?.pointFrom === 'recipient' && sameZone && next.deliveryMode !== 'surprise' && old.phone === next.phone && old.address === next.address
    ? { mapPoint: old.mapPoint, mapLocation: old.mapLocation, pointFrom: 'recipient' } : {};
}

export function recipientLocation(db: Database, key: string, now: () => number = Date.now) {
  const invalid = () => fail(404, 'LINK_INVALID', 'This link no longer works. Ask the person who sent it for a new one.');
  function sign(head: Buffer, d: Details, zoneId: string) {
    return createHmac('sha256', Buffer.from(key, 'hex')).update('recipient-location:v1\0').update(head).update(JSON.stringify([d.phone, d.address, zoneId])).digest().subarray(0, 16);
  }
  /** True until a rider is, or may already be, on the way. */
  async function open(t: Sql, orderId: string, state: string) {
    if (!OPEN_ORDERS.includes(state)) return false;
    const s = (await t.query<{ state: string; booking_reference: string | null; auto_dispatch: string | null; attempted: boolean }>(`SELECT state,booking_reference,auto_dispatch,
      EXISTS(SELECT 1 FROM shipment_api_bookings b WHERE b.shipment_id=s.id AND b.status IN ('pending','confirmed','uncertain')) AS attempted FROM shipments s WHERE order_id=$1`, [orderId])).rows;
    return s.every(x => OPEN_SHIPMENTS.includes(x.state) && !x.booking_reference && x.auto_dispatch !== 'working' && !x.attempted);
  }
  const deliveryOf = async (t: Sql, orderId: string) => {
    const row = (await t.query<{ private_details: string; zone_id: string; zone_name: string }>('SELECT d.private_details,d.zone_id,z.name AS zone_name FROM order_deliveries d JOIN delivery_zones z ON z.id=d.zone_id WHERE d.order_id=$1', [orderId])).rows[0];
    return row ? { ...row, details: unseal(row.private_details, key) as Details } : null;
  };
  return {
    /** The customer's own order only. */
    async link(secret: string | undefined, orderId: string) {
      return db.transaction(async t => {
        const { row } = await lockOrder(t, orderId, secret, 'customer'), d = await deliveryOf(t, orderId);
        if (!d) fail(409, 'DELIVERY_REQUIRED', 'Save the delivery details first, then share the link.');
        if (d.details.deliveryMode === 'surprise') fail(409, 'SURPRISE_DELIVERY', 'This is a surprise delivery, so no link is sent to the recipient.');
        if (!await open(t, orderId, row.state)) fail(409, 'LOCATION_CLOSED', 'The rider is already arranged, so the location can no longer be changed here.');
        const head = Buffer.alloc(20);
        Buffer.from(orderId.replaceAll('-', ''), 'hex').copy(head);
        head.writeUInt32BE(Math.floor(now() / 1000) + LINK_DAYS * 86400, 16);
        return { token: Buffer.concat([head, sign(head, d.details, d.zone_id)]).toString('base64url') };
      });
    },
    /** No account needed: the signed link is the permission. Without a point it only reports what the page should show. */
    async share(token: unknown, given?: { latitude: unknown; longitude: unknown; accuracy: unknown }) {
      const raw = typeof token === 'string' && /^[\w-]{48}$/.test(token) ? Buffer.from(token, 'base64url') : invalid();
      const head = raw.subarray(0, 20), hex = head.toString('hex', 0, 16), orderId = hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
      if (head.readUInt32BE(16) * 1000 < now()) invalid();
      return db.transaction(async t => {
        const order = (await t.query<{ state: string }>('SELECT state FROM order_requests WHERE id=$1 FOR UPDATE', [orderId])).rows[0], d = order ? await deliveryOf(t, orderId) : null;
        if (!order || !d || !timingSafeEqual(sign(head, d.details, d.zone_id), raw.subarray(20)) || d.details.deliveryMode === 'surprise') return invalid();
        const isOpen = await open(t, orderId, order.state), shared = d.details.pointFrom === 'recipient';
        if (!given) return { area: d.zone_name, open: isOpen, shared };
        if (!isOpen) fail(409, 'LOCATION_CLOSED', 'The rider is already arranged, so the location can no longer be changed.');
        const { latitude, longitude, accuracy } = given;
        if (![latitude, longitude, accuracy].every(x => typeof x === 'number' && Number.isFinite(x))) fail(400, 'INVALID_INPUT', 'Your phone did not give a location. Try again.');
        if ((accuracy as number) > MAX_ACCURACY_METRES) fail(400, 'LOCATION_TOO_ROUGH', 'Your phone only gave a rough location. Turn on precise location, step outside if you can, and try again.');
        const point = parseMapPoint(`${(latitude as number).toFixed(6)}, ${(longitude as number).toFixed(6)}`);
        if (!point || !fitsArea(point, d.zone_name)) return fail(400, 'MAP_LOCATION_TOO_FAR', `You seem to be far from ${d.zone_name}. Open this link again when you are at the delivery place.`);
        await t.query('UPDATE order_deliveries SET private_details=$2 WHERE order_id=$1', [orderId, seal({ ...d.details, mapPoint: point, mapLocation: `${point.lat}, ${point.lng}`, pointFrom: 'recipient' }, key)]);
        return { area: d.zone_name, open: true, shared: true };
      });
    },
  };
}
