import {randomUUID} from 'node:crypto';
import type {Database,Sql} from './database.ts';
import {actor} from './catalogue.ts';
import {fail} from './identity.ts';
import {integer} from './operations-common.ts';
import {seal,unseal} from './security.ts';

/**
 * Opt-in SMS/WhatsApp order tracking updates.
 *
 * Off unless ORDER_MESSAGES_PROVIDER names a configured provider. While off,
 * nothing reads or writes the message tables, so the rest of the notification
 * pipeline keeps working even before migration 016 is applied.
 */
export type MessageChannel='sms'|'whatsapp';
export type OrderMessageProvider='termii'|'twilio';
export type OutgoingOrderMessage={channel:MessageChannel;to:string;body:string;variables:{reference:string;status:string;link:string}};
export type MessageSendResult={provider:OrderMessageProvider;messageId?:string};
export type OrderMessagesConfig={provider:OrderMessageProvider|null;channels:MessageChannel[];dailyLimit:number};
type Env=Record<string,string|undefined>;

export function orderMessagesConfig(env:Env=process.env):OrderMessagesConfig {
 const name=(env.ORDER_MESSAGES_PROVIDER??'').trim().toLowerCase();
 const limit=Number(env.ORDER_MESSAGES_DAILY_LIMIT??200);
 const dailyLimit=Number.isSafeInteger(limit)&&limit>=0?limit:200;
 if(name==='termii'){
  return {provider:'termii',channels:env.TERMII_API_KEY&&env.TERMII_SENDER_ID?['sms']:[],dailyLimit};
 }
 if(name==='twilio'){
  const ready=Boolean(env.TWILIO_ACCOUNT_SID&&env.TWILIO_AUTH_TOKEN),channels:MessageChannel[]=[];
  if(ready&&(env.TWILIO_SMS_FROM||env.TWILIO_MESSAGING_SERVICE_SID))channels.push('sms');
  // Business-started WhatsApp messages need a Meta-approved template.
  if(ready&&env.TWILIO_WHATSAPP_FROM&&env.TWILIO_WHATSAPP_CONTENT_SID)channels.push('whatsapp');
  return {provider:'twilio',channels,dailyLimit};
 }
 return {provider:null,channels:[],dailyLimit};
}

/** Accepts international numbers and Nigerian local numbers (080…), returns E.164. */
export function normalisePhone(value:unknown) {
 if(typeof value!=='string')fail(400,'INVALID_PHONE','Enter a mobile number with its country code, e.g. +44 7700 900123.');
 let digits=value.trim().replace(/[\s().-]/g,'');
 if(digits.startsWith('00'))digits='+'+digits.slice(2);
 if(/^0[789][01]\d{8}$/.test(digits))digits='+234'+digits.slice(1);
 if(!/^\+[1-9]\d{7,14}$/.test(digits))fail(400,'INVALID_PHONE','Enter a mobile number with its country code, e.g. +44 7700 900123.');
 return digits;
}
const masked=(phone:string)=>`${phone.slice(0,4)}••••${phone.slice(-3)}`;

/** Delivery steps that send a text. Copy avoids prices and recipient details. */
const STEP_COPY:Record<string,string>={
 payment_verified:'is confirmed. The vendor will start preparing it.',
 online_payment_verified:'is confirmed. The vendor will start preparing it.',
 prepare:'is being prepared.',
 ready:'is ready. Fendora is arranging delivery.',
 dispatch:'is out for delivery.',
 'delivery-failed':'could not be delivered yet. Fendora will arrange the next step.',
 delivered:'has been delivered.',
};
export const TRACKED_MESSAGE_EVENTS=Object.keys(STEP_COPY);
export const orderReference=(orderId:string)=>orderId.slice(0,8).toUpperCase();

export function composeOrderMessage(eventType:string,orderId:string,origin:string,trackingReference?:string|null) {
 const copy=STEP_COPY[eventType];if(!copy)return null;
 const reference=orderReference(orderId),link=`${origin}/orders/${orderId}/delivery`;
 const status=eventType==='dispatch'&&trackingReference?`${copy} Tracking ref ${trackingReference.slice(0,40)}.`:copy;
 return {body:`Fendora: your order ${reference} ${status} Track it: ${link}`,variables:{reference,status,link}};
}

/** Called inside produceNotifications' transaction for each new order event. */
export async function enqueueOrderMessage(tx:Sql,event:{id:string;order_id:string;event_type:string;customer_id:string},key:string,origin:string,settings:OrderMessagesConfig) {
 if(!settings.provider||!settings.channels.length||!STEP_COPY[event.event_type])return false;
 const pref=(await tx.query<{channel:MessageChannel;private_phone:string}>('SELECT channel,private_phone FROM order_update_preferences WHERE user_id=$1 AND enabled',[event.customer_id])).rows[0];
 if(!pref||!settings.channels.includes(pref.channel))return false;
 const tracking=event.event_type==='dispatch'?(await tx.query<{tracking_reference:string|null}>('SELECT tracking_reference FROM order_deliveries WHERE order_id=$1',[event.order_id])).rows[0]?.tracking_reference:null;
 const message=composeOrderMessage(event.event_type,event.order_id,origin,tracking);if(!message)return false;
 const {phone}=unseal(pref.private_phone,key) as {phone:string};
 const inserted=await tx.query('INSERT INTO order_message_outbox(id,event_id,user_id,channel,payload) VALUES($1,$2,$3,$4,$5) ON CONFLICT(event_id) DO NOTHING RETURNING id',[randomUUID(),event.id,event.customer_id,pref.channel,seal({to:phone,...message},key)]);
 return inserted.rows.length>0;
}

