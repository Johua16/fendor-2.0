'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useLiveRefresh } from '../../lib/client/live';
import { DeliveryDetails, DeliveryZone, getDeliveryDetails, getDeliveryPrice, getOrderHistory, getOrderRequest, listDeliveryZones, listPackagingOptions, PackagingOption, MarketplaceApiError, OrderHistoryEvent, OrderRequest, saveDeliveryDetails, saveOrderPersonalisation } from '../../lib/client/marketplace';
import { CustomerHeader } from './customer-orders';
import { OrderTextUpdates } from './order-text-updates';
import home from './home-page.module.css';
import styles from './customer-delivery.module.css';
import { GiftNote } from './gift-note';
import { LocationLink } from './location-link';
import { customerShipment, logisticsEnabled, type CustomerShipment } from '../../lib/client/logistics';

type Plan = { landmark: string; mapLocation: string; deliveryMode: 'standard' | 'scheduled' | 'surprise'; preferredTime: string; contactBeforeArrival: 'recipient' | 'sender'; senderPhone: string; photoConsent: boolean };
type Form = Plan & { zoneId: string; recipientName: string; phone: string; address: string; instructions: string; deliveryDate: string };
const blankPlan: Plan = { landmark: '', mapLocation: '', deliveryMode: 'standard', preferredTime: '', contactBeforeArrival: 'recipient', senderPhone: '', photoConsent: false };
const blank: Form = { zoneId: '', recipientName: '', phone: '', address: '', instructions: '', deliveryDate: '', ...blankPlan };
const labels: Record<string, string> = { request_created: 'Request received', personalisation_saved: 'Gift details saved', delivery_saved: 'Delivery details saved', reserve: 'Availability confirmed', reservation_expired: 'Availability needs reconfirmation', quote_created: 'Fendora quote prepared', quote_accepted: 'Quote accepted', funds_recorded: 'Funds recorded for review', online_payment_verified: 'Payment verified — order confirmed', online_payment_review_required: 'Payment under review', payment_verified: 'Payment verified', prepare: 'Preparation started', ready: 'Ready for dispatch', dispatch: 'Out for delivery', 'delivery-failed': 'Delivery attempt needs attention', delivered: 'Delivered', returned: 'Returned', cancel: 'Request cancelled', decline: 'Product unavailable' };
const linkStates = ['checking_availability', 'reserved', 'confirmed', 'preparing', 'ready_for_dispatch'];
const dateOnly = (value: string | null) => value ? new Date(value).toISOString().slice(0, 10) : '';

