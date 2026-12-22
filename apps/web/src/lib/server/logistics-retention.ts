// Evidence retention for logistics (directive §13). Preview is always available to admins.
// Purging overwrites sealed parcel/proof photos and clears rider and delivery-code secrets on
// closed shipments past the provider's retention period. It is irreversible, so it is off unless
// LOGISTICS_RETENTION_PURGE=true, needs settled retention terms (or a recorded override), a typed
// confirmation, and skips anything under legal hold, with an open incident, an undecided charge or
// an unpaid invoice line. It never runs on a schedule.
import { randomUUID } from 'node:crypto';
import type { Database, Sql } from './database.ts';
import { actor, uuid } from './catalogue.ts';
import { fail, text } from './identity.ts';
import { seal } from './security.ts';
import { LogisticsRuleError } from '../logistics/errors.ts';
import { parseTerms, termValue } from '../logistics/terms.ts';

// 1×1 grey PNG: what a purged evidence image serves from then on.
const PURGED_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mO8/x8AAwMB/6XyDnkAAAAASUVORK5CYII=';
const CLOSED = ['delivery_verified', 'returned', 'cancelled'];

export function retentionPurgeEnabled() { return process.env.LOGISTICS_RETENTION_PURGE === 'true'; }

type Candidate = { id: string; reference: string; provider_id: string; state: string; closed_at: Date; held: boolean; open_incident: boolean; proposed_charge: boolean; unpaid_invoice: boolean };

