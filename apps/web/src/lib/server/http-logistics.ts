import { recipientLocation } from './recipient-location.ts';
import type { Database } from './database.ts';
import { body } from './http-input.ts';
import { fail } from './identity.ts';
import { logistics, logisticsEnabled, logisticsStatus } from './logistics.ts';
import { logisticsFinance } from './logistics-finance.ts';
import { logisticsRetention } from './logistics-retention.ts';
import { logisticsApi } from './logistics-api.ts';
import { logisticsCompare } from './logistics-compare.ts';
import { logisticsBundles } from './logistics-bundles.ts';
// Logistics routes. Return null for paths they do not own; 404 for every
// logistics path while LOGISTICS_ENABLED is not "true" (the default).
//  Admin  GET  /api/admin/logistics/providers
//         POST /api/admin/logistics/providers                      {id,name,kind}
//         POST /api/admin/logistics/providers/:id/active           {active,version,reason}
//         POST /api/admin/logistics/providers/:id/terms            {terms,note,baseVersion}
//         GET  /api/admin/logistics/providers/:id/rate-cards
//         POST /api/admin/logistics/providers/:id/rate-cards       {zones,contractStatus,note}
//         GET/POST /api/admin/logistics/providers/:id/zone-areas   {deliveryZoneId,zoneCode}
//         POST /api/admin/logistics/rate-cards/:id/activate        {}
//         POST /api/admin/logistics/rate-cards/:id/overrides       {originArea,destinationZoneId,feeKobo,reason}
//         POST /api/admin/logistics/route-overrides/:id/deactivate {}
//         GET  /api/admin/logistics/shipments?bucket=&after=&limit=
//         GET  /api/admin/logistics/summary                         provider performance and delivery margin
//         POST /api/admin/logistics/orders/:orderId/shipment       {providerId}
//         GET  /api/admin/logistics/shipments/:id
//         POST /api/admin/logistics/shipments/:id/<action>         see ACTIONS (incl. preparation)
//         GET  /api/admin/logistics/shipments/:id/finance           charges + incidents
//         POST /api/admin/logistics/shipments/:id/charges           {kind,reason,minutesWaited?,arrivedAt?,amountKobo?,providerReference?,evidenceUploadIds?}
//         POST /api/admin/logistics/charges/:id/decision            {decision,payer?,note}
//         POST /api/admin/logistics/shipments/:id/incidents         {kind,description,evidenceUploadIds?}
//         POST /api/admin/logistics/incidents/:id/entries           {ledger,entry,amountKobo,reference?,note,aboveCeilingReason?}
//         POST /api/admin/logistics/incidents/:id/resolve           {version,status,resolution}
//         GET  /api/admin/logistics/invoices?providerId=
//         POST /api/admin/logistics/providers/:id/invoices          {invoiceNumber,periodStart,periodEnd,totalKobo,receivedOn?,lines?}
//         GET  /api/admin/logistics/invoices/:id                    invoice + lines + reconciliation
//         POST /api/admin/logistics/invoices/:id/lines              {version,lines}
//         POST /api/admin/logistics/invoices/:id/status             {version,status,note,override?,paymentReference?,paidOn?}
//         GET  /api/admin/logistics/margin?from=&to=
//         GET  /api/admin/logistics/retention                       preview (changes nothing)
//         POST /api/admin/logistics/retention/purge                 {shipmentIds,confirm:"PURGE <n>",termsOverrideReason?} (needs LOGISTICS_RETENTION_PURGE=true)
//         POST /api/admin/logistics/shipments/:id/hold              {reason}
//         POST /api/admin/logistics/holds/:id/release               {reason}
//  Provider API (JAM-Forte); bookings also need LOGISTICS_API_BOOKINGS=true and an unpaused provider:
//         GET  /api/admin/logistics/providers/:id/api               integration status (never credentials)
//         POST /api/admin/logistics/providers/:id/api/check         reads pricing, billing, notification settings
//         POST /api/admin/logistics/providers/:id/api/paused        {paused,reason?,version,environment?} kill switch
//         GET  /api/admin/logistics/api-exceptions                  uncertain bookings, unmatched/failed webhooks
//         GET  /api/admin/logistics/shipments/:id/api               bookings + webhooks for one shipment
//         POST /api/admin/logistics/shipments/:id/points            {version,pickup:{lat,lng,address,city?,state?},delivery:{lat,lng}}
//         POST /api/admin/logistics/shipments/:id/provider-quote    {} live provider fee (read-only)
//         POST /api/admin/logistics/shipments/:id/api-booking       {version}
//         POST /api/admin/logistics/api-bookings/:id/resolve        {outcome:'confirmed'|'not_created',providerOrderId?,trackingNumber?,note}
//         GET  /api/admin/logistics/api-bookings/:id/provider-orders provider orders carrying this shipment's reference
//         POST /api/admin/logistics/shipments/:id/provider-refresh  {} reads the order from the provider, records its status
//         GET  /api/admin/logistics/providers/:id/api/webhook       provider's webhook config (never the secret)
//         POST /api/admin/logistics/providers/:id/api/webhook       {url,rotateSecret?} JAM-Forte: Fendora-generated secret; GoCaby: PUT + rotate, secret sealed
//         POST /api/admin/logistics/providers/:id/api/webhook/test  {} GoCaby sends a test delivery
//         POST /api/admin/logistics/providers/:id/api/readiness     {version,item,confirmed,note} what GoCaby confirmed outside its API
//         POST /api/admin/logistics/providers/:id/api/reconcile     {} Fendora's bookings against the courier's list (read-only)
//         POST /api/admin/logistics/providers/:id/api/invoices      {import?} JAM-Forte postpaid invoices vs bookings; import closed ones into Invoices
//         POST /api/admin/logistics/api-bookings/:id/cancel         {note,confirmedWithProvider?} frees the shipment for one new booking
//  Combined deliveries (multi-vendor gift bundles; also need LOGISTICS_BUNDLES=true):
//  Customer GET/POST /api/logistics/bundles                     mine / {orderIds} deliver these together
//           GET  /api/logistics/bundles/:id   POST /api/logistics/bundles/:id/leave
//  Admin    GET  /api/admin/logistics/bundles?state=   GET /api/admin/logistics/bundles/:id
//           POST /api/admin/logistics/bundles/:id/quote          {version,providerId,mode:'estimate'|'confirmed',providerCostKobo?,providerReference?,totalKobo?,validHours?,allowHigher?,note?}
//           POST /api/admin/logistics/bundles/:id/split          {version,reason} separate deliveries instead
//           Booking: POST shipments/:leadId/api-booking books the whole trip (multi-stop couriers only)
//  Choosing a courier (prices only; nothing here books):
//         GET/POST /api/admin/logistics/shipments/:id/comparison    latest comparison / {} compare all couriers now
//         POST /api/admin/logistics/comparisons/:id/select          {version,providerId,reason?} reason needed to override
//         GET  /api/admin/logistics/shipments/:id/combinable        other parcels for the same recipient address
//         POST /api/admin/logistics/route-comparison                {shipmentIds} separate trips against one multi-stop trip (estimate only)
//  Public  GET  /api/logistics/nearby?productId=&zoneId=            closer vendors (needs LOGISTICS_NEARBY_VENDORS=true)
//  Provider webhooks: POST /api/logistics/webhooks/:provider (app/api/logistics/webhooks/[provider]/route.ts)
//  Any    GET  /api/logistics/status                             {enabled} (no database access)
//  Customer GET /api/logistics/orders/:orderId                 own order: progress + delivery code once a rider is booked
//         POST /api/logistics/orders/:orderId/location-link       {} own order: token for the recipient's private link
//  Recipient POST /api/logistics/recipient-location            {token,latitude?,longitude?,accuracy?} no account; the signed token is the permission
//  Vendor GET  /api/vendor/logistics/orders/:orderId
//         GET  /api/vendor/logistics/pickup-area
//         POST /api/vendor/logistics/pickup-area                   {area,version?,mapLocation?}
//         POST /api/vendor/logistics/shipments/:id/preparation     {version,task,...task fields}
//         POST /api/vendor/logistics/shipments/:id/transition      {version,to,reason?}
const ACTIONS: Record<string, string[]> = {
  parcel: ['version', 'declaredValueKobo', 'weightGrams', 'dimensionsMm', 'categories', 'originArea', 'deliveryMode'],
  'verify-route': ['version', 'originChecked', 'destinationChecked', 'note'],
  quote: ['version', 'zoneCode', 'adjustmentKobo', 'adjustmentReason', 'comparisonId'],
  'risk-approval': ['version', 'note', 'providerApprovalReference', 'insuranceNote'],
  'provider-acceptance': ['version', 'quoteId', 'providerReference', 'declaredValueAccepted', 'windowStart', 'windowEnd', 'termsOverrideReason'],
  'amend-quote': ['version', 'reason', 'totalKobo', 'providerCostKobo'],
  reassign: ['version', 'providerId', 'reason'],
  preparation: ['version', 'task', 'note', 'serials', 'notApplicable', 'reason', 'weightGrams', 'dimensionsMm', 'reference', 'confirmed', 'uploadIds'],
  transition: ['version', 'to', 'reason', 'evidenceUploadIds', 'occurredAt', 'bookingReference', 'riderName', 'riderPhone', 'riderIdReference', 'recipientConfirmation', 'exceptionApproved', 'includesRecipientPhoto'],
  'delivery-code': ['version', 'code'],
};
export async function logisticsResponse(req: Request, path: string[], db: Database, secret: string | undefined, headers: Headers, settings: { outboxKey: string }): Promise<Response | null> {
  const admin = path[0] === 'admin' && path[1] === 'logistics', vendor = path[0] === 'vendor' && path[1] === 'logistics';
  if (path.length === 2 && path[0] === 'logistics' && path[1] === 'status' && req.method === 'GET') return Response.json(logisticsStatus(), { headers });
  if (path.length === 2 && path[0] === 'logistics' && path[1] === 'nearby' && req.method === 'GET') {
    if (!logisticsEnabled() || process.env.LOGISTICS_NEARBY_VENDORS !== 'true') return Response.json({ distanceKm: null, closer: [] }, { headers });
    const q = new URL(req.url).searchParams;
    return Response.json(await logisticsCompare(db, settings.outboxKey).nearby(q.get('productId') ?? '', q.get('zoneId') ?? ''), { headers });
  }
  if (req.method === 'POST' && path[0] === 'logistics' && ((path.length === 2 && path[1] === 'recipient-location') || (path.length === 4 && path[1] === 'orders' && path[3] === 'location-link'))) {
    if (!logisticsEnabled()) fail(404, 'NOT_FOUND', 'Endpoint not found.');
    const input = await body(req), places = recipientLocation(db, settings.outboxKey), making = path.length === 4;
    if (Object.keys(input).some(k => making || !['token', 'latitude', 'longitude', 'accuracy'].includes(k))) fail(400, 'UNKNOWN_FIELD', 'Unexpected request fields.');
    if (making) return Response.json(await places.link(secret, path[2]), { headers });
    const located = ['latitude', 'longitude', 'accuracy'].some(k => k in input);
    return Response.json(await places.share(input.token, located ? { latitude: input.latitude, longitude: input.longitude, accuracy: input.accuracy } : undefined), { headers });
  }
  const customer = path[0] === 'logistics' && path[1] === 'orders' && path.length === 3;
  const customerBundles = path[0] === 'logistics' && path[1] === 'bundles' && path.length >= 2 && path.length <= 4;
  if (!admin && !vendor && !customer && !customerBundles) return null;
  if (!logisticsEnabled()) fail(404, 'NOT_FOUND', 'Endpoint not found.');
  const service = logistics(db, settings.outboxKey), finance = logisticsFinance(db), retention = logisticsRetention(db, settings.outboxKey), api = logisticsApi(db, settings.outboxKey), compare = logisticsCompare(db, settings.outboxKey), p = path.slice(2), json = (value: unknown) => Response.json(value, { headers });
  const fields = async (allowed: string[]) => {
    const input = await body(req);
    if (Object.keys(input).some(k => !allowed.includes(k))) fail(400, 'UNKNOWN_FIELD', 'Unexpected request fields.');
    return input;
  };
  const bundles = logisticsBundles(db, settings.outboxKey);
  if (customerBundles) {
    const q = path.slice(2), noStore = new Headers(headers); noStore.set('cache-control', 'no-store');
    const out = (v: unknown) => Response.json(v, { headers: noStore });
    if (req.method === 'GET' && q.length === 0) return out(await bundles.mine(secret));
    if (req.method === 'POST' && q.length === 0) return out(await bundles.create(secret, await fields(['orderIds'])));
    if (req.method === 'GET' && q.length === 1) return out(await bundles.detail(secret, q[0], 'customer'));
    if (req.method === 'POST' && q.length === 2 && q[1] === 'leave') { await fields([]); return out(await bundles.leave(secret, q[0])); }
    fail(404, 'NOT_FOUND', 'Endpoint not found.');
  }
  if (customer) {
    if (req.method !== 'GET') fail(404, 'NOT_FOUND', 'Endpoint not found.');
    const noStore = new Headers(headers); noStore.set('cache-control', 'no-store');
    return Response.json(await service.customerView(secret, path[2]), { headers: noStore });
  }
  if (vendor) {
    if (req.method === 'GET' && p.length === 2 && p[0] === 'orders') return json(await service.vendorView(secret, p[1]));
    if (p.length === 1 && p[0] === 'pickup-area') return json(req.method === 'GET' ? await service.pickupArea(secret) : await service.savePickupArea(secret, await fields(['area', 'version', 'mapLocation'])));
    if (req.method === 'POST' && p.length === 3 && p[0] === 'shipments' && p[2] === 'preparation') return json(await service.recordPreparation(secret, p[1], await fields(ACTIONS.preparation), 'vendor'));
    if (req.method === 'POST' && p.length === 3 && p[0] === 'shipments' && p[2] === 'transition') return json(await service.transition(secret, p[1], await fields(['version', 'to', 'reason']), 'vendor'));
    fail(404, 'NOT_FOUND', 'Endpoint not found.');
  }
  if (req.method === 'GET') {
    if (p.length === 1 && p[0] === 'providers') return json({ providers: await service.providers(secret) });
    if (p.length === 3 && p[0] === 'providers' && p[2] === 'rate-cards') return json({ rateCards: await service.rateCards(secret, p[1]) });
    if (p.length === 3 && p[0] === 'providers' && p[2] === 'zone-areas') return json({ zoneAreas: await service.zoneAreas(secret, p[1]) });
    if (p.length === 1 && p[0] === 'shipments') return json(await service.list(secret, new URL(req.url).searchParams));
    if (p.length === 1 && p[0] === 'summary') return json(await service.summary(secret));
    if (p.length === 2 && p[0] === 'shipments') return json(await service.detail(secret, p[1]));
    if (p.length === 3 && p[0] === 'shipments' && p[2] === 'finance') return json(await finance.shipmentFinance(secret, p[1]));
    if (p.length === 1 && p[0] === 'invoices') return json(await finance.invoices(secret, new URL(req.url).searchParams));
    if (p.length === 2 && p[0] === 'invoices') return json(await finance.invoice(secret, p[1]));
    if (p.length === 1 && p[0] === 'margin') return json(await finance.margin(secret, new URL(req.url).searchParams));
    if (p.length === 1 && p[0] === 'retention') return json(await retention.preview(secret));
    if (p.length === 3 && p[0] === 'providers' && p[2] === 'api') return json(await api.status(secret, p[1]));
    if (p.length === 1 && p[0] === 'api-exceptions') return json(await api.exceptions(secret));
    if (p.length === 1 && p[0] === 'bundles') return json(await bundles.list(secret, new URL(req.url).searchParams));
    if (p.length === 2 && p[0] === 'bundles') return json(await bundles.detail(secret, p[1], 'admin'));
    if (p.length === 3 && p[0] === 'shipments' && p[2] === 'api') return json(await api.shipmentApi(secret, p[1]));
    if (p.length === 3 && p[0] === 'api-bookings' && p[2] === 'provider-orders') return json(await api.findProviderOrders(secret, p[1]));
    if (p.length === 4 && p[0] === 'providers' && p[2] === 'api' && p[3] === 'webhook') return json(await api.webhookConfig(secret, p[1]));
    if (p.length === 3 && p[0] === 'shipments' && p[2] === 'comparison') return json(await compare.latest(secret, p[1]));
    if (p.length === 3 && p[0] === 'shipments' && p[2] === 'combinable') return json(await compare.combinable(secret, p[1]));
  } else if (req.method === 'POST') {
    if (p.length === 3 && p[0] === 'shipments' && p[2] === 'comparison') { await fields([]); return json(await compare.compare(secret, p[1])); }
    if (p.length === 3 && p[0] === 'comparisons' && p[2] === 'select') return json(await compare.select(secret, p[1], await fields(['version', 'providerId', 'reason'])));
    if (p.length === 1 && p[0] === 'route-comparison') return json(await compare.compareRoutes(secret, await fields(['shipmentIds'])));
    if (p.length === 4 && p[0] === 'providers' && p[2] === 'api' && p[3] === 'readiness') return json(await api.setReadiness(secret, p[1], await fields(['version', 'item', 'confirmed', 'riskAccepted', 'note'])));
    if (p.length === 4 && p[0] === 'providers' && p[2] === 'api' && p[3] === 'reconcile') { await fields([]); return json(await api.reconcileBookings(secret, p[1])); }
    if (p.length === 3 && p[0] === 'bundles' && p[2] === 'quote') return json(await bundles.quote(secret, p[1], await fields(['version', 'providerId', 'mode', 'providerCostKobo', 'providerReference', 'totalKobo', 'validHours', 'allowHigher', 'note'])));
    if (p.length === 3 && p[0] === 'bundles' && p[2] === 'split') return json(await bundles.split(secret, p[1], await fields(['version', 'reason'])));
    if (p.length === 4 && p[0] === 'providers' && p[2] === 'api' && p[3] === 'invoices') return json(await api.reconcileInvoices(secret, p[1], await fields(['import'])));
    if (p.length === 3 && p[0] === 'api-bookings' && p[2] === 'cancel') return json(await api.cancelBooking(secret, p[1], await fields(['note', 'confirmedWithProvider'])));
    if (p.length === 4 && p[0] === 'providers' && p[2] === 'api' && p[3] === 'check') { await fields([]); return json(await api.checkAccount(secret, p[1])); }
    if (p.length === 4 && p[0] === 'providers' && p[2] === 'api' && p[3] === 'paused') return json(await api.setPaused(secret, p[1], await fields(['paused', 'reason', 'version', 'environment'])));
    if (p.length === 4 && p[0] === 'providers' && p[2] === 'api' && p[3] === 'webhook') return json(await api.registerWebhook(secret, p[1], await fields(['url', 'rotateSecret'])));
    if (p.length === 5 && p[0] === 'providers' && p[2] === 'api' && p[3] === 'webhook' && p[4] === 'test') { await fields([]); return json(await api.testWebhook(secret, p[1])); }
    if (p.length === 3 && p[0] === 'shipments' && p[2] === 'provider-refresh') { await fields([]); return json(await api.refreshShipment(secret, p[1])); }
    if (p.length === 3 && p[0] === 'shipments' && p[2] === 'points') return json(await api.setPoints(secret, p[1], await fields(['version', 'pickup', 'delivery'])));
    if (p.length === 3 && p[0] === 'shipments' && p[2] === 'provider-quote') { await fields([]); return json(await api.providerQuote(secret, p[1])); }
    if (p.length === 3 && p[0] === 'shipments' && p[2] === 'api-booking') return json(await api.book(secret, p[1], await fields(['version'])));
    if (p.length === 3 && p[0] === 'api-bookings' && p[2] === 'resolve') return json(await api.resolveBooking(secret, p[1], await fields(['outcome', 'providerOrderId', 'trackingNumber', 'note'])));
    if (p.length === 1 && p[0] === 'providers') return json(await service.createProvider(secret, await fields(['id', 'name', 'kind'])));
    if (p.length === 3 && p[0] === 'providers') {
      if (p[2] === 'active') return json(await service.setProviderActive(secret, p[1], await fields(['active', 'version', 'reason'])));
      if (p[2] === 'terms') return json(await service.publishTerms(secret, p[1], await fields(['terms', 'note', 'baseVersion'])));
      if (p[2] === 'rate-cards') return json(await service.createRateCard(secret, p[1], await fields(['zones', 'contractStatus', 'note'])));
      if (p[2] === 'zone-areas') return json(await service.mapZoneArea(secret, p[1], await fields(['deliveryZoneId', 'zoneCode'])));
    }
    if (p.length === 3 && p[0] === 'rate-cards' && p[2] === 'activate') { await fields([]); return json(await service.activateRateCard(secret, p[1])); }
    if (p.length === 3 && p[0] === 'rate-cards' && p[2] === 'overrides') return json(await service.addRouteOverride(secret, p[1], await fields(['originArea', 'destinationZoneId', 'feeKobo', 'reason'])));
    if (p.length === 3 && p[0] === 'route-overrides' && p[2] === 'deactivate') { await fields([]); return json(await service.deactivateRouteOverride(secret, p[1])); }
    if (p.length === 2 && p[0] === 'retention' && p[1] === 'purge') return json(await retention.purge(secret, await fields(['shipmentIds', 'confirm', 'termsOverrideReason'])));
    if (p.length === 3 && p[0] === 'shipments' && p[2] === 'hold') return json(await retention.placeHold(secret, p[1], await fields(['reason', 'version'])));
    if (p.length === 3 && p[0] === 'holds' && p[2] === 'release') return json(await retention.releaseHold(secret, p[1], await fields(['reason'])));
    if (p.length === 3 && p[0] === 'shipments' && p[2] === 'charges') return json(await finance.proposeCharge(secret, p[1], await fields(['kind', 'reason', 'minutesWaited', 'arrivedAt', 'amountKobo', 'providerReference', 'evidenceUploadIds'])));
    if (p.length === 3 && p[0] === 'charges' && p[2] === 'decision') return json(await finance.decideCharge(secret, p[1], await fields(['decision', 'payer', 'note'])));
    if (p.length === 3 && p[0] === 'shipments' && p[2] === 'incidents') return json(await finance.openIncident(secret, p[1], await fields(['kind', 'description', 'evidenceUploadIds'])));
    if (p.length === 3 && p[0] === 'incidents' && p[2] === 'entries') return json(await finance.addIncidentEntry(secret, p[1], await fields(['ledger', 'entry', 'amountKobo', 'reference', 'note', 'aboveCeilingReason'])));
    if (p.length === 3 && p[0] === 'incidents' && p[2] === 'resolve') return json(await finance.resolveIncident(secret, p[1], await fields(['version', 'status', 'resolution'])));
    if (p.length === 3 && p[0] === 'providers' && p[2] === 'invoices') return json(await finance.recordInvoice(secret, p[1], await fields(['invoiceNumber', 'periodStart', 'periodEnd', 'totalKobo', 'receivedOn', 'lines'])));
    if (p.length === 3 && p[0] === 'invoices' && p[2] === 'lines') return json(await finance.addInvoiceLines(secret, p[1], await fields(['version', 'lines'])));
    if (p.length === 3 && p[0] === 'invoices' && p[2] === 'status') return json(await finance.setInvoiceStatus(secret, p[1], await fields(['version', 'status', 'note', 'override', 'paymentReference', 'paidOn'])));
    if (p.length === 3 && p[0] === 'orders' && p[2] === 'shipment') return json(await service.openShipment(secret, p[1], await fields(['providerId'])));
    if (p.length === 3 && p[0] === 'shipments' && ACTIONS[p[2]]) {
      const input = await fields(ACTIONS[p[2]]), id = p[1];
      switch (p[2]) {
        case 'parcel': return json(await service.updateParcel(secret, id, input));
        case 'verify-route': return json(await service.verifyRoute(secret, id, input));
        case 'quote': return json(await service.issueQuote(secret, id, input));
        case 'risk-approval': return json(await service.approveRisk(secret, id, input));
        case 'provider-acceptance': return json(await service.recordProviderAcceptance(secret, id, input));
        case 'amend-quote': return json(await service.amendQuote(secret, id, input));
        case 'reassign': return json(await service.reassignProvider(secret, id, input));
        case 'transition': return json(await service.transition(secret, id, input, 'admin'));
        case 'preparation': return json(await service.recordPreparation(secret, id, input, 'admin'));
        case 'delivery-code': return json(await service.checkDeliveryCode(secret, id, input));
      }
    }
  }
  fail(404, 'NOT_FOUND', 'Endpoint not found.');
}