export function CustomerDeliveryPage({ id }: { id: string }) {
  const [order, setOrder] = useState<OrderRequest | null>(null);
  const [details, setDetails] = useState<DeliveryDetails | null>(null);
  const [zones, setZones] = useState<DeliveryZone[]>([]);
  const [events, setEvents] = useState<OrderHistoryEvent[]>([]);
  const [form, setForm] = useState<Form>(blank);
  const [gift,setGift]=useState<OrderRequest['giftDetails']>({});
  const [packaging,setPackaging]=useState<PackagingOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<MarketplaceApiError | Error | null>(null);
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  // Logistics (feature-flagged): recipient plan fields and the courier delivery code.
  const [logisticsOn, setLogisticsOn] = useState(false);
  const [shipment, setShipment] = useState<CustomerShipment | null>(null);
  useEffect(() => { void logisticsEnabled().then(setLogisticsOn); }, []);
  useEffect(() => { if (logisticsOn) customerShipment(id).then(r => setShipment(r.shipment)).catch(() => setShipment(null)); }, [id, logisticsOn, reload]);

  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError(null);
    Promise.all([getOrderRequest(id, controller.signal), getDeliveryDetails(id, controller.signal), listDeliveryZones(controller.signal), getOrderHistory(id, controller.signal),listPackagingOptions()])
      .then(([orderResult, delivery, zoneResult, history, packs]) => {
        setOrder(orderResult.order); setDetails(delivery); setZones(zoneResult.zones); setEvents(history.events);
        setGift(orderResult.order.giftDetails??{});setPackaging(packs.options);
        if(!delivery)setForm({...blank,recipientName:orderResult.order.giftDetails?.recipientName??''});
        if (delivery) {
          const zone = zoneResult.zones.find((item) => item.id === delivery.zoneId);
          setForm({ zoneId: zone?.id ?? '', recipientName: delivery.recipientName, phone: delivery.phone, address: delivery.address, instructions: delivery.instructions ?? '', deliveryDate: dateOnly(delivery.deliveryDate),
            landmark: delivery.landmark ?? '', mapLocation: delivery.mapLocation ?? '', deliveryMode: delivery.deliveryMode ?? 'standard', preferredTime: delivery.preferredTime ?? '', contactBeforeArrival: delivery.contactBeforeArrival ?? 'recipient', senderPhone: delivery.senderPhone ?? '', photoConsent: delivery.photoConsent === true });
        }
      }).catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason : new Error('Fendora could not load delivery information.')); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, reload]);

  const editable = !!order && ['checking_availability', 'reserved'].includes(order.state) && !order.orderConfirmed;
  // Live: pick up vendor/Fendora changes to the order and its timeline without touching what the customer is typing.
  useLiveRefresh(async () => {
    try {
      const [latest, delivery, history] = await Promise.all([getOrderRequest(id), getDeliveryDetails(id), getOrderHistory(id)]);
      setOrder(previous => {
        if (previous && previous.state !== 'reserved' && latest.order.state === 'reserved') setNotice('Good news: the vendor confirmed your product is available. Continue to checkout.');
        return latest.order;
      });
      setDetails(delivery); setEvents(history.events);
      if (logisticsOn) setShipment((await customerShipment(id)).shipment);
    } catch { /* Keep the last view; the refresh button allows an explicit retry. */ }
  });

  const grouped = useMemo(() => zones.reduce<Record<string, DeliveryZone[]>>((all, zone) => { (all[zone.state] ??= []).push(zone); return all; }, {}), [zones]);

  async function saveGiftForLater() {
    if(!order)return;setSaving(true);setNotice('');
    try {const result=await saveOrderPersonalisation(order.id,order.version,{...gift,...(form.recipientName.trim()?{recipientName:form.recipientName}:{})});setOrder(result.order);setNotice('Gift details saved. You can return later to add the delivery address.');}
    catch(reason){setNotice(reason instanceof MarketplaceApiError && reason.code==='STALE_VERSION'?'The order changed while you were editing. Please copy your entries, then reload before saving.':reason instanceof Error?reason.message:'Could not save gift details.');}
    finally{setSaving(false);}
  }
  async function save(event: FormEvent) {
    event.preventDefault(); if (!order) return; setSaving(true); setNotice('');
    let giftSaved=false;
    try {
      const updated=await saveOrderPersonalisation(order.id,order.version,{...gift,recipientName:form.recipientName});
      giftSaved=true;setOrder(updated.order);
      const { landmark, mapLocation, deliveryMode, preferredTime, contactBeforeArrival, senderPhone, photoConsent, ...base } = form;
      await saveDeliveryDetails(order.id, { version: updated.order.version, ...base, ...(logisticsOn ? { landmark, mapLocation, deliveryMode, preferredTime, contactBeforeArrival: deliveryMode === 'surprise' ? 'sender' : contactBeforeArrival, senderPhone, photoConsent } : {}) });
      setNotice(logisticsOn && deliveryMode !== 'surprise' ? 'Gift and delivery details saved. You can now send the recipient a link to share their location.' : 'Gift and delivery details saved. Once stock is confirmed, continue to checkout.');
      setReload((value) => value + 1);
    } catch (reason) {
      setNotice(giftSaved ? `Gift details were saved, but delivery details were not: ${!form.zoneId ? 'choose a delivery area from the list.' : reason instanceof Error ? reason.message : 'please try again.'} Your entries are still here.` : reason instanceof MarketplaceApiError && reason.code === 'STALE_VERSION' ? 'This request changed. Reload before saving; your unsaved entries may be lost.' : reason instanceof Error ? reason.message : 'Fendora could not save these details.');
    } finally { setSaving(false); }
  }

  const signedOut = error instanceof MarketplaceApiError && error.status === 401;
  return <div className={home.page}><CustomerHeader />{notice && <button className={home.toast} onClick={() => setNotice('')} aria-live="polite">{notice}<span>×</span></button>}<main className={`${home.shell} ${styles.main}`}>
    <nav className={styles.back}><Link href={`/orders/${id}`}>← Back to request</Link>{details && order?.state==='reserved' && <Link className={styles.checkoutButton} href={`/orders/${id}/checkout`}>Continue to checkout <span aria-hidden="true">→</span></Link>}</nav>
    {loading ? <section className={styles.state}><i /><h1>Loading delivery information</h1></section> : error ? <section className={styles.state} role="alert"><span>!</span><h1>{signedOut ? 'Sign in to manage delivery' : 'We couldn’t load delivery information'}</h1><p>{signedOut ? 'Recipient and tracking details are private to your Fendora account.' : error.message}</p>{signedOut ? <Link href={`/login?next=${encodeURIComponent(`/orders/${id}/delivery`)}`}>Sign in</Link> : <button onClick={() => setReload((value) => value + 1)}>Try again</button>}</section> : order ? <>
      <div className={styles.head}><div><p className={home.kicker}>REQUEST {order.id.slice(0, 8).toUpperCase()} · YOUR GIFT & DELIVERY</p><h1>{order.product.title}</h1><p>{order.orderConfirmed ? 'Payment is verified. Follow preparation, dispatch and delivery here.' : 'Tell us about your gift and recipient while the vendor checks availability.'}</p></div><span>{details?.trackingReference ? `Tracking: ${details.trackingReference}` : order.orderConfirmed ? order.state==='delivered'?'Delivered':order.state==='delivery_failed'?'Delivery needs attention':'Fulfilment in progress' : 'Planning delivery'}</span></div>
      {order.state==='reserved' && !order.orderConfirmed && <section className={styles.readyBanner} role="status"><div><b>The vendor confirmed your product is available.</b><span>{details ? 'Your delivery details are saved. Review your total and pay to confirm the order.' : 'Save the recipient and delivery details below, then continue to checkout.'}</span></div>{details && <Link className={styles.checkoutButton} href={`/orders/${id}/checkout`}>Continue to checkout <span aria-hidden="true">→</span></Link>}</section>}
      {order.state==='checking_availability' && <p className={styles.waitingNote}>The vendor is checking availability. This page updates by itself; once they confirm, a <b>Continue to checkout</b> button appears here.</p>}
      <button type="button" onClick={()=>setReload(value=>value+1)}>Refresh order status</button><div className={styles.grid}><DeliveryForm order={order} details={details} grouped={grouped} form={form} setForm={setForm} gift={gift} setGift={setGift} packaging={packaging} editable={editable} saving={saving} save={save} saveGiftForLater={saveGiftForLater} logisticsOn={logisticsOn} /><div>{logisticsOn && details && details.deliveryMode !== 'surprise' && linkStates.includes(order.state) && <LocationLink orderId={order.id} shared={details.recipientShared === true} />}<Tracking order={order} details={details} events={events} shipment={shipment} /></div></div>
    </> : null}
  </main></div>;
}