/** Messages older than this are dropped rather than sent out of order after an outage. */
const STALE_HOURS=12;
function errorCode(error:unknown){const code=typeof error==='object'&&error&&'code' in error?(error as {code?:unknown}).code:undefined;return typeof code==='string'?code.slice(0,80):'MESSAGE_PROVIDER_FAILED';}

export async function deliverOneOrderMessage(db:Database,key:string,send:(message:OutgoingOrderMessage)=>Promise<MessageSendResult>,settings:OrderMessagesConfig) {
 return db.transaction(async tx=>{
  const row=(await tx.query<{id:string;payload:string;attempts:number;channel:MessageChannel;stale:boolean}>(`SELECT id,payload,attempts,channel,created_at<now()-interval '${STALE_HOURS} hours' AS stale FROM order_message_outbox WHERE sent_at IS NULL AND attempts<5 AND next_attempt_at<=now() ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1`)).rows[0];
  if(!row)return 'empty' as const;
  if(row.stale){await tx.query("UPDATE order_message_outbox SET next_attempt_at='infinity'::timestamptz,payload='',last_error_code='STALE' WHERE id=$1",[row.id]);return 'skipped' as const;}
  if(!settings.channels.includes(row.channel)){await tx.query("UPDATE order_message_outbox SET next_attempt_at=now()+interval '1 hour',last_error_code='CHANNEL_UNAVAILABLE' WHERE id=$1",[row.id]);return 'deferred' as const;}
  const sentToday=Number((await tx.query<{count:number}>("SELECT count(*)::int AS count FROM order_message_outbox WHERE sent_at>=date_trunc('day',now())")).rows[0]?.count??0);
  if(sentToday>=settings.dailyLimit){
   await tx.query("UPDATE order_message_outbox SET next_attempt_at=date_trunc('day',now())+interval '1 day',last_error_code='DAILY_LIMIT' WHERE id=$1",[row.id]);
   console.warn(JSON.stringify({event:'order_message_daily_limit',outboxId:row.id,sentToday,dailyLimit:settings.dailyLimit}));
   return 'deferred' as const;
  }
  await tx.query('UPDATE order_message_outbox SET attempts=attempts+1 WHERE id=$1',[row.id]);
  let result:MessageSendResult;
  try{
   const message=unseal(row.payload,key) as Omit<OutgoingOrderMessage,'channel'>;
   result=await send({...message,channel:row.channel});
  }catch(error){
   const code=errorCode(error);
   await tx.query("UPDATE order_message_outbox SET next_attempt_at=now()+LEAST(900,power(2,attempts)::int*30)*interval '1 second',provider=$2,last_error_code=$3 WHERE id=$1",[row.id,settings.provider,code]);
   console.error(JSON.stringify({event:'order_message_failed',outboxId:row.id,attempt:row.attempts+1,channel:row.channel,code}));
   return 'failed' as const;
  }
  await tx.query("UPDATE order_message_outbox SET sent_at=now(),payload='',provider=$2,provider_message_id=$3,last_error_code=NULL WHERE id=$1",[row.id,result.provider,result.messageId?.slice(0,120)??null]);
  console.info(JSON.stringify({event:'order_message_sent',outboxId:row.id,channel:row.channel,provider:result.provider}));
  return 'sent' as const;
 });
}

export async function drainOrderMessages(db:Database,key:string,send:(message:OutgoingOrderMessage)=>Promise<MessageSendResult>,settings:OrderMessagesConfig,limit=10) {
 const totals={sent:0,failed:0,deferred:0,skipped:0};
 if(!settings.provider||!settings.channels.length)return totals;
 for(let i=0;i<limit;i++){
  const outcome=await deliverOneOrderMessage(db,key,send,settings);
  if(outcome==='empty')break;
  totals[outcome]++;
  if(outcome==='deferred')break;
 }
 return totals;
}

class ProviderError extends Error {code:string;constructor(code:string){super(code);this.code=code;}}

