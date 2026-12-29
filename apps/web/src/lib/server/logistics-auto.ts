// Automatic delivery: opens the shipment after payment and, once the vendor marks the parcel ready, books
// the GoCaby rider. Runs in the operations worker, off unless LOGISTICS_AUTO_DISPATCH=true. It uses the same
// services as an administrator, so every rule there still applies, and adds its own: it never pays more than
// the customer paid for delivery, books at most a set number a day, and never tries a second booking.
// Anything it cannot do safely is handed to an administrator with the reason.
import type { Database } from './database.ts';
import { ApiError } from './identity.ts';
import { notifyAdmins } from './notifications.ts';
import { unseal } from './security.ts';
import { createShipment, logistics, logisticsEnabled, SYSTEM } from './logistics.ts';
import { apiBookingsEnabled, envClients, logisticsApi, type ClientFactory } from './logistics-api.ts';
import { logisticsCompare } from './logistics-compare.ts';
import { fitsArea } from '../logistics/map-point.ts';
import { areaCentre, type LatLng } from '../logistics/areas.ts';

export const autoDispatchEnabled = () => logisticsEnabled() && process.env.LOGISTICS_AUTO_DISPATCH === 'true';
const dailyLimit = () => { const n = Number(process.env.LOGISTICS_AUTO_DAILY_LIMIT); return Number.isSafeInteger(n) && n >= 0 && process.env.LOGISTICS_AUTO_DAILY_LIMIT?.trim() ? n : 10; };
const MAX_ATTEMPTS = 3, OPEN_WITHIN_DAYS = 3, FIRST_HOUR = 8, LAST_HOUR = 17;
/** Riders are only called between 08:00 and 17:00 in Lagos (UTC+1 all year). */
export const riderHours = (at: number) => { const h = new Date(at + 3600000).getUTCHours(); return h >= FIRST_HOUR && h < LAST_HOUR; };
const naira = (k: number) => `₦${(k / 100).toLocaleString('en-NG')}`;
const APPROVAL = 'Automatic booking under the founder’s standing approval (LOGISTICS_AUTO_DISPATCH).';
/** Nothing was sent to the courier yet, so trying again later is safe. */
class Later extends Error {}
class NeedsAdmin extends Error {}

