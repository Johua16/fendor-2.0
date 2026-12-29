'use client';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { LogisticsError, recordPreparation, savePickupArea, SHIPMENT_STATE_TEXT, uploadParcelPhoto, vendorShipment, vendorShipmentTransition, type PreparationTaskView, type VendorShipment } from '../../lib/client/logistics';
import styles from './parcel-preparation.module.css';

const PHOTO_TASKS = new Set(['product_photos', 'packaging_condition', 'sealed_parcel_photo']);
const NOTE_TASKS: Record<string, string> = { product_inspection: 'What did you check?', packaging_condition: 'Packaging condition' };

/** Vendor's parcel checklist for one paid order. Renders nothing until Fendora has opened a shipment. */
export function ParcelPreparation({ orderId, onClose }: { orderId: string; onClose?: () => void }) {
  const [shipment, setShipment] = useState<VendorShipment | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const load = useCallback(async () => {
    try { setShipment(await vendorShipment(orderId)); setMissing(false); }
    catch (e) { if (e instanceof LogisticsError && e.status === 404) setMissing(true); else setError(e instanceof Error ? e.message : 'Could not load the parcel checklist.'); }
  }, [orderId]);
  useEffect(() => { void load(); }, [load]);

  async function run(label: string, fn: () => Promise<unknown>) {
    setBusy(label); setError('');
    try { await fn(); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not save.'); await load(); }
    finally { setBusy(''); }
  }
  if (missing) return <section className={styles.wrap}><div className={styles.top}><div><h2>Parcel checklist</h2><p>Fendora has not booked delivery for this order yet. The checklist appears here once it has.</p></div>{onClose && <button className={styles.secondary} onClick={onClose}>Close</button>}</div></section>;
  if (!shipment) return <section className={styles.wrap} aria-busy="true"><p>Loading parcel checklist…</p>{error && <div className={styles.error} role="alert">{error}</div>}</section>;
  const s = shipment, editable = s.state === 'preparing_parcel';
  return <section className={styles.wrap} aria-labelledby={`parcel-${s.id}`}>
    <div className={styles.top}>
      <div><h2 id={`parcel-${s.id}`}>Parcel checklist</h2><p>{SHIPMENT_STATE_TEXT[s.state] ?? s.state.replaceAll('_', ' ')}. Every step is required before the rider can collect.</p></div>
      <span className={styles.ref} title="Write this on the parcel">{s.reference}</span>
    </div>
    {s.discreet && <div className={styles.discreet} role="note"><b>Surprise gift: keep it discreet</b><p>Put no price tag, receipt, invoice or sender details on or inside the parcel. Label it with the Fendora reference only.</p></div>}
    {s.courier && <p>Courier: <b>{s.courier.name}</b>{s.courier.status ? ` · ${s.courier.status}` : ''}</p>}
    {s.rider && <p>Rider: <b>{s.rider.name}</b> · ID {s.rider.idReference}{s.bookingReference ? ` · Booking ${s.bookingReference}` : ''}</p>}
    {s.state === 'paid' && <div className={styles.actions}><button className={styles.primary} disabled={!!busy} onClick={() => run('start', () => vendorShipmentTransition(s.id, s.version, 'preparing_parcel'))}>{busy === 'start' ? 'Starting…' : 'Start preparing the parcel'}</button></div>}
    {s.state !== 'paid' && <ol className={styles.tasks}>{s.preparation.map((task, i) => <Task key={task.code} index={i + 1} task={task} editable={editable} busy={busy === task.code} reference={s.reference}
      onSave={fields => run(task.code, () => recordPreparation(s.id, s.version, task.code, fields))} />)}</ol>}
    {editable && <div className={styles.actions}><button className={styles.primary} disabled={!s.preparationComplete || !!busy} onClick={() => run('ready', () => vendorShipmentTransition(s.id, s.version, 'ready_for_pickup'))}>{busy === 'ready' ? 'Saving…' : 'Mark ready for pickup'}</button>{!s.preparationComplete && <small>Finish every step, then confirm readiness.</small>}{onClose && <button className={styles.secondary} onClick={onClose}>Close</button>}</div>}
    {error && <div className={styles.error} role="alert">{error}</div>}
  </section>;
}

function Task({ index, task, editable, busy, reference, onSave }: { index: number; task: PreparationTaskView; editable: boolean; busy: boolean; reference: string; onSave: (fields: Record<string, unknown>) => Promise<void> }) {
  const [note, setNote] = useState(''), [files, setFiles] = useState<File[]>([]), [serials, setSerials] = useState(''), [na, setNa] = useState(false);
  const [weight, setWeight] = useState(''), [dims, setDims] = useState(['', '', '']), [ref, setRef] = useState(''), [confirmed, setConfirmed] = useState(false);
  const [localError, setLocalError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault(); setLocalError('');
    try {
      const fields: Record<string, unknown> = {};
      if (PHOTO_TASKS.has(task.code)) fields.uploadIds = await Promise.all(files.map(uploadParcelPhoto));
      if (NOTE_TASKS[task.code]) fields.note = note;
      if (task.code === 'serial_numbers') Object.assign(fields, na ? { notApplicable: true, reason: note } : { serials: serials.split(/[\n,]/).map(x => x.trim()).filter(Boolean) });
      if (task.code === 'weight_dimensions') Object.assign(fields, { weightGrams: Number(weight), dimensionsMm: dims.map(Number) });
      if (task.code === 'shipment_reference') fields.reference = ref;
      if (task.code === 'readiness_confirmation') fields.confirmed = confirmed;
      await onSave(fields);
      setFiles([]); setNote('');
    } catch (err) { setLocalError(err instanceof Error ? err.message : 'Could not save.'); }
  }
  return <li className={styles.task} data-done={task.done}>
    <h3><i aria-hidden="true">{task.done ? '✓' : index}</i>{task.label}</h3>
    <p>{task.help}</p>
    {task.entry && <div className={styles.saved}>Saved {new Date(task.entry.createdAt).toLocaleString()}{task.entry.uploadIds.length ? ` · ${task.entry.uploadIds.length} photo(s)` : ''}</div>}
    {editable && <form onSubmit={submit}>
      {PHOTO_TASKS.has(task.code) && <label>Photos<input type="file" accept="image/jpeg,image/png,image/webp" multiple required onChange={e => setFiles([...(e.target.files ?? [])].slice(0, 10))} /></label>}
      {NOTE_TASKS[task.code] && <label>{NOTE_TASKS[task.code]}<textarea required minLength={task.code === 'product_inspection' ? 10 : 5} maxLength={1000} value={note} onChange={e => setNote(e.target.value)} /></label>}
      {task.code === 'serial_numbers' && <><label className={styles.check}><input type="checkbox" checked={na} onChange={e => setNa(e.target.checked)} /> Not applicable to this item</label>
        {na ? <label>Why not applicable?<input required minLength={5} value={note} onChange={e => setNote(e.target.value)} /></label> : <label>Serial numbers (one per line)<textarea required value={serials} onChange={e => setSerials(e.target.value)} /></label>}</>}
      {task.code === 'weight_dimensions' && <><label>Weight (grams)<input required type="number" min={1} inputMode="numeric" value={weight} onChange={e => setWeight(e.target.value)} /></label>
        <div className={styles.three}>{['Length', 'Width', 'Height'].map((name, i) => <label key={name}>{name} (mm)<input required type="number" min={1} inputMode="numeric" value={dims[i]} onChange={e => setDims(d => d.map((v, j) => j === i ? e.target.value : v))} /></label>)}</div></>}
      {task.code === 'shipment_reference' && <label>Type the reference you wrote on the parcel ({reference})<input required value={ref} onChange={e => setRef(e.target.value)} autoCapitalize="characters" /></label>}
      {task.code === 'readiness_confirmation' && <label className={styles.check}><input type="checkbox" required checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /> Everything above is correct and the parcel is sealed and ready</label>}
      <button disabled={busy}>{busy ? 'Saving…' : task.done ? 'Save again' : 'Save'}</button>
      {localError && <div className={styles.error} role="alert">{localError}</div>}
    </form>}
  </li>;
}

/** Pickup area used for delivery pricing (Settings). Hidden when logistics is off. */
export function PickupAreaForm({ initial }: { initial: { area: string | null; version: number | null; hasPoint?: boolean } }) {
  const [area, setArea] = useState(initial.area ?? ''), [version, setVersion] = useState(initial.version), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [place, setPlace] = useState(''), [hasPoint, setHasPoint] = useState(!!initial.hasPoint);
  function locate() {
    setMsg('Finding your location…');
    if (!navigator.geolocation) { setMsg('This phone or browser cannot share its location. Paste a map link instead.'); return; }
    navigator.geolocation.getCurrentPosition(p => { setPlace(`${p.coords.latitude.toFixed(6)}, ${p.coords.longitude.toFixed(6)}`); setMsg('Location found. Press Save pickup area.'); }, () => setMsg('Your location was not shared. Allow location and try again, or paste a map link.'), { enableHighAccuracy: true, timeout: 15000 });
  }
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMsg('');
    try { const saved = await savePickupArea(area, version, place); setVersion(saved.version); setHasPoint(saved.hasPoint); setPlace(''); setMsg('Pickup area saved.'); }
    catch (err) { setMsg(err instanceof Error ? err.message : 'Could not save.'); }
    finally { setBusy(false); }
  }
  return <form className={styles.areaForm} onSubmit={submit}><h2>Delivery pickup area</h2><p>The neighbourhood riders collect from, for example Kubwa or Wuse 2. Fendora uses it to price delivery. Your full address stays private.</p>
    <label>Pickup area<input required minLength={2} maxLength={120} value={area} onChange={e => setArea(e.target.value)} /></label>
    <label>Exact pickup location {hasPoint ? '(saved)' : '(not saved yet)'}<input maxLength={2000} placeholder="Paste a WhatsApp or Google Maps location" value={place} onChange={e => setPlace(e.target.value)} /></label>
    <p>Riders use this to find you. If you are at the shop now, use the button.</p>
    <button type="button" onClick={locate} disabled={busy}>Use my current location</button>
    <button className={styles.primary} disabled={busy}>{busy ? 'Saving…' : 'Save pickup area'}</button>{msg && <small role="status">{msg}</small>}</form>;
}
