// Mandatory vendor preparation checklist. Pure: the service supplies stored entries.
import { rule } from './errors.ts';

export const PREPARATION_TASKS = [
  { code: 'product_inspection', label: 'Inspect the product', help: 'Check the item matches the order and is undamaged. Describe what you checked.' },
  { code: 'product_photos', label: 'Photograph the product', help: 'Clear photos of the item before packing.' },
  { code: 'serial_numbers', label: 'Record serial numbers', help: 'For electronics and other serialised items. Mark not applicable otherwise.' },
  { code: 'packaging_condition', label: 'Record packaging condition', help: 'Describe and photograph the packaging before sealing.' },
  { code: 'sealed_parcel_photo', label: 'Photograph the sealed parcel', help: 'The closed, sealed parcel with the shipment reference visible.' },
  { code: 'weight_dimensions', label: 'Weigh and measure the parcel', help: 'Weight in grams and length × width × height in millimetres.' },
  { code: 'shipment_reference', label: 'Label the parcel', help: 'Write the Fendora shipment reference on the parcel.' },
  { code: 'readiness_confirmation', label: 'Confirm the parcel is ready', help: 'Confirms everything above is correct and the parcel can be collected.' },
] as const;
export type PreparationTask = typeof PREPARATION_TASKS[number]['code'];
export const PREPARATION_TASK_CODES = PREPARATION_TASKS.map(t => t.code) as PreparationTask[];

export type PreparationData = {
  note?: string; serials?: string[]; notApplicable?: true; reason?: string;
  weightGrams?: number; dimensionsMm?: [number, number, number]; reference?: string;
};
export type PreparationEntry = { task: PreparationTask; data: PreparationData; uploadIds: string[]; createdAt: Date | string; actorRole: 'vendor' | 'admin' };

const note = (v: unknown, min = 5) => { rule(typeof v === 'string' && v.trim().length >= min && v.length <= 1000, 'INVALID_INPUT', `Add a short note (at least ${min} characters).`); return v.trim(); };
const photos = (ids: string[], min = 1) => rule(ids.length >= min, 'EVIDENCE_REQUIRED', 'Add at least one photo.');

/** Validates a vendor/admin submission for one task and returns the data to store. */
export function preparationData(task: unknown, input: Record<string, unknown>, uploadIds: string[], ctx: { shipmentReference: string }): { task: PreparationTask; data: PreparationData } {
  rule(typeof task === 'string' && (PREPARATION_TASK_CODES as string[]).includes(task), 'INVALID_INPUT', 'Unknown preparation task.');
  const t = task as PreparationTask;
  switch (t) {
    case 'product_inspection': return { task: t, data: { note: note(input.note, 10) } };
    case 'product_photos': photos(uploadIds); return { task: t, data: {} };
    case 'serial_numbers': {
      if (input.notApplicable === true) return { task: t, data: { notApplicable: true, reason: note(input.reason) } };
      const s = input.serials;
      rule(Array.isArray(s) && s.length >= 1 && s.length <= 20 && s.every(x => typeof x === 'string' && /^[A-Za-z0-9 ./_-]{2,60}$/.test(x)), 'INVALID_INPUT', 'List the serial numbers, or mark this task not applicable.');
      return { task: t, data: { serials: (s as string[]).map(x => x.trim()) } };
    }
    case 'packaging_condition': photos(uploadIds); return { task: t, data: { note: note(input.note) } };
    case 'sealed_parcel_photo': photos(uploadIds); return { task: t, data: {} };
    case 'weight_dimensions': {
      const w = input.weightGrams, d = input.dimensionsMm;
      rule(typeof w === 'number' && Number.isSafeInteger(w) && w > 0 && w <= 1_000_000, 'INVALID_INPUT', 'Enter the weight in grams.');
      rule(Array.isArray(d) && d.length === 3 && d.every(x => typeof x === 'number' && Number.isSafeInteger(x) && x > 0 && x <= 10_000), 'INVALID_INPUT', 'Enter length, width and height in millimetres.');
      return { task: t, data: { weightGrams: w, dimensionsMm: d as [number, number, number] } };
    }
    case 'shipment_reference': {
      rule(typeof input.reference === 'string' && input.reference.trim().toUpperCase() === ctx.shipmentReference, 'REFERENCE_MISMATCH', 'Type the shipment reference exactly as shown.');
      return { task: t, data: { reference: ctx.shipmentReference } };
    }
    case 'readiness_confirmation': rule(input.confirmed === true, 'INVALID_INPUT', 'Tick the confirmation.'); return { task: t, data: {} };
  }
}

/** Latest entry per task wins. Readiness counts only if it is newer than every other task's latest entry. */
export function checklist(entries: PreparationEntry[]) {
  const latest = new Map<PreparationTask, PreparationEntry>();
  for (const e of [...entries].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())) latest.set(e.task, e);
  const others = PREPARATION_TASK_CODES.filter(c => c !== 'readiness_confirmation');
  const othersDone = others.every(c => latest.has(c));
  const lastOther = Math.max(0, ...others.map(c => latest.get(c)).filter(Boolean).map(e => new Date(e!.createdAt).getTime()));
  const ready = latest.get('readiness_confirmation');
  const readinessValid = !!ready && othersDone && new Date(ready.createdAt).getTime() >= lastOther;
  return {
    tasks: PREPARATION_TASKS.map(t => ({ ...t, done: t.code === 'readiness_confirmation' ? readinessValid : latest.has(t.code), entry: latest.get(t.code) ?? null })),
    othersDone,
    complete: readinessValid,
  };
}
export function canConfirmReadiness(entries: PreparationEntry[]) {
  rule(checklist(entries).othersDone, 'PREPARATION_INCOMPLETE', 'Finish every other preparation task first.');
}