type DeliveryFormProps = { order: OrderRequest; details: DeliveryDetails | null; grouped: Record<string, DeliveryZone[]>; form: Form; setForm: (form: Form) => void; gift:OrderRequest['giftDetails'];setGift:(gift:OrderRequest['giftDetails'])=>void;packaging:PackagingOption[];editable: boolean; saving: boolean; save: (event: FormEvent) => void;saveGiftForLater:()=>void; logisticsOn: boolean };
function DeliveryForm({ order, grouped, form, setForm, gift,setGift,packaging,editable, saving, save,saveGiftForLater, logisticsOn }: DeliveryFormProps) {
  const zones = Object.values(grouped).flat();
  const selected = zones.find(zone => zone.id === form.zoneId);
  // The price for this vendor's area to the chosen area, as soon as an area is picked.
  const [price, setPrice] = useState<{ key: string; feeKobo: number | null } | null>(null);
  const priceKey = editable && selected ? `${selected.id}:${form.deliveryMode}` : '';
  useEffect(() => {
    if (!priceKey) return;
    const controller = new AbortController(), [zoneId, mode] = priceKey.split(':');
    getDeliveryPrice(order.id, zoneId, mode, controller.signal).then(r => setPrice({ key: priceKey, feeKobo: r.feeKobo })).catch(() => { if (!controller.signal.aborted) setPrice({ key: priceKey, feeKobo: null }); });
    return () => controller.abort();
  }, [order.id, priceKey]);
  const shownPrice = price?.key === priceKey ? price.feeKobo : null;
  return <form className={styles.form} onSubmit={save}><div className={styles.formHead}><div><h2>Gift and recipient details</h2><p>Save your gift and delivery details together. Your recipient’s phone and street address stay private from the vendor.</p></div>{editable && <button disabled={saving}>{saving ? 'Saving…' : 'Save details'}</button>}</div>{order.quoteId && editable && <div className={styles.quoteWarning}><b>Changing details removes the current total.</b><span>Calculate and review the updated total before paying.</span></div>}<div className={styles.fields}>
    <label>Occasion<input disabled={!editable} maxLength={100} value={gift.occasion??''} onChange={e=>setGift({...gift,occasion:e.target.value})}/></label>
    <label>Relationship<input disabled={!editable} maxLength={100} value={gift.relationship??''} onChange={e=>setGift({...gift,relationship:e.target.value})}/></label>
    <label className={styles.full}>Packaging<select disabled={!editable} value={gift.packagingId??''} onChange={e=>{const option=packaging.find(p=>p.id===e.target.value);setGift({...gift,packagingId:e.target.value,packagingPreference:option?.name??''});}}><option value="">Choose packaging</option>{packaging.map(p=><option key={p.id} value={p.id}>{p.name} — ₦{(Number(p.priceKobo)/100).toLocaleString('en-NG')}</option>)}</select></label>
    <label className={styles.full}>Gift message <small>Optional</small><textarea disabled={!editable} maxLength={1000} value={gift.giftMessage??''} onChange={e=>setGift({...gift,giftMessage:e.target.value})}/></label>
    {!!gift.giftMessage?.trim() && <div className={styles.full}><GiftNote message={gift.giftMessage} recipient={gift.recipientName} /></div>}
    {editable && <div className={styles.full}><button type="button" disabled={saving} onClick={saveGiftForLater}>Save gift details for later</button><small>You can add the recipient’s address later.</small></div>}
    <label className={styles.full}>Full delivery address<textarea required disabled={!editable} autoComplete="street-address" placeholder="House number, street, neighbourhood, city and state" minLength={10} maxLength={1000} value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} /><small>Include the house or building number and a nearby landmark.</small></label>
    <label className={styles.full}>Delivery area<select required disabled={!editable || !zones.length} value={selected ? form.zoneId : ''} onChange={event => setForm({ ...form, zoneId: event.target.value })}><option value="">{zones.length ? 'Choose the recipient’s area' : 'Delivery coverage is awaiting setup'}</option>{Object.entries(grouped).map(([state, list]) => <optgroup key={state} label={state}>{list.map(zone => <option key={zone.id} value={zone.id}>{zone.name.toLowerCase().includes(zone.city.toLowerCase()) ? zone.name : `${zone.name}, ${zone.city}`}</option>)}</optgroup>)}</select><small>{!zones.length ? 'Fendora has not configured delivery coverage yet. Contact support before proceeding.' : 'Choose the area that matches the address. If it is not listed, Fendora does not deliver there yet, so contact support before you pay.'}</small>{!!priceKey && shownPrice !== null && <output className={styles.price}>Delivery to {selected?.name}: <b>₦{(shownPrice / 100).toLocaleString('en-NG')}</b></output>}</label>
    <p className={styles.full}>Fendora will confirm delivery timing after the order is placed.</p>
    <label>Recipient name<input required disabled={!editable} minLength={2} maxLength={100} value={form.recipientName} onChange={(event) => setForm({ ...form, recipientName: event.target.value })} /></label>
    <label>Recipient phone<input required disabled={!editable} minLength={7} maxLength={25} inputMode="tel" placeholder="+234…" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label>
    <label className={styles.full}>Delivery instructions <small>Optional</small><textarea disabled={!editable} maxLength={1000} value={form.instructions} onChange={(event) => setForm({ ...form, instructions: event.target.value })} /></label>
    {logisticsOn && <RecipientPlan form={form} setForm={setForm} editable={editable} />}
  </div>{!editable && <p className={styles.locked}>Contact Fendora support if these protected delivery details must change at the current order stage.</p>}</form>;
}

