// Logistics money records: extra charges, incidents and claims, provider invoices, margin report.
// Records only: nothing here charges, pays or refunds anyone. Customer refunds still go through the
// existing refund flow (founder approval). Unused unless LOGISTICS_ENABLED=true (http-logistics.ts).
import { randomUUID } from 'node:crypto';
import type { Database, Sql } from './database.ts';
import { actor, uuid } from './catalogue.ts';
import { fail, text } from './identity.ts';
import { LogisticsRuleError } from '../logistics/errors.ts';
import { parseTerms, unconfirmedTerms } from '../logistics/terms.ts';
import { cancellationCharge, claimCeiling, waitingCharge } from '../logistics/charges.ts';
import { reconcileInvoice, type ExpectedShipment, type InvoiceLine } from '../logistics/reconcile.ts';
import { RIDER_ENGAGED_STATES, type ShipmentState } from '../logistics/states.ts';

const CHARGE_KINDS = ['waiting', 'cancellation', 'return', 'redelivery', 'additional_stop', 'other'] as const;
const PAYERS = ['fendora', 'customer', 'vendor', 'provider'] as const;
const INCIDENT_KINDS = ['damage', 'loss', 'delay', 'wrong_item', 'theft', 'rider_conduct', 'other'] as const;
const LEDGERS = ['customer_refund', 'provider_claim', 'vendor_recovery'] as const;
const ENTRIES = ['expected', 'received', 'paid', 'written_off'] as const;
// What each ledger's entries mean: a refund is paid to the customer; claims and recoveries are received by Fendora.
const ENTRY_FOR: Record<typeof LEDGERS[number], readonly string[]> = { customer_refund: ['expected', 'paid', 'written_off'], provider_claim: ['expected', 'received', 'written_off'], vendor_recovery: ['expected', 'received', 'written_off'] };

function money(value: unknown, name: string, min = 0) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > 1e12) fail(400, 'INVALID_AMOUNT', `Check ${name}.`);
  return value;
}
function day(value: unknown, name: string) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) fail(400, 'INVALID_INPUT', `Check ${name}.`);
  return value;
}
function oneOf<T extends string>(value: unknown, list: readonly T[], name: string): T {
  if (!list.includes(value as T)) fail(400, 'INVALID_INPUT', `Choose ${name}.`);
  return value as T;
}
const optional = (v: unknown, name: string, min: number, max: number) => v === undefined || v === null || v === '' ? null : text(v, name, min, max);

type Shipment = { id: string; order_id: string; provider_id: string; reference: string; state: ShipmentState; version: number; accepted_quote_id: string | null; declared_value_kobo: string | null; declared_value_confirmed_at: Date | null; booking_reference: string | null };