export function logisticsRetention(db: Database, key: string, now: () => number = Date.now) {
  async function tx<T>(fn: (t: Sql) => Promise<T>) {
    try { return await db.transaction(fn); }
    catch (e) { if (e instanceof LogisticsRuleError) fail(409, e.code, e.message); throw e; }
  }
  /** Closed, not yet purged shipments with when they closed and what blocks purging. */
  async function candidates(t: Sql, ids?: string[]) {
    return (await t.query<Candidate>(`SELECT s.id,s.reference,s.provider_id,s.state,
        coalesce(s.verified_at,(SELECT max(e.occurred_at) FROM shipment_events e WHERE e.shipment_id=s.id)) AS closed_at,
        EXISTS(SELECT 1 FROM logistics_legal_holds h WHERE h.shipment_id=s.id AND h.released_at IS NULL) AS held,
        EXISTS(SELECT 1 FROM logistics_incidents i WHERE i.shipment_id=s.id AND i.status<>'closed') AS open_incident,
        EXISTS(SELECT 1 FROM shipment_charges c WHERE c.shipment_id=s.id AND c.status='proposed') AS proposed_charge,
        EXISTS(SELECT 1 FROM provider_invoice_lines l JOIN provider_invoices v ON v.id=l.invoice_id WHERE l.shipment_id=s.id AND v.status<>'paid') AS unpaid_invoice
      FROM shipments s WHERE s.state=ANY($1::text[]) AND s.evidence_purged_at IS NULL AND ($2::uuid[] IS NULL OR s.id=ANY($2::uuid[]))
      ORDER BY s.id ${ids ? 'FOR UPDATE OF s' : 'LIMIT 2000'}`, [CLOSED, ids ?? null])).rows;
  }
  async function retentionByProvider(t: Sql) {
    const rows = (await t.query<{ provider_id: string; terms: unknown }>('SELECT DISTINCT ON (provider_id) provider_id,terms FROM logistics_provider_terms ORDER BY provider_id,version DESC')).rows;
    return new Map(rows.map(r => [r.provider_id, parseTerms(r.terms)]));
  }
  function classify(c: Candidate, terms: ReturnType<typeof parseTerms> | undefined) {
    const months = terms?.evidenceRetentionMonths.value ?? null;
    const due = months === null ? null : new Date(new Date(c.closed_at).getTime()).setUTCMonth(new Date(c.closed_at).getUTCMonth() + months);
    const blockers = [c.held && 'legal hold', c.open_incident && 'open incident', c.proposed_charge && 'undecided charge', c.unpaid_invoice && 'unpaid invoice', months === null && 'no retention term'].filter(Boolean) as string[];
    return { months, dueAt: due === null ? null : new Date(due), blockers, eligible: due !== null && due <= now() && blockers.length === 0 };
  }
  async function evidenceIds(t: Sql, shipmentIds: string[]) {
    return (await t.query<{ id: string }>(`SELECT DISTINCT u.id FROM uploads u WHERE u.purpose IN ('proof','parcel') AND u.purged_at IS NULL AND u.id IN (
        SELECT unnest(evidence_upload_ids) FROM shipment_events WHERE shipment_id=ANY($1::uuid[])
        UNION SELECT unnest(upload_ids) FROM shipment_preparation_entries WHERE shipment_id=ANY($1::uuid[])
        UNION SELECT unnest(evidence_upload_ids) FROM shipment_charges WHERE shipment_id=ANY($1::uuid[])
        UNION SELECT unnest(evidence_upload_ids) FROM logistics_incidents WHERE shipment_id=ANY($1::uuid[]))`, [shipmentIds])).rows.map(r => r.id);
  }
  async function lockedShipment(t: Sql, id: string) {
    const s = (await t.query<{ id: string; state: string; version: number }>('SELECT id,state,version FROM shipments WHERE id=$1 FOR UPDATE', [uuid(id)])).rows[0];
    if (!s) fail(404, 'NOT_FOUND', 'Shipment not found.');
    return s;
  }
  async function note(t: Sql, s: { id: string; state: string; version: number }, by: string, type: string, text: string) {
    await t.query('UPDATE shipments SET version=version+1,updated_at=now() WHERE id=$1', [s.id]);
    await t.query("INSERT INTO shipment_events(id,shipment_id,shipment_version,actor_id,actor_role,event_type,from_state,to_state,note,occurred_at) VALUES($1,$2,$3,$4,'admin',$5,$6,$6,$7,$8)",
      [randomUUID(), s.id, s.version + 1, by, type, s.state, text, new Date(now())]);
  }

  return {
    async placeHold(secret: string | undefined, shipmentId: string, input: Record<string, unknown>) {
      const reason = text(input.reason, 'reason', 10, 1000);
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const s = await lockedShipment(t, shipmentId);
        if ((await t.query('SELECT 1 FROM logistics_legal_holds WHERE shipment_id=$1 AND released_at IS NULL', [s.id])).rows.length) fail(409, 'HOLD_EXISTS', 'This shipment is already on hold.');
        const id = randomUUID();
        await t.query('INSERT INTO logistics_legal_holds(id,shipment_id,reason,placed_by) VALUES($1,$2,$3,$4)', [id, s.id, reason, by]);
        await note(t, s, by, 'legal_hold_placed', reason);
        return { id };
      });
    },
    async releaseHold(secret: string | undefined, holdId: string, input: Record<string, unknown>) {
      const reason = text(input.reason, 'reason', 10, 1000);
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const h = (await t.query<{ id: string; shipment_id: string; released_at: Date | null }>('SELECT id,shipment_id,released_at FROM logistics_legal_holds WHERE id=$1 FOR UPDATE', [uuid(holdId)])).rows[0];
        if (!h) fail(404, 'NOT_FOUND', 'Hold not found.');
        if (h.released_at) fail(409, 'HOLD_RELEASED', 'This hold was already released.');
        const s = await lockedShipment(t, h.shipment_id);
        await t.query('UPDATE logistics_legal_holds SET released_by=$2,released_at=now(),release_reason=$3 WHERE id=$1', [h.id, by, reason]);
        await note(t, s, by, 'legal_hold_released', reason);
        return { id: h.id };
      });
    },
    /** Preview: what would be purged now, what is not due yet, and what is blocked and why. Changes nothing. */
    async preview(secret: string | undefined) {
      return tx(async t => {
        await actor(t, secret, 'admin');
        const terms = await retentionByProvider(t);
        const rows = (await candidates(t)).map(c => ({ c, r: classify(c, terms.get(c.provider_id)) }));
        const holds = (await t.query<{ id: string; shipment_id: string; reference: string; reason: string; placed_at: Date }>('SELECT h.id,h.shipment_id,s.reference,h.reason,h.placed_at FROM logistics_legal_holds h JOIN shipments s ON s.id=h.shipment_id WHERE h.released_at IS NULL ORDER BY h.placed_at')).rows;
        const settled = [...terms.entries()].map(([providerId, tm]) => ({ providerId, months: tm.evidenceRetentionMonths.value, status: tm.evidenceRetentionMonths.status }));
        return {
          purgeEnabled: retentionPurgeEnabled(), retentionTerms: settled,
          eligible: rows.filter(x => x.r.eligible).map(x => ({ shipmentId: x.c.id, reference: x.c.reference, providerId: x.c.provider_id, closedAt: x.c.closed_at, dueAt: x.r.dueAt })),
          notDue: rows.filter(x => !x.r.eligible && !x.r.blockers.length).length,
          blocked: rows.filter(x => x.r.blockers.length).map(x => ({ shipmentId: x.c.id, reference: x.c.reference, blockers: x.r.blockers, dueAt: x.r.dueAt })),
          holds: holds.map(h => ({ id: h.id, shipmentId: h.shipment_id, reference: h.reference, reason: h.reason, placedAt: h.placed_at })),
        };
      });
    },
    /**
     * Purges the listed shipments' evidence. Re-checks each one under lock; any that is no longer
     * eligible is skipped and reported. confirm must read "PURGE <n>" for the n shipments listed.
     */
    async purge(secret: string | undefined, input: Record<string, unknown>) {
      if (!retentionPurgeEnabled()) fail(403, 'PURGE_DISABLED', 'Evidence purging is switched off (LOGISTICS_RETENTION_PURGE).');
      const raw = input.shipmentIds;
      if (!Array.isArray(raw) || !raw.length || raw.length > 200) fail(400, 'INVALID_INPUT', 'List 1 to 200 shipments to purge.');
      const ids = [...new Set(raw.map(uuid))];
      if (input.confirm !== `PURGE ${ids.length}`) fail(400, 'CONFIRMATION_REQUIRED', `Type PURGE ${ids.length} to confirm. This cannot be undone.`);
      const override = input.termsOverrideReason === undefined || input.termsOverrideReason === '' ? undefined : text(input.termsOverrideReason, 'override reason', 10, 500);
      return tx(async t => {
        const by = await actor(t, secret, 'admin');
        const terms = await retentionByProvider(t);
        const rows = await candidates(t, ids);
        const done: string[] = [], skipped: { shipmentId: string; reason: string }[] = ids.filter(id => !rows.some(r => r.id === id)).map(id => ({ shipmentId: id, reason: 'not closed, unknown or already purged' }));
        for (const c of rows) {
          const tm = terms.get(c.provider_id);
          // Deletion relies on the retention term: it must be agreed, or the override is recorded.
          if (tm) termValue(tm, 'evidenceRetentionMonths', { requireSettled: true, overrideReason: override });
          const r = classify(c, tm);
          if (!r.eligible) { skipped.push({ shipmentId: c.id, reason: r.blockers.length ? r.blockers.join(', ') : 'retention period not over' }); continue; }
          done.push(c.id);
        }
        const uploads = done.length ? await evidenceIds(t, done) : [];
        if (uploads.length) await t.query('UPDATE uploads SET payload=$2,bytes=$3,purged_at=now() WHERE id=ANY($1::uuid[])', [uploads, seal(PURGED_PNG, key), Buffer.from(PURGED_PNG, 'base64').length]);
        for (const id of done) {
          await t.query('UPDATE shipments SET private_rider=NULL,delivery_code=NULL,provider_pin_sealed=NULL,evidence_purged_at=now() WHERE id=$1', [id]);
          const s = await lockedShipment(t, id);
          await note(t, s, by, 'evidence_purged', `Evidence photos and rider details removed after the retention period${override ? ` (terms override: ${override})` : ''}.`);
        }
        await t.query('INSERT INTO logistics_retention_runs(id,actor_id,shipments_purged,uploads_purged,shipment_ids,terms_override_reason) VALUES($1,$2,$3,$4,$5,$6)', [randomUUID(), by, done.length, uploads.length, done, override ?? null]);
        return { purged: done, uploadsPurged: uploads.length, skipped };
      });
    },
  };
}
