import {randomUUID} from 'node:crypto';
import type {Database} from './database.ts';
import {actor,uuid} from './catalogue.ts';
import {fail,text} from './identity.ts';
import {seal,unseal} from './security.ts';
import {integer,lockOrder,orderEvent,audit} from './operations-common.ts';
import {fitsArea,parseMapPoint} from '../logistics/map-point.ts';
import {logisticsEnabled} from './logistics.ts';
import {hideSharedPoint,keepSharedPoint} from './recipient-location.ts';
import {shipmentDeliveryChanged} from './logistics-checkout.ts';
import {payoutHook} from './payout-ledger.ts';
/** Optional recipient plan (logistics PR 4). Absent fields keep today's behaviour: standard delivery, rider calls the recipient, no recipient photo. */
export function deliveryPlan(input:Record<string,unknown>) {
 const mode=input.deliveryMode===undefined||input.deliveryMode===null||input.deliveryMode===''?'standard':input.deliveryMode;
 if(!['standard','scheduled','surprise'].includes(mode as string)) fail(400,'INVALID_INPUT','Choose standard, scheduled or surprise delivery.');
 const landmark=text(input.landmark??'','landmark',0,300),preferredTime=text(input.preferredTime??'','preferred delivery time',0,200);
 if(mode==='scheduled'&&preferredTime.length<3) fail(400,'INVALID_INPUT','Tell us when the recipient will be available.');
 // A surprise is never announced to the recipient: the rider calls the sender before arriving.
 const contact=mode==='surprise'?'sender':input.contactBeforeArrival===undefined||input.contactBeforeArrival===''?'recipient':input.contactBeforeArrival;
 if(!['recipient','sender'].includes(contact as string)) fail(400,'INVALID_INPUT','Choose who the rider should call before arriving.');
 const senderPhone=text(input.senderPhone??'','sender phone',0,25);
 if(senderPhone&&!/^\+?[0-9 ()-]{7,}$/.test(senderPhone)) fail(400,'INVALID_INPUT','Invalid sender phone.');
 if(contact==='sender'&&!senderPhone) fail(400,'INVALID_INPUT','Give the phone number the rider should call before arriving.');
 if(input.photoConsent!==undefined&&typeof input.photoConsent!=='boolean') fail(400,'INVALID_INPUT','Check photo consent.');
 return {landmark,deliveryMode:mode as 'standard'|'scheduled'|'surprise',preferredTime:mode==='scheduled'?preferredTime:'',contactBeforeArrival:contact as 'recipient'|'sender',senderPhone,photoConsent:input.photoConsent===true};
}
export function fulfilment(db:Database,key:string) {
 return {
  async zone(secret:string|undefined,input:Record<string,unknown>) {
   const name=text(input.name,'name',2,100),state=text(input.state,'state',2,100),city=text(input.city,'city',2,100);
   return db.transaction(async tx=>{const by=await actor(tx,secret,'admin');if(input.id){const id=uuid(input.id);if(typeof input.active!=='boolean') fail(400,'INVALID_INPUT','Active flag required.');const changed=(await tx.query('UPDATE delivery_zones SET name=$2,state=$3,city=$4,active=$5,version=version+1 WHERE id=$1 AND version=$6 RETURNING id,version',[id,name,state,city,input.active,integer(input.version)])).rows[0];if(!changed) fail(409,'STALE_VERSION','Reload zone.');await audit(tx,by,id,'zone_updated',name);return changed;}
    const id=randomUUID();await tx.query('INSERT INTO delivery_zones(id,name,state,city) VALUES($1,$2,$3,$4)',[id,name,state,city]);await audit(tx,by,id,'zone_created',name);return {id,version:0};});
  },
  async zones(){return (await db.query('SELECT id,name,state,city,version FROM delivery_zones WHERE active ORDER BY state,lower(name),id LIMIT 500')).rows;},
  async delivery(secret:string|undefined,id:string,input:Record<string,unknown>) {
   const zoneId=uuid(input.zoneId),recipientName=text(input.recipientName,'recipient name',2,100),phone=text(input.phone,'phone',7,25),address=text(input.address,'address',10,1000),instructions=text(input.instructions??'','instructions',0,1000);
   if(!/^\+?[0-9 ()-]+$/.test(phone)) fail(400,'INVALID_INPUT','Invalid phone.');
   const recipientPlan=deliveryPlan(input),place=text(input.mapLocation??'','map location',0,2000),mapPoint=place?parseMapPoint(place):null;
   if(place&&!mapPoint) fail(400,'INVALID_MAP_LOCATION','That map location could not be read. Paste a location shared from WhatsApp or Google Maps, or leave it empty.');
   // Delivery timing is coordinated by Fendora; customer input is not a promised date.
   const day=null;
   return db.transaction(async tx=>{const {by,row}=await lockOrder(tx,id,secret,'customer',input.version);
    if(!['checking_availability','reserved'].includes(row.state)||row.payment_verified||(await tx.query('SELECT id FROM payment_records WHERE order_id=$1 AND status<>$$discrepancy$$',[id])).rows.length) fail(409,'DELIVERY_LOCKED','Contact Fendor to change this delivery.');
    const zone=(await tx.query('SELECT id,name,state,city FROM delivery_zones WHERE id=$1 AND active FOR SHARE',[zoneId])).rows[0];if(!zone) fail(400,'UNSUPPORTED_ZONE','Delivery zone unavailable.');
    if(mapPoint&&!fitsArea(mapPoint,String(zone.name))) fail(400,'MAP_LOCATION_TOO_FAR',`That map location is far from ${zone.name}. Check the delivery area and the location.`);
    const old=(await tx.query<{zone_id:string;private_details:string}>('SELECT zone_id,private_details FROM order_deliveries WHERE order_id=$1',[id])).rows[0];
    const kept=mapPoint||!old?{}:keepSharedPoint(unseal(old.private_details,key) as Record<string,unknown>,old.zone_id===zoneId,{phone,address,deliveryMode:recipientPlan.deliveryMode});
    const details=seal({recipientName,phone,address,instructions,...recipientPlan,...(mapPoint?{mapPoint,mapLocation:`${mapPoint.lat}, ${mapPoint.lng}`}:kept),state:zone.state,city:zone.city,country:'NG'},key);
    await tx.query('INSERT INTO order_deliveries(order_id,zone_id,private_details,delivery_date) VALUES($1,$2,$3,$4) ON CONFLICT(order_id) DO UPDATE SET zone_id=$2,private_details=$3,delivery_date=$4',[id,zoneId,details,day]);
    await tx.query('UPDATE order_requests SET quote_id=NULL,accepted_quote_id=NULL,total_kobo=NULL,accepted_total_kobo=NULL WHERE id=$1',[id]);
    if(logisticsEnabled()) await shipmentDeliveryChanged(tx,id,zoneId,recipientPlan.deliveryMode);
    return orderEvent(tx,row,by,row.state,'delivery_saved');});
  },
  async read(secret:string|undefined,id:string,scope:'customer'|'admin'|'vendor') {
   return db.transaction(async tx=>{const {row}=await lockOrder(tx,id,secret,scope);const d=(await tx.query<{zone_id:string;private_details:string;delivery_date:Date|null;proof_id:string|null;tracking_reference:string|null;attempts:number}>('SELECT * FROM order_deliveries WHERE order_id=$1',[id])).rows[0];if(!d)return null;
    if(scope==='vendor')return {state:row.state,deliveryDate:d.delivery_date};
    const saved=unseal(d.private_details,key) as Record<string,unknown>;
    return {...(scope==='customer'?hideSharedPoint(saved):saved),zoneId:d.zone_id,deliveryDate:d.delivery_date,proofId:d.proof_id,trackingReference:d.tracking_reference,attempts:d.attempts};});
  },
  async advance(secret:string|undefined,id:string,input:Record<string,unknown>,action:string,scope:'vendor'|'admin') {
   const note=text(input.note,'operation note',5,1000);
   return db.transaction(async tx=>{const {by,row}=await lockOrder(tx,id,secret,scope,input.version);
    if(!row.payment_verified||(action!=='returned'&&(row.financial_hold||(await tx.query("SELECT id FROM order_remedies WHERE order_id=$1 AND status IN ('requested','approved')",[id])).rows.length))) fail(409,'ORDER_BLOCKED','Payment or remedy review must be resolved.');
    const transitions:Record<string,{from:string[];to:string;role:string}>={prepare:{from:['confirmed'],to:'preparing',role:'vendor'},ready:{from:['preparing'],to:'ready_for_dispatch',role:'vendor'},dispatch:{from:['ready_for_dispatch','delivery_failed'],to:'out_for_delivery',role:'admin'},'delivery-failed':{from:['out_for_delivery'],to:'delivery_failed',role:'admin'},delivered:{from:['out_for_delivery'],to:'delivered',role:'admin'},returned:{from:['delivery_failed','out_for_delivery','delivered'],to:'returned',role:'admin'}};
    const rule=transitions[action];if(!rule||rule.role!==scope)fail(403,'FORBIDDEN','Operation not permitted.');if(!rule.from.includes(row.state))fail(409,'INVALID_STATE','Invalid fulfilment transition.');
    const delivery=(await tx.query<{zone_id:string}>('SELECT zone_id FROM order_deliveries WHERE order_id=$1',[id])).rows[0];if(!delivery)fail(409,'DELIVERY_REQUIRED','Save delivery details first.');
    if(action==='dispatch') {const assignee=uuid(input.assignedTo),tracking=text(input.trackingReference,'tracking reference',3,100);
     if(!(await tx.query("SELECT user_id FROM user_roles WHERE user_id=$1 AND role='admin'",[assignee])).rows.length)fail(400,'INVALID_ASSIGNEE','Assign a Fendor operator.');
     if(!(await tx.query('SELECT id FROM delivery_zones WHERE id=$1 AND active',[delivery.zone_id])).rows.length)fail(409,'UNSUPPORTED_ZONE','Delivery coverage needs review.');
     await tx.query('UPDATE order_deliveries SET assigned_to=$2,tracking_reference=$3,attempts=attempts+1 WHERE order_id=$1',[id,assignee,tracking]);
    }
    if(action==='delivered'||action==='returned') {const proof=uuid(input.proofId);if(input.proofChecked!==true)fail(400,'PROOF_REQUIRED','Check delivery/return evidence.');
     if(!(await tx.query("SELECT id FROM uploads WHERE id=$1 AND purpose='proof' AND status='approved'",[proof])).rows.length)fail(400,'PROOF_REQUIRED','Approved proof image required.');
     await tx.query('UPDATE order_deliveries SET proof_id=$2 WHERE order_id=$1',[id,proof]);}
    const result=await orderEvent(tx,row,by,rule.to,action,note);
    if(['delivered','returned','delivery-failed'].includes(action))await payoutHook(tx,id,by,`Order ${rule.to.replaceAll('_',' ')}.`);
    return result;
   });
  }
 };
}