export function logisticsFinance(db: Database, now: () => number = Date.now) {
  async function tx<T>(fn: (t: Sql) => Promise<T>) {
    try { return await db.transaction(fn); }
    catch (e) { if (e instanceof LogisticsRuleError) fail(e.code === 'INVALID_INPUT' || e.code === 'INVALID_AMOUNT' ? 400 : 409, e.code, e.message); throw e; }
  }
  async function shipment(t: Sql, id: string) {
    const s = (await t.query<Shipment>('SELECT id,order_id,provider_id,reference,state,version,accepted_quote_id,declared_value_kobo,declared_value_confirmed_at,booking_reference FROM shipments WHERE id=$1 FOR UPDATE', [uuid(id)])).rows[0];
    if (!s) fail(404, 'NOT_FOUND', 'Shipment not found.');
    return s;
  }
  async function terms(t: Sql, providerId: string) {
    const row = (await t.query<{ version: number; terms: unknown }>('SELECT version,terms FROM logistics_provider_terms WHERE provider_id=$1 ORDER BY version DESC LIMIT 1', [providerId])).rows[0];
    if (!row) fail(409, 'TERMS_REQUIRED', 'Publish terms for this provider first.');
    return { version: row.version, terms: parseTerms(row.terms) };
  }
  async function notSelf(t: Sql, by: string, orderId: string) {
    const o = (await t.query<{ customer_id: string; vendor_id: string }>('SELECT customer_id,vendor_id FROM order_requests WHERE id=$1', [orderId])).rows[0];
    if (o && (by === o.customer_id || by === o.vendor_id)) fail(403, 'SELF_REVIEW', 'Another operator must handle this order.');
  }
  async function evidence(t: Sql, ids: unknown) {
    if (ids === undefined) return [];
    if (!Array.isArray(ids) || ids.length > 20) fail(400, 'INVALID_INPUT', 'Check evidence uploads.');
    const list = [...new Set(ids.map(uuid))];
    if (list.length && (await t.query("SELECT id FROM uploads WHERE id=ANY($1::uuid[]) AND purpose IN ('proof','parcel') AND status<>'rejected'", [list])).rows.length !== list.length) fail(400, 'EVIDENCE_NOT_FOUND', 'Upload each evidence photo before attaching it.');
    return list;
  }
  /** Adds an audit line to the shipment's custody history without changing its state. */
  async function note(t: Sql, s: Shipment, by: string, type: string, text: string, files: string[] = []) {
    await t.query('UPDATE shipments SET version=version+1,updated_at=now() WHERE id=$1', [s.id]);
    await t.query("INSERT INTO shipment_events(id,shipment_id,shipment_version,actor_id,actor_role,event_type,from_state,to_state,note,evidence_upload_ids,occurred_at) VALUES($1,$2,$3,$4,'admin',$5,$6,$6,$7,$8,$9)",
      [randomUUID(), s.id, s.version + 1, by, type, s.state, text, files, new Date(now())]);
  }
  const presentCharge = (c: Record<string, unknown>) => ({ id: c.id, shipmentId: c.shipment_id, kind: c.kind, amountKobo: Number(c.amount_kobo), basis: c.basis, dedupeKey: c.dedupe_key, providerReference: c.provider_reference, reason: c.reason, evidenceUploadIds: c.evidence_upload_ids, status: c.status, payer: c.payer, decisionNote: c.decision_note, createdAt: c.created_at, decidedAt: c.decided_at });

  async function invoiceView(t: Sql, id: string) {
    const inv = (await t.query<{ id: string; provider_id: string; invoice_number: string; period_start: Date; period_end: Date; total_kobo: string; received_on: Date; due_on: Date; status: string; status_note: string | null; payment_reference: string | null; paid_on: Date | null; version: number; created_at: Date }>('SELECT * FROM provider_invoices WHERE id=$1', [uuid(id)])).rows[0];
    if (!inv) fail(404, 'NOT_FOUND', 'Invoice not found.');
    const lines = (await t.query<{ id: string; booking_reference: string | null; shipment_id: string | null; charge_id: string | null; amount_kobo: string; description: string }>('SELECT id,booking_reference,shipment_id,charge_id,amount_kobo,description FROM provider_invoice_lines WHERE invoice_id=$1 ORDER BY created_at,booking_reference NULLS LAST,id', [inv.id])).rows
      .map((l): InvoiceLine => ({ id: l.id, bookingReference: l.booking_reference, shipmentId: l.shipment_id, chargeId: l.charge_id, amountKobo: Number(l.amount_kobo), description: l.description }));
    const shipmentIds = [...new Set(lines.map(l => l.shipmentId).filter((x): x is string => !!x))];
    const expected = (await t.query<{ id: string; reference: string; booking_reference: string | null; state: string; cost: string | null; charges: string; charge_ids: string[] }>(
      `SELECT s.id,s.reference,s.booking_reference,s.state,q.provider_cost_kobo AS cost,
         coalesce((SELECT sum(c.amount_kobo) FROM shipment_charges c WHERE c.shipment_id=s.id AND c.status='approved'),0) AS charges,
         coalesce((SELECT array_agg(c.id) FROM shipment_charges c WHERE c.shipment_id=s.id AND c.status='approved'),'{}') AS charge_ids
       FROM shipments s LEFT JOIN shipment_quotes q ON q.id=s.accepted_quote_id WHERE s.id=ANY($1::uuid[])`, [shipmentIds])).rows
      .map((r): ExpectedShipment => ({ shipmentId: r.id, reference: r.reference, bookingReference: r.booking_reference, state: r.state, providerCostKobo: r.cost === null ? null : Number(r.cost), approvedChargesKobo: Number(r.charges), chargeIds: r.charge_ids }));
    const elsewhere = (await t.query<{ shipment_id: string | null; charge_id: string | null }>('SELECT shipment_id,charge_id FROM provider_invoice_lines WHERE invoice_id<>$1 AND (shipment_id=ANY($2::uuid[]) OR charge_id IS NOT NULL)', [inv.id, shipmentIds])).rows;
    const approvedChargeIds = new Set(expected.flatMap(e => e.chargeIds));
    const result = reconcileInvoice({ totalKobo: Number(inv.total_kobo), lines, expected, approvedChargeIds,
      billedElsewhere: { shipmentIds: new Set(elsewhere.filter(r => r.shipment_id && !r.charge_id).map(r => r.shipment_id!)), chargeIds: new Set(elsewhere.map(r => r.charge_id).filter((x): x is string => !!x)) } });
    const today = new Date(now()).toISOString().slice(0, 10);
    return { invoice: { id: inv.id, providerId: inv.provider_id, invoiceNumber: inv.invoice_number, periodStart: inv.period_start, periodEnd: inv.period_end, totalKobo: Number(inv.total_kobo), receivedOn: inv.received_on, dueOn: inv.due_on,
      overdue: inv.status !== 'paid' && new Date(inv.due_on).toISOString().slice(0, 10) < today, status: inv.status, statusNote: inv.status_note, paymentReference: inv.payment_reference, paidOn: inv.paid_on, version: inv.version }, lines, reconciliation: result };
  }

  return {
    async shipmentFinance(secret: string | undefined, shipmentId: string) {
      return tx(async t => {
        await actor(t, secret, 'admin');
        const id = uuid(shipmentId);
        const charges = (await t.query('SELECT * FROM shipment_charges WHERE shipment_id=$1 ORDER BY created_at,id', [id])).rows.map(presentCharge);
        const incidents = (await t.query<Record<string, unknown> & { id: string }>('SELECT * FROM logistics_incidents WHERE shipment_id=$1 ORDER BY created_at,id', [id])).rows;
        const entries = (await t.query<Record<string, unknown> & { incident_id: string }>('SELECT * FROM logistics_incident_entries WHERE incident_id=ANY($1::uuid[]) ORDER BY created_at,id', [incidents.map(i => i.id)])).rows;
        return { charges, incidents: incidents.map(i => {
          const mine = entries.filter(e => e.incident_id === i.id);
          const sum = (ledger: string, entry: string) => mine.filter(e => e.ledger === ledger && e.entry === entry).reduce((a, e) => a + Number(e.amount_kobo), 0);
          return { id: i.id, kind: i.kind, status: i.status, description: i.description, evidenceUploadIds: i.evidence_upload_ids, claimCeilingKobo: i.claim_ceiling_kobo === null ? null : Number(i.claim_ceiling_kobo), resolution: i.resolution, version: i.version, createdAt: i.created_at, resolvedAt: i.resolved_at,
            entries: mine.map(e => ({ id: e.id, ledger: e.ledger, entry: e.entry, amountKobo: Number(e.amount_kobo), reference: e.reference, note: e.note, createdAt: e.created_at })),
            totals: { refundExpectedKobo: sum('customer_refund', 'expected'), refundPaidKobo: sum('customer_refund', 'paid'), claimExpectedKobo: sum('provider_claim', 'expected'), claimReceivedKobo: sum('provider_claim', 'received'), recoveryExpectedKobo: sum('vendor_recovery', 'expected'), recoveryReceivedKobo: sum('vendor_recovery', 'received') } };
        }) };
      });
    },

    /** A provider's extra charge, worked out from the terms where they define it. Starts as proposed. */
    async proposeCharge(secret: string | undefined, shipmentId: string, input: Record<string, unknown>) {
      const kind = oneOf(input.kind, CHARGE_KINDS, 'the kind of charge');
      const reason = text(input.reason, 'reason', 5, 1000), providerReference = optional(input.providerReference, 'provider reference', 3, 200);
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const s = await shipment(t, shipmentId);
        await notSelf(t, by, s.order_id);
        const files = await evidence(t, input.evidenceUploadIds);
        const { version: termsVersion, terms: tm } = await terms(t, s.provider_id);
        let amount: number, basis: Record<string, unknown>, dedupe: string;
        if (kind === 'waiting') {
          const minutes = money(input.minutesWaited, 'minutes waited');
          const arrivedAt = optional(input.arrivedAt, 'arrival time', 10, 40);
          if (!providerReference && !arrivedAt) fail(400, 'INVALID_INPUT', 'Give the provider’s reference or the rider’s arrival time, so the same wait is not charged twice.');
          const w = waitingCharge(minutes, tm);
          amount = w.amountKobo; basis = { minutesWaited: minutes, ...w, freeMinutes: tm.freeWaitingMinutes.value, blockMinutes: tm.waitingBlockMinutes.value, blockFeeKobo: tm.waitingBlockFeeKobo.value, rounding: tm.waitingRounding.value };
          dedupe = `waiting:${providerReference ?? arrivedAt}`;
        } else if (kind === 'cancellation') {
          const dispatched = (await t.query("SELECT 1 FROM shipment_events WHERE shipment_id=$1 AND to_state='rider_assigned' LIMIT 1", [s.id])).rows.length > 0 || RIDER_ENGAGED_STATES.has(s.state);
          const cost = s.accepted_quote_id ? Number((await t.query<{ c: string }>('SELECT provider_cost_kobo AS c FROM shipment_quotes WHERE id=$1', [s.accepted_quote_id])).rows[0].c) : null;
          if (cost === null) fail(409, 'QUOTE_NOT_ACCEPTED', 'There is no provider-accepted quote to base a cancellation charge on.');
          const c = cancellationCharge(cost, dispatched, tm);
          if (!dispatched) fail(409, 'NOT_DISPATCHED', 'No rider was dispatched, so the cancellation charge does not apply.');
          amount = c.amountKobo; basis = { deliveryFeeKobo: cost, bps: tm.cancellationAfterDispatchBps.value };
          dedupe = 'cancellation';
        } else {
          amount = money(input.amountKobo, 'amount', 1);
          if (!providerReference) fail(400, 'INVALID_INPUT', 'Give the provider’s reference for this charge.');
          basis = { quoted: true }; dedupe = `${kind}:${providerReference}`;
        }
        basis = { ...basis, termsVersion, unconfirmedTerms: unconfirmedTerms(tm) };
        if ((await t.query('SELECT 1 FROM shipment_charges WHERE shipment_id=$1 AND kind=$2 AND dedupe_key=$3', [s.id, kind, dedupe])).rows.length) fail(409, 'DUPLICATE_CHARGE', 'This charge is already recorded for this shipment.');
        if (providerReference && (await t.query("SELECT 1 FROM shipment_charges WHERE provider_id=$1 AND provider_reference=$2 AND shipment_id<>$3", [s.provider_id, providerReference, s.id])).rows.length) fail(409, 'DUPLICATE_CHARGE', 'This provider reference is already used on another shipment’s charge.');
        const id = randomUUID();
        await t.query('INSERT INTO shipment_charges(id,shipment_id,provider_id,kind,amount_kobo,basis,dedupe_key,provider_reference,reason,evidence_upload_ids,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
          [id, s.id, s.provider_id, kind, amount, JSON.stringify(basis), dedupe, providerReference, reason, files, by]);
        await note(t, s, by, 'charge_proposed', `${kind.replaceAll('_', ' ')} charge ₦${amount / 100} proposed: ${reason}`, files);
        return { id, amountKobo: amount, basis, status: 'proposed' };
      });
    },
    async decideCharge(secret: string | undefined, chargeId: string, input: Record<string, unknown>) {
      const decision = oneOf(input.decision, ['approve', 'reject'] as const, 'approve or reject');
      const decisionNote = text(input.note, 'decision note', 5, 1000);
      const payer = decision === 'approve' ? oneOf(input.payer, PAYERS, 'who pays this charge') : null;
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const c = (await t.query<{ id: string; shipment_id: string; status: string; amount_kobo: string; kind: string; evidence_upload_ids: string[]; provider_reference: string | null }>('SELECT * FROM shipment_charges WHERE id=$1 FOR UPDATE', [uuid(chargeId)])).rows[0];
        if (!c) fail(404, 'NOT_FOUND', 'Charge not found.');
        if (c.status !== 'proposed') fail(409, 'ALREADY_DECIDED', 'This charge was already decided.');
        if (decision === 'approve' && !c.evidence_upload_ids.length && c.kind !== 'cancellation') fail(409, 'EVIDENCE_REQUIRED', 'Attach evidence (e.g. the rider’s timestamped photo or the provider’s message) before approving.');
        const s = await shipment(t, c.shipment_id);
        await notSelf(t, by, s.order_id);
        await t.query('UPDATE shipment_charges SET status=$2,payer=$3,decision_note=$4,decided_by=$5,decided_at=now() WHERE id=$1', [c.id, decision === 'approve' ? 'approved' : 'rejected', payer, decisionNote, by]);
        await note(t, s, by, decision === 'approve' ? 'charge_approved' : 'charge_rejected', `${c.kind.replaceAll('_', ' ')} charge ₦${Number(c.amount_kobo) / 100} ${decision === 'approve' ? `approved, paid by ${payer}` : 'rejected'}: ${decisionNote}`);
        return { id: c.id, status: decision === 'approve' ? 'approved' : 'rejected', payer };
      });
    },

    async openIncident(secret: string | undefined, shipmentId: string, input: Record<string, unknown>) {
      const kind = oneOf(input.kind, INCIDENT_KINDS, 'the kind of incident'), description = text(input.description, 'description', 10, 2000);
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const s = await shipment(t, shipmentId);
        const files = await evidence(t, input.evidenceUploadIds);
        const { terms: tm } = await terms(t, s.provider_id);
        const ceiling = claimCeiling(s.declared_value_kobo === null ? null : Number(s.declared_value_kobo), !!s.declared_value_confirmed_at, tm);
        const id = randomUUID();
        await t.query('INSERT INTO logistics_incidents(id,shipment_id,kind,description,evidence_upload_ids,claim_ceiling_kobo,opened_by) VALUES($1,$2,$3,$4,$5,$6,$7)', [id, s.id, kind, description, files, ceiling.ceilingKobo, by]);
        await note(t, s, by, 'incident_opened', `${kind.replaceAll('_', ' ')}: ${description}`, files);
        return { id, claimCeilingKobo: ceiling.ceilingKobo, claimBasis: ceiling.basis };
      });
    },
    async addIncidentEntry(secret: string | undefined, incidentId: string, input: Record<string, unknown>) {
      const ledger = oneOf(input.ledger, LEDGERS, 'a ledger'), entry = oneOf(input.entry, ENTRIES, 'an entry type');
      if (!ENTRY_FOR[ledger].includes(entry)) fail(400, 'INVALID_INPUT', `A ${ledger.replaceAll('_', ' ')} can be ${ENTRY_FOR[ledger].join(', ')}.`);
      const amount = money(input.amountKobo, 'amount', 1), noteText = text(input.note, 'note', 5, 1000), reference = optional(input.reference, 'reference', 3, 200);
      if ((entry === 'paid' || entry === 'received') && !reference) fail(400, 'INVALID_INPUT', 'Give the bank or provider reference for money paid or received.');
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const inc = (await t.query<{ id: string; shipment_id: string; status: string; claim_ceiling_kobo: string | null }>('SELECT id,shipment_id,status,claim_ceiling_kobo FROM logistics_incidents WHERE id=$1 FOR UPDATE', [uuid(incidentId)])).rows[0];
        if (!inc) fail(404, 'NOT_FOUND', 'Incident not found.');
        if (inc.status === 'closed') fail(409, 'INCIDENT_CLOSED', 'This incident is closed.');
        if (ledger === 'provider_claim' && entry === 'expected' && inc.claim_ceiling_kobo !== null) {
          const already = Number((await t.query<{ n: string }>("SELECT coalesce(sum(amount_kobo),0) AS n FROM logistics_incident_entries WHERE incident_id=$1 AND ledger='provider_claim' AND entry='expected'", [inc.id])).rows[0].n);
          if (already + amount > Number(inc.claim_ceiling_kobo) && !optional(input.aboveCeilingReason, 'reason', 10, 500)) fail(409, 'CLAIM_ABOVE_CEILING', `The provider is liable for at most ₦${Number(inc.claim_ceiling_kobo) / 100} under the terms. Give a reason to record more.`);
        }
        const s = await shipment(t, inc.shipment_id);
        await notSelf(t, by, s.order_id);
        const id = randomUUID();
        await t.query('INSERT INTO logistics_incident_entries(id,incident_id,ledger,entry,amount_kobo,reference,note,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [id, inc.id, ledger, entry, amount, reference, noteText, by]);
        await note(t, s, by, 'incident_entry', `${ledger.replaceAll('_', ' ')} ${entry} ₦${amount / 100}${reference ? ` (ref ${reference})` : ''}: ${noteText}`);
        return { id };
      });
    },
    async resolveIncident(secret: string | undefined, incidentId: string, input: Record<string, unknown>) {
      const status = oneOf(input.status, ['resolved', 'closed'] as const, 'resolved or closed'), resolution = text(input.resolution, 'resolution', 10, 2000);
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const inc = (await t.query<{ id: string; shipment_id: string; status: string; version: number }>('SELECT id,shipment_id,status,version FROM logistics_incidents WHERE id=$1 FOR UPDATE', [uuid(incidentId)])).rows[0];
        if (!inc) fail(404, 'NOT_FOUND', 'Incident not found.');
        if (inc.version !== money(input.version, 'version')) fail(409, 'STALE_VERSION', 'Reload before saving.');
        if (inc.status === 'closed') fail(409, 'INCIDENT_CLOSED', 'This incident is already closed.');
        if (status === 'closed') {
          // Closing needs every expected amount settled (paid/received) or written off.
          const open = (await t.query<{ ledger: string; diff: string }>(`SELECT ledger,sum(CASE WHEN entry='expected' THEN amount_kobo ELSE -amount_kobo END) AS diff FROM logistics_incident_entries WHERE incident_id=$1 GROUP BY ledger HAVING sum(CASE WHEN entry='expected' THEN amount_kobo ELSE -amount_kobo END)>0`, [inc.id])).rows;
          if (open.length) fail(409, 'INCIDENT_UNSETTLED', `Settle or write off what is still expected: ${open.map(o => `${o.ledger.replaceAll('_', ' ')} ₦${Number(o.diff) / 100}`).join(', ')}.`);
        }
        const s = await shipment(t, inc.shipment_id);
        await t.query('UPDATE logistics_incidents SET status=$2,resolution=$3,resolved_by=$4,resolved_at=now(),version=version+1 WHERE id=$1', [inc.id, status, resolution, by]);
        await note(t, s, by, `incident_${status}`, resolution);
        return { id: inc.id, status, version: inc.version + 1 };
      });
    },

    /** Records a provider invoice and its lines. Lines match shipments by booking reference, or name an approved charge. */
    async recordInvoice(secret: string | undefined, providerId: string, input: Record<string, unknown>) {
      const invoiceNumber = text(input.invoiceNumber, 'invoice number', 1, 100), periodStart = day(input.periodStart, 'period start'), periodEnd = day(input.periodEnd, 'period end');
      const total = money(input.totalKobo, 'invoice total'), receivedOn = day(input.receivedOn ?? new Date(now()).toISOString().slice(0, 10), 'date received');
      if (periodEnd < periodStart) fail(400, 'INVALID_INPUT', 'The period must end after it starts.');
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        if (!(await t.query('SELECT 1 FROM logistics_providers WHERE id=$1', [providerId])).rows.length) fail(404, 'NOT_FOUND', 'Provider not found.');
        if ((await t.query('SELECT 1 FROM provider_invoices WHERE provider_id=$1 AND invoice_number=$2', [providerId, invoiceNumber])).rows.length) fail(409, 'DUPLICATE_INVOICE', 'This invoice number is already recorded for this provider.');
        const { terms: tm } = await terms(t, providerId);
        const due = new Date(Date.parse(receivedOn) + tm.paymentTermDays.value * 86400000).toISOString().slice(0, 10);
        const id = randomUUID();
        await t.query('INSERT INTO provider_invoices(id,provider_id,invoice_number,period_start,period_end,total_kobo,received_on,due_on,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)', [id, providerId, invoiceNumber, periodStart, periodEnd, total, receivedOn, due, by]);
        await addLines(t, id, providerId, input.lines, by);
        return invoiceView(t, id);
      });
    },
    async addInvoiceLines(secret: string | undefined, invoiceId: string, input: Record<string, unknown>) {
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const inv = (await t.query<{ id: string; provider_id: string; status: string; version: number }>('SELECT id,provider_id,status,version FROM provider_invoices WHERE id=$1 FOR UPDATE', [uuid(invoiceId)])).rows[0];
        if (!inv) fail(404, 'NOT_FOUND', 'Invoice not found.');
        if (inv.version !== money(input.version, 'version')) fail(409, 'STALE_VERSION', 'Reload before saving.');
        if (inv.status !== 'received' && inv.status !== 'disputed') fail(409, 'INVOICE_LOCKED', 'Lines cannot be added after reconciliation.');
        await addLines(t, inv.id, inv.provider_id, input.lines, by);
        await t.query('UPDATE provider_invoices SET version=version+1 WHERE id=$1', [inv.id]);
        return invoiceView(t, inv.id);
      });
    },
    async invoice(secret: string | undefined, id: string) { return tx(async t => { await actor(t, secret, 'admin'); return invoiceView(t, id); }); },
    async invoices(secret: string | undefined, query: URLSearchParams) {
      return tx(async t => {
        await actor(t, secret, 'admin');
        const provider = query.get('providerId');
        const rows = (await t.query<{ id: string; provider_id: string; invoice_number: string; total_kobo: string; due_on: Date; status: string; received_on: Date; lines: string }>(
          `SELECT i.id,i.provider_id,i.invoice_number,i.total_kobo,i.due_on,i.status,i.received_on,(SELECT count(*) FROM provider_invoice_lines l WHERE l.invoice_id=i.id) AS lines
           FROM provider_invoices i WHERE ($1::text IS NULL OR i.provider_id=$1) ORDER BY i.received_on DESC,i.id LIMIT 100`, [provider])).rows;
        const today = new Date(now()).toISOString().slice(0, 10);
        return { invoices: rows.map(r => ({ id: r.id, providerId: r.provider_id, invoiceNumber: r.invoice_number, totalKobo: Number(r.total_kobo), receivedOn: r.received_on, dueOn: r.due_on, status: r.status, lines: Number(r.lines), overdue: r.status !== 'paid' && new Date(r.due_on).toISOString().slice(0, 10) < today })) };
      });
    },
    /** Reconciled (clean, or with a documented override), disputed, or paid (records the bank reference only). */
    async setInvoiceStatus(secret: string | undefined, id: string, input: Record<string, unknown>) {
      const status = oneOf(input.status, ['reconciled', 'disputed', 'paid'] as const, 'a status'), statusNote = text(input.note, 'note', 5, 1000);
      return tx(async t => {
        await actor(t, secret, 'admin');
        const view = await invoiceView(t, id);
        const inv = view.invoice;
        await t.query('SELECT id FROM provider_invoices WHERE id=$1 FOR UPDATE', [inv.id]);
        if (inv.version !== money(input.version, 'version')) fail(409, 'STALE_VERSION', 'Reload before saving.');
        if (inv.status === 'paid') fail(409, 'INVOICE_PAID', 'This invoice is already marked paid.');
        if (status === 'reconciled' && !view.reconciliation.clean && input.override !== true) fail(409, 'RECONCILIATION_ISSUES', `${view.reconciliation.issues.length} issue(s) remain. Resolve them, dispute the invoice, or reconcile with a documented override.`);
        let paymentReference: string | null = null, paidOn: string | null = null;
        if (status === 'paid') {
          if (inv.status !== 'reconciled') fail(409, 'NOT_RECONCILED', 'Reconcile the invoice before recording payment.');
          paymentReference = text(input.paymentReference, 'payment reference', 3, 200); paidOn = day(input.paidOn, 'payment date');
        }
        await t.query('UPDATE provider_invoices SET status=$2,status_note=$3,payment_reference=coalesce($4,payment_reference),paid_on=coalesce($5::date,paid_on),version=version+1 WHERE id=$1', [inv.id, status, statusNote + (status === 'reconciled' && !view.reconciliation.clean ? ' [override]' : ''), paymentReference, paidOn]);
        return invoiceView(t, inv.id);
      });
    },

    /** Delivery margin and incident money for verified deliveries in a period (by verification date). */
    async margin(secret: string | undefined, query: URLSearchParams) {
      const from = query.get('from') ? day(query.get('from'), 'from') : '2000-01-01', to = query.get('to') ? day(query.get('to'), 'to') : '2999-12-31';
      return tx(async t => {
        await actor(t, secret, 'admin');
        const rows = (await t.query<{ provider_id: string; deliveries: string; revenue: string; cost: string; charges_total: string; charges_customer: string; charges_vendor: string; charges_provider: string }>(
          `SELECT s.provider_id,count(*) AS deliveries,coalesce(sum(q.total_kobo),0) AS revenue,coalesce(sum(q.provider_cost_kobo),0) AS cost,
             coalesce(sum(c.total),0) AS charges_total,coalesce(sum(c.customer),0) AS charges_customer,coalesce(sum(c.vendor),0) AS charges_vendor,coalesce(sum(c.provider),0) AS charges_provider
           FROM shipments s LEFT JOIN shipment_quotes q ON q.id=s.accepted_quote_id
           LEFT JOIN LATERAL (SELECT sum(amount_kobo) AS total,sum(amount_kobo) FILTER (WHERE payer='customer') AS customer,sum(amount_kobo) FILTER (WHERE payer='vendor') AS vendor,sum(amount_kobo) FILTER (WHERE payer='provider') AS provider
             FROM shipment_charges WHERE shipment_id=s.id AND status='approved') c ON true
           WHERE s.state='delivery_verified' AND s.verified_at>=$1::date AND s.verified_at<($2::date+1) GROUP BY s.provider_id ORDER BY s.provider_id`, [from, to])).rows;
        const incidents = (await t.query<{ ledger: string; entry: string; n: string }>(
          `SELECT e.ledger,e.entry,sum(e.amount_kobo) AS n FROM logistics_incident_entries e WHERE e.created_at>=$1::date AND e.created_at<($2::date+1) GROUP BY e.ledger,e.entry`, [from, to])).rows;
        const inc = (l: string, e: string) => Number(incidents.find(r => r.ledger === l && r.entry === e)?.n ?? 0);
        const providers = rows.map(r => {
          // Provider bills Fendora for approved charges unless the provider itself absorbs them.
          const billed = Number(r.charges_total) - Number(r.charges_provider);
          const recovered = Number(r.charges_customer) + Number(r.charges_vendor);
          const revenue = Number(r.revenue), cost = Number(r.cost);
          return { providerId: r.provider_id, deliveries: Number(r.deliveries), deliveryRevenueKobo: revenue, providerCostKobo: cost, chargesBilledKobo: billed, chargesRecoveredKobo: recovered,
            marginKobo: revenue - cost - billed + recovered, marginBps: revenue ? Math.round((revenue - cost - billed + recovered) * 10000 / revenue) : null };
        });
        return { from, to, providers, incidents: { refundsPaidKobo: inc('customer_refund', 'paid'), claimsReceivedKobo: inc('provider_claim', 'received'), recoveriesReceivedKobo: inc('vendor_recovery', 'received'),
          refundsExpectedKobo: inc('customer_refund', 'expected'), claimsExpectedKobo: inc('provider_claim', 'expected'), netKobo: inc('provider_claim', 'received') + inc('vendor_recovery', 'received') - inc('customer_refund', 'paid') } };
      });
    },
  };

  async function addLines(t: Sql, invoiceId: string, providerId: string, raw: unknown, by: string) {
    if (raw === undefined) return;
    if (!Array.isArray(raw) || raw.length > 500) fail(400, 'INVALID_INPUT', 'Give up to 500 invoice lines.');
    for (const item of raw as Record<string, unknown>[]) {
      if (!item || typeof item !== 'object') fail(400, 'INVALID_INPUT', 'Check the invoice lines.');
      const amount = money(item.amountKobo, 'line amount'), description = text(item.description ?? item.bookingReference ?? 'Line', 'line description', 2, 300);
      const booking = optional(item.bookingReference, 'booking reference', 2, 120);
      let shipmentId: string | null = null, chargeId: string | null = null;
      if (item.chargeId !== undefined && item.chargeId !== null && item.chargeId !== '') {
        const c = (await t.query<{ id: string; shipment_id: string; provider_id: string }>('SELECT id,shipment_id,provider_id FROM shipment_charges WHERE id=$1', [uuid(item.chargeId)])).rows[0];
        if (!c || c.provider_id !== providerId) fail(400, 'INVALID_INPUT', 'That charge does not belong to this provider.');
        chargeId = c.id; shipmentId = c.shipment_id;
      } else if (booking) {
        shipmentId = (await t.query<{ id: string }>('SELECT id FROM shipments WHERE provider_id=$1 AND booking_reference=$2', [providerId, booking])).rows[0]?.id ?? null;
      }
      await t.query('INSERT INTO provider_invoice_lines(id,invoice_id,booking_reference,shipment_id,charge_id,amount_kobo,description,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [randomUUID(), invoiceId, booking, shipmentId, chargeId, amount, description, by]);
    }
  }
}