/** Plain fetch adapters so they run on Cloudflare Workers without extra packages. */
export function createOrderMessageSender(env:Env=process.env,fetcher:typeof fetch=fetch):(message:OutgoingOrderMessage)=>Promise<MessageSendResult> {
 const settings=orderMessagesConfig(env);
 return async message=>{
  if(!settings.channels.includes(message.channel))throw new ProviderError('CHANNEL_UNAVAILABLE');
  if(settings.provider==='termii'){
   const base=(env.TERMII_BASE_URL||'https://v3.api.termii.com').replace(/\/$/,'');
   const response=await fetcher(`${base}/api/sms/send`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({api_key:env.TERMII_API_KEY,to:message.to.replace(/^\+/,''),from:env.TERMII_SENDER_ID,sms:message.body,type:'plain',channel:env.TERMII_SMS_CHANNEL||'dnd'})});
   if(!response.ok)throw new ProviderError(`TERMII_${response.status}`);
   const data=await response.json().catch(()=>({})) as {message_id?:string|number};
   return {provider:'termii',messageId:data.message_id==null?undefined:String(data.message_id)};
  }
  if(settings.provider==='twilio'){
   const sid=env.TWILIO_ACCOUNT_SID!,form=new URLSearchParams();
   if(message.channel==='whatsapp'){
    form.set('To',`whatsapp:${message.to}`);form.set('From',`whatsapp:${env.TWILIO_WHATSAPP_FROM!.replace(/^whatsapp:/,'')}`);
    form.set('ContentSid',env.TWILIO_WHATSAPP_CONTENT_SID!);
    form.set('ContentVariables',JSON.stringify({1:message.variables.reference,2:message.variables.status,3:message.variables.link}));
   }else{
    form.set('To',message.to);form.set('Body',message.body);
    if(env.TWILIO_MESSAGING_SERVICE_SID)form.set('MessagingServiceSid',env.TWILIO_MESSAGING_SERVICE_SID);else form.set('From',env.TWILIO_SMS_FROM!);
   }
   const auth=Buffer.from(`${sid}:${env.TWILIO_AUTH_TOKEN}`).toString('base64');
   const response=await fetcher(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,{method:'POST',headers:{Authorization:`Basic ${auth}`,'Content-Type':'application/x-www-form-urlencoded'},body:form.toString()});
   if(!response.ok)throw new ProviderError(`TWILIO_${response.status}`);
   const data=await response.json().catch(()=>({})) as {sid?:string};
   return {provider:'twilio',messageId:data.sid};
  }
  throw new ProviderError('MESSAGES_NOT_CONFIGURED');
 };
}

/** Customer-facing preference API (GET/POST /api/account/order-updates). */
export function orderUpdatePreferences(db:Database,key:string,settings:OrderMessagesConfig=orderMessagesConfig()) {
 return {
  async read(secret:string|undefined) {
   const by=await actor(db,secret,'customer');
   if(!settings.channels.length)return {available:false,channels:[],preference:null};
   const row=(await db.query<{channel:MessageChannel;private_phone:string;enabled:boolean;version:number}>('SELECT channel,private_phone,enabled,version FROM order_update_preferences WHERE user_id=$1',[by])).rows[0];
   return {available:true,channels:settings.channels,preference:row?{channel:row.channel,phone:masked((unseal(row.private_phone,key) as {phone:string}).phone),enabled:row.enabled,version:row.version}:null};
  },
  async save(secret:string|undefined,input:Record<string,unknown>) {
   if(!settings.channels.length)fail(503,'MESSAGES_UNAVAILABLE','Text and WhatsApp updates are not available yet.');
   if(typeof input.enabled!=='boolean')fail(400,'INVALID_INPUT','Choose whether to receive updates.');
   return db.transaction(async tx=>{
    const by=await actor(tx,secret,'customer');
    const current=(await tx.query<{version:number;channel:MessageChannel;private_phone:string}>('SELECT version,channel,private_phone FROM order_update_preferences WHERE user_id=$1 FOR UPDATE',[by])).rows[0];
    if(current&&integer(input.version)!==current.version)fail(409,'STALE_VERSION','Reload before changing your update settings.');
    if(!input.enabled){
     if(!current)return {enabled:false,version:0};
     await tx.query('UPDATE order_update_preferences SET enabled=false,version=version+1,updated_at=now() WHERE user_id=$1',[by]);
     return {enabled:false,version:current.version+1};
    }
    const channel=input.channel;if(channel!=='sms'&&channel!=='whatsapp'||!settings.channels.includes(channel))fail(400,'INVALID_CHANNEL','Choose an available update channel.');
    // Keep the saved number when the customer only switches channel or turns updates back on.
    const keepSaved=current&&(input.phone===undefined||input.phone==='');
    const phone=keepSaved?(unseal(current.private_phone,key) as {phone:string}).phone:normalisePhone(input.phone);
    const sealed=seal({phone},key);
    if(current)await tx.query('UPDATE order_update_preferences SET channel=$2,private_phone=$3,enabled=true,version=version+1,updated_at=now() WHERE user_id=$1',[by,channel,sealed]);
    else await tx.query('INSERT INTO order_update_preferences(user_id,channel,private_phone) VALUES($1,$2,$3)',[by,channel,sealed]);
    return {enabled:true,channel,phone:masked(phone),version:current?current.version+1:0};
   });
  },
 };
}