/** Landmark, delivery type, who the rider calls and photo consent (shown while logistics is switched on). */
function RecipientPlan({ form, setForm, editable }: { form: Form; setForm: (form: Form) => void; editable: boolean }) {
  const surprise = form.deliveryMode === 'surprise';
  const callSender = surprise || form.contactBeforeArrival === 'sender';
  return <>
    <label className={styles.full}>Nearby landmark <small>Helps the rider find the door</small><input disabled={!editable} maxLength={300} placeholder="e.g. Opposite the pharmacy, blue gate" value={form.landmark} onChange={e => setForm({ ...form, landmark: e.target.value })} /></label>
    <label className={styles.full}>Recipient’s map location <small>Optional, helps the rider arrive faster</small><input disabled={!editable} maxLength={2000} placeholder="Paste the location they share on WhatsApp" value={form.mapLocation} onChange={e => setForm({ ...form, mapLocation: e.target.value })} /><small>In WhatsApp, open the shared location, copy the map link and paste it here.</small></label>
    <fieldset className={`${styles.full} ${styles.plan}`} disabled={!editable}><legend>Delivery type</legend>
      {([['standard', 'Standard', 'Delivered when the courier is in the area.'], ['scheduled', 'Scheduled', 'Tell us when the recipient will be in.'], ['surprise', 'Surprise', 'The recipient is not called ahead. The rider calls you, and the parcel shows no price or sender details.']] as const).map(([value, label, help]) =>
        <label key={value} className={styles.choice} data-on={form.deliveryMode === value}><input type="radio" name="deliveryMode" value={value} checked={form.deliveryMode === value} onChange={() => setForm({ ...form, deliveryMode: value, contactBeforeArrival: value === 'surprise' ? 'sender' : form.contactBeforeArrival })} /><span><b>{label}</b><small>{help}</small></span></label>)}
    </fieldset>
    {form.deliveryMode === 'scheduled' && <label className={styles.full}>When will the recipient be available?<input required disabled={!editable} minLength={3} maxLength={200} placeholder="e.g. Saturday 14 Dec, after 2pm" value={form.preferredTime} onChange={e => setForm({ ...form, preferredTime: e.target.value })} /><small>Fendora confirms the delivery window with the courier before you pay.</small></label>}
    {!surprise && <label className={styles.full}>Who should the rider call before arriving?<select disabled={!editable} value={form.contactBeforeArrival} onChange={e => setForm({ ...form, contactBeforeArrival: e.target.value as Plan['contactBeforeArrival'] })}><option value="recipient">The recipient</option><option value="sender">Me (the sender)</option></select></label>}
    {callSender && <label className={styles.full}>Your phone number for the rider<input required disabled={!editable} minLength={7} maxLength={25} inputMode="tel" placeholder="+44… or +234…" value={form.senderPhone} onChange={e => setForm({ ...form, senderPhone: e.target.value })} /><small>Used only by Fendora and the courier for this delivery.</small></label>}
    <label className={`${styles.full} ${styles.consent}`}><input type="checkbox" disabled={!editable} checked={form.photoConsent} onChange={e => setForm({ ...form, photoConsent: e.target.checked })} /><span>The recipient is happy to appear in a delivery photo. <small>Optional. Without this, the rider photographs the parcel at the door, never the person.</small></span></label>
  </>;
}