export async function autoDispatch(db: Database, key: string, origin: string, clients: ClientFactory = envClients, now: () => number = Date.now) {
  if (!autoDispatchEnabled()) return null;
  const out = { opened: 0, booked: 0, needsAdmin: 0, retried: 0 };
  const L = logistics(db, key, now), A = logisticsApi(db, key, clients, now), C = logisticsCompare(db, key, clients, now);
  const goCaby = (await db.query<{ ready: boolean }>("SELECT p.active AND NOT a.bookings_paused AS ready FROM logistics_providers p JOIN logistics_provider_api a ON a.provider_id=p.id WHERE p.id='gocaby'")).rows[0]?.ready === true && apiBookingsEnabled('gocaby');

  // 1. Every newly paid order gets its shipment, so the vendor sees the parcel checklist straight away.
  const paid = (await db.query<{ id: string }>(`SELECT o.id FROM order_requests o JOIN order_deliveries d ON d.order_id=o.id WHERE o.payment_verified AND o.state='confirmed' AND NOT o.financial_hold AND o.archived_at IS NULL
    AND NOT EXISTS(SELECT 1 FROM shipments s WHERE s.order_id=o.id) AND EXISTS(SELECT 1 FROM payment_records p WHERE p.order_id=o.id AND p.status='verified' AND p.verified_at>$1) ORDER BY o.id LIMIT 10`, [new Date(now() - OPEN_WITHIN_DAYS * 86400000)])).rows;
  for (const { id } of paid) {
    try {
      await db.transaction(async t => {
        const o = (await t.query<{ id: string; state: string; payment_verified: boolean; customer_id: string; vendor_id: string }>('SELECT id,state,payment_verified,customer_id,vendor_id FROM order_requests WHERE id=$1 FOR UPDATE', [id])).rows[0];
        if (!o.payment_verified || o.state !== 'confirmed' || (await t.query('SELECT 1 FROM shipments WHERE order_id=$1', [id])).rows.length) return;
        const active = (await t.query<{ id: string }>("SELECT id FROM logistics_providers WHERE active ORDER BY id")).rows.map(r => r.id), preferred = process.env.LOGISTICS_DEFAULT_PROVIDER?.trim();
        const providerId = goCaby ? 'gocaby' : preferred && active.includes(preferred) ? preferred : active.find(p => p !== 'gocaby') ?? active[0];
        if (!providerId) return;
        await createShipment(t, o, providerId, null, 'system', '', key); out.opened++;
      });
    } catch { /* tried again on the next run */ }
  }

  // 2. Book the rider for parcels the vendor has marked ready.
  if (!goCaby || !riderHours(now())) return out;
  // A run that died half-way is never resumed blindly.
  const died = (await db.query<{ id: string }>("SELECT id FROM shipments WHERE auto_dispatch='working' AND auto_dispatch_at<$1", [new Date(now() - 10 * 60000)])).rows;
  for (const d of died) { await handOver(d.id, 'The automatic booking was interrupted. Check whether a booking was made before doing anything else.'); out.needsAdmin++; }
  const today = Number((await db.query<{ n: string }>("SELECT count(*) AS n FROM shipment_api_bookings WHERE requested_by IS NULL AND created_at>$1", [new Date(now() - 86400000)])).rows[0].n);
  const room = Math.max(0, dailyLimit() - today);
  const due = room ? (await db.query<{ id: string }>(`SELECT s.id FROM shipments s JOIN order_requests o ON o.id=s.order_id WHERE s.state='ready_for_pickup' AND s.auto_dispatch IS NULL AND s.booking_reference IS NULL AND s.bundle_id IS NULL AND s.delivery_mode='standard'
    AND o.payment_verified AND NOT o.financial_hold AND NOT EXISTS(SELECT 1 FROM shipment_api_bookings b WHERE b.shipment_id=s.id) ORDER BY s.updated_at LIMIT $1`, [Math.min(room, 3)])).rows : [];
  for (const { id } of due) {
    // Claimed first: two runs can never work on the same parcel.
    const claim = (await db.query<{ attempts: number }>("UPDATE shipments SET auto_dispatch='working',auto_dispatch_at=$2,auto_dispatch_attempts=auto_dispatch_attempts+1 WHERE id=$1 AND auto_dispatch IS NULL AND booking_reference IS NULL RETURNING auto_dispatch_attempts AS attempts", [id, new Date(now())])).rows[0];
    if (!claim) continue;
    try {
      const fee = await bookOne(id);
      await db.transaction(async t => {
        const s = (await t.query<{ reference: string }>("UPDATE shipments SET auto_dispatch='booked',auto_dispatch_note=NULL WHERE id=$1 RETURNING reference", [id])).rows[0];
        await notifyAdmins(t, `auto-booked:${id}`, 'Rider booked automatically', `GoCaby was booked for ${s.reference} at ${naira(fee)}.`, key, origin, '/admin/logistics', false);
      });
      out.booked++;
    } catch (e) {
      if (e instanceof Later && claim.attempts < MAX_ATTEMPTS) { await db.query("UPDATE shipments SET auto_dispatch=NULL,auto_dispatch_note=$2 WHERE id=$1", [id, e.message]); out.retried++; continue; }
      const known = e instanceof Later || e instanceof NeedsAdmin || e instanceof ApiError;
      await handOver(id, known ? (e as Error).message : 'Something unexpected went wrong. Check the shipment before booking.'); out.needsAdmin++;
    }
  }
  return out;

  async function handOver(id: string, reason: string) {
    await db.transaction(async t => {
      const s = (await t.query<{ reference: string }>("UPDATE shipments SET auto_dispatch='needs_admin',auto_dispatch_note=$2 WHERE id=$1 RETURNING reference", [id, reason.slice(0, 500)])).rows[0];
      await notifyAdmins(t, `auto-dispatch:${id}`, 'A delivery needs you', `${s.reference} was not booked automatically: ${reason}`, key, origin, '/admin/logistics');
    });
  }

  /** Returns the courier's fee once GoCaby has confirmed the booking. */
  async function bookOne(id: string): Promise<number> {
    const s = (await db.query<{ origin_area: string | null; zone_name: string | null; private_details: string | null; quote: { deliveryKobo?: number } | null; profile: string | null; pin: string | null; business: string | null }>(`SELECT s.origin_area,z.name AS zone_name,d.private_details,q.details AS quote,v.private_details AS profile,a.private_point AS pin,
        (SELECT business_name FROM vendor_applications x WHERE x.user_id=o.vendor_id LIMIT 1) AS business
      FROM shipments s JOIN order_requests o ON o.id=s.order_id LEFT JOIN order_deliveries d ON d.order_id=o.id LEFT JOIN delivery_zones z ON z.id=d.zone_id LEFT JOIN order_quotes q ON q.id=o.accepted_quote_id
      LEFT JOIN vendor_profiles v ON v.user_id=o.vendor_id LEFT JOIN vendor_pickup_areas a ON a.vendor_user_id=o.vendor_id WHERE s.id=$1`, [id])).rows[0];
    const read = <T>(x: string | null) => (x ? unseal(x, key) : null) as T | null;
    const from = read<LatLng>(s.pin), vendor = read<{ phone?: string; pickupAddress?: string }>(s.profile), pin = read<{ mapPoint?: LatLng }>(s.private_details)?.mapPoint;
    // Founder decision 29 Dec 2026: without the recipient's exact place, the rider goes by the address and phone.
    const centre = areaCentre(s.zone_name), to = pin ?? (centre && { ...centre, approximate: true });
    if (!from) throw new NeedsAdmin('The vendor has not saved an exact pickup location in Settings.');
    if (!vendor?.pickupAddress || !vendor.phone) throw new NeedsAdmin('The vendor has not saved a pickup address and phone number in Settings.');
    if (!to) throw new NeedsAdmin('The customer gave no map location, and Fendora has no map point for this area. Record the delivery point, then compare couriers.');
    if (!fitsArea(from, s.origin_area) || !fitsArea(to, s.zone_name)) throw new NeedsAdmin('A map location is far from the area it should be in. Check both points.');
    const paidKobo = s.quote?.deliveryKobo;
    if (typeof paidKobo !== 'number') throw new NeedsAdmin('The delivery charge the customer paid could not be read.');
    const version = async () => (await db.query<{ version: number }>('SELECT version FROM shipments WHERE id=$1', [id])).rows[0].version;

    await A.setPoints(SYSTEM, id, { version: await version(), pickup: { ...from, address: vendor.pickupAddress.slice(0, 200), contactName: (s.business ?? 'Fendora vendor').slice(0, 80), contactPhone: vendor.phone }, delivery: to });
    await L.verifyRoute(SYSTEM, id, { version: await version(), originChecked: true, destinationChecked: true, note: 'Map locations given by the vendor and the customer.' });
    const c = await C.compare(SYSTEM, id), go = c.offers.find(o => o.providerId === 'gocaby');
    if (!go || go.costKobo === null || !go.eligible) {
      const why = go?.blockers.join('; ') || 'GoCaby gave no price';
      if (go?.blockers.length === 1 && /^Price check failed \(PROVIDER_(TIMEOUT|UNREACHABLE|ERROR)\)$/.test(go.blockers[0])) throw new Later(`${why}.`);
      throw new NeedsAdmin(`${why}.`);
    }
    if (go.costKobo > paidKobo) throw new NeedsAdmin(`GoCaby now asks ${naira(go.costKobo)}, but the customer paid ${naira(paidKobo)} for delivery.`);
    await C.select(SYSTEM, c.id, { version: await version(), providerId: 'gocaby', ...(c.recommendedProviderId === 'gocaby' ? {} : { reason: APPROVAL }) });
    const q = await L.issueQuote(SYSTEM, id, { version: await version(), comparisonId: c.id });
    await L.recordProviderAcceptance(SYSTEM, id, { version: q.version, quoteId: q.quote.id, providerReference: 'Live GoCaby price', declaredValueAccepted: true, windowStart: new Date(now()).toISOString(), windowEnd: new Date(now() + 6 * 3600000).toISOString(), termsOverrideReason: APPROVAL });
    const b = await A.book(SYSTEM, id, { version: await version() });
    if (b.status !== 'confirmed') throw new NeedsAdmin('GoCaby may or may not have received the booking. Check their portal and resolve the attempt. Do not book again.');
    return go.costKobo;
  }
}