const steps = [
  { state: 'confirmed', label: 'Order confirmed', events: ['payment_verified', 'online_payment_verified'] },
  { state: 'preparing', label: 'Being prepared', events: ['prepare'] },
  { state: 'ready_for_dispatch', label: 'Ready for dispatch', events: ['ready'] },
  { state: 'out_for_delivery', label: 'Out for delivery', events: ['dispatch'] },
  { state: 'delivered', label: 'Delivered', events: ['delivered'] },
] as const;

/** Five-step delivery progress, shown once payment is verified. */
export function DeliverySteps({ order, details, events }: { order: OrderRequest; details: DeliveryDetails | null; events: OrderHistoryEvent[] }) {
  const failed = order.state === 'delivery_failed';
  const reached = failed ? 3 : steps.findIndex((step) => step.state === order.state);
  if (reached < 0) return null;
  const when = (types: readonly string[]) => [...events].reverse().find((event) => types.includes(event.event_type))?.created_at;
  return <div className={styles.steps} aria-label="Delivery progress"><ol>{steps.map((step, index) => {
    const at = when(step.events);
    const status = index < reached || (index === reached && order.state === 'delivered') ? 'done' : index === reached ? (failed ? 'attention' : 'current') : 'todo';
    return <li key={step.state} data-status={status} aria-current={index === reached ? 'step' : undefined}><i aria-hidden="true">{status === 'done' ? '✓' : index + 1}</i><div><b>{failed && index === reached ? 'Delivery needs attention' : step.label}</b>{at && <time>{new Date(at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}</time>}{index === 3 && details?.trackingReference && index <= reached && <span>Ref {details.trackingReference}</span>}</div></li>;
  })}</ol>{failed && <p className={styles.attention}>The last delivery attempt could not be completed. Fendora will contact you to arrange the next step.</p>}</div>;
}

function CourierCard({ shipment }: { shipment: CustomerShipment }) {
  const surprise = shipment.deliveryMode === 'surprise';
  const window = shipment.windowStart && shipment.windowEnd ? `${new Date(shipment.windowStart).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })} – ${new Date(shipment.windowEnd).toLocaleTimeString('en-NG', { timeStyle: 'short' })}` : null;
  return <div className={styles.deliveryCard}><small>COURIER · {shipment.reference}</small><b>{COURIER_TEXT[shipment.state] ?? 'Delivery in progress'}</b>{shipment.courier && <span>{shipment.courier.name}{shipment.courier.status ? `: ${shipment.courier.status}` : ''}</span>}{window && <span>Delivery window: {window}</span>}
    {shipment.deliveryCode && <div className={styles.code}><span>Delivery code</span><strong aria-label={`Delivery code ${shipment.deliveryCode.split('').join(' ')}`}>{shipment.deliveryCode}</strong><p>{surprise ? 'The rider will call you before arriving. Give this code only when the gift has been handed over.' : 'Share this code with the recipient. They give it to the rider only when they have the gift in hand.'}</p></div>}
    {shipment.courierPin && <div className={styles.code}><span>{shipment.courier?.name ?? 'Courier'} PIN</span><strong aria-label={`Courier PIN ${shipment.courierPin.split('').join(' ')}`}>{shipment.courierPin}</strong><p>{shipment.deliveryCode ? 'The rider’s app asks for this as well as the Fendora code. ' : 'The rider’s app asks for this. '}Give it only when the gift has been handed over.</p></div>}
    {shipment.codeConfirmed && <span>✓ The recipient confirmed delivery with the code.</span>}</div>;
}
const COURIER_TEXT: Record<string, string> = {
  awaiting_vendor_confirmation: 'Waiting for the vendor', awaiting_logistics_quotation: 'Confirming the delivery price with the courier', awaiting_logistics_acceptance: 'Confirming the delivery price with the courier',
  ready_for_payment: 'Delivery price confirmed', paid: 'Booked with the courier', preparing_parcel: 'The vendor is preparing the parcel', ready_for_pickup: 'Parcel ready for collection',
  rider_assigned: 'A rider has been booked', collected: 'Collected by the rider', in_transit: 'On the way', delivered_pending_verification: 'Delivered: confirming with the recipient',
  delivery_verified: 'Delivery confirmed', delivery_failed: 'Delivery attempt needs attention', return_requested: 'Being returned', returned: 'Returned', incident_under_investigation: 'Fendora is looking into this delivery', cancelled: 'Delivery cancelled',
};

function Tracking({ order, details, events, shipment }: { order: OrderRequest; details: DeliveryDetails | null; events: OrderHistoryEvent[]; shipment: CustomerShipment | null }) {
  const completed = ['delivered', 'returned', 'refunded'].includes(order.state);
  return <aside className={styles.tracking}><h2>Order tracking</h2>{shipment && <CourierCard shipment={shipment} />}{order.orderConfirmed && <DeliverySteps order={order} details={details} events={events} />}{order.state !== 'delivered' && !['cancelled','refunded','returned','unavailable'].includes(order.state) && <OrderTextUpdates />}{completed && <div className={styles.completed}><b>{order.state === 'delivered' ? '✓ Delivery completed' : order.state === 'refunded' ? 'Financial remedy completed' : 'Product returned'}</b><p>The protected order history below is the record of this fulfilment.</p>{details?.proofId && <a href={`/api/media/${details.proofId}`} target="_blank" rel="noreferrer"><img src={`/api/media/${details.proofId}`} alt="Delivery proof recorded for this order" /><span>Open delivery proof</span></a>}</div>}{details && <div className={styles.deliveryCard}><small>DELIVERY PLAN</small><b>{details.city}, {details.state}</b><span>{details.deliveryDate ? new Date(details.deliveryDate).toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Delivery timing to be confirmed'}</span>{details.attempts > 0 && <span>{details.attempts} dispatch {details.attempts === 1 ? 'attempt' : 'attempts'}</span>}</div>}<ol>{events.length ? events.map((item, index) => <li className={index === events.length - 1 ? styles.current : ''} key={item.id}><i /><div><b>{labels[item.event_type] ?? item.event_type.replaceAll('_', ' ')}</b><time>{new Date(item.created_at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}</time></div></li>) : <li className={styles.current}><i /><div><b>Request created</b><time>Waiting for the first fulfilment update</time></div></li>}</ol><div className={styles.privacy}><b>Private by design</b><p>The vendor never receives the recipient’s phone number or street address through this workflow.</p></div></aside>;
}
