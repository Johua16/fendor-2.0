import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture} from './order-fixture.ts';
import {produceNotifications} from '../src/lib/server/notifications.ts';
import {composeOrderMessage,createOrderMessageSender,drainOrderMessages,normalisePhone,orderMessagesConfig,orderUpdatePreferences,type OrderMessagesConfig,type OutgoingOrderMessage} from '../src/lib/server/order-messages.ts';
import {handleIdentity} from '../src/lib/server/http-identity.ts';

const key='ab'.repeat(32),origin='https://fendora.test';
const on:OrderMessagesConfig={provider:'twilio',channels:['sms','whatsapp'],dailyLimit:200};
const off:OrderMessagesConfig={provider:null,channels:[],dailyLimit:200};

test('phone numbers normalise to E.164 and Nigerian local numbers gain +234',()=>{
 assert.equal(normalisePhone('0803 123 4567'),'+2348031234567');
 assert.equal(normalisePhone('+44 (0)7700-900123'.replace('(0)','')),'+447700900123');
 assert.equal(normalisePhone('0044 7700 900123'),'+447700900123');
 for(const bad of ['12345','abc','+0123456789','',42])assert.throws(()=>normalisePhone(bad),/country code/);
});

test('provider config is off by default and only lists fully configured channels',()=>{
 assert.deepEqual(orderMessagesConfig({}).channels,[]);
 assert.equal(orderMessagesConfig({}).provider,null);
 assert.deepEqual(orderMessagesConfig({ORDER_MESSAGES_PROVIDER:'termii',TERMII_API_KEY:'k'}).channels,[],'sender ID required');
 assert.deepEqual(orderMessagesConfig({ORDER_MESSAGES_PROVIDER:'termii',TERMII_API_KEY:'k',TERMII_SENDER_ID:'Fendora'}).channels,['sms']);
 assert.deepEqual(orderMessagesConfig({ORDER_MESSAGES_PROVIDER:'twilio',TWILIO_ACCOUNT_SID:'AC1',TWILIO_AUTH_TOKEN:'t',TWILIO_WHATSAPP_FROM:'+1555'}).channels,[],'WhatsApp needs an approved template');
 assert.deepEqual(orderMessagesConfig({ORDER_MESSAGES_PROVIDER:'twilio',TWILIO_ACCOUNT_SID:'AC1',TWILIO_AUTH_TOKEN:'t',TWILIO_SMS_FROM:'+1555',TWILIO_WHATSAPP_FROM:'+1555',TWILIO_WHATSAPP_CONTENT_SID:'HX1',ORDER_MESSAGES_DAILY_LIMIT:'50'}),{provider:'twilio',channels:['sms','whatsapp'],dailyLimit:50});
});

test('message copy has the order reference and tracking link but no prices',()=>{
 const id=randomUUID(),m=composeOrderMessage('dispatch',id,origin,'RIDER-22')!;
 assert.match(m.body,new RegExp(`order ${id.slice(0,8).toUpperCase()} is out for delivery\\. Tracking ref RIDER-22\\.`));
 assert.ok(m.body.endsWith(`${origin}/orders/${id}/delivery`));
 assert.doesNotMatch(m.body,/₦|kobo|NGN/);
 assert.equal(composeOrderMessage('quote_created',id,origin),null,'only delivery steps send texts');
});

async function setup() {
 const f=await fixture();
 const order=await f.api.create(f.customer.secret,f.input());
 let version=10;
 const event=async(type:string)=>{const id=randomUUID();await f.db.query('INSERT INTO order_events(id,order_id,actor_id,from_state,to_state,order_version,event_type) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,order.id,f.admin.id,'ready_for_dispatch','out_for_delivery',version++,type]);return id;};
 const outbox=async()=>(await f.db.query<{event_id:string;channel:string;payload:string;sent_at:Date|null;last_error_code:string|null;provider_message_id:string|null}>('SELECT * FROM order_message_outbox ORDER BY created_at')).rows;
 return {f,order,event,outbox};
}

test('opted-in customers get one text per delivery step; others and other events get none',async()=>{
 const {f,order,event,outbox}=await setup();try{
  const prefs=orderUpdatePreferences(f.db,key,on);
  assert.deepEqual(await prefs.read(f.customer.secret),{available:true,channels:['sms','whatsapp'],preference:null});
  const saved=await prefs.save(f.customer.secret,{enabled:true,channel:'whatsapp',phone:'0803 123 4567'});
  assert.equal(saved.phone,'+234••••567');
  const stored=(await f.db.query<{private_phone:string}>('SELECT private_phone FROM order_update_preferences')).rows[0];
  assert.doesNotMatch(stored.private_phone,/8031234567/,'phone is sealed at rest');

  // Provider off: nothing is queued even for opted-in customers.
  await event('prepare');await produceNotifications(f.db,key,origin,new Date(),off);
  assert.equal((await outbox()).length,0);

  await f.seedDelivery(order.id);await f.db.query("UPDATE order_deliveries SET tracking_reference='RIDER-22' WHERE order_id=$1",[order.id]);
  const dispatch=await event('dispatch');await event('quote_created');
  await produceNotifications(f.db,key,origin,new Date(),on);
  await produceNotifications(f.db,key,origin,new Date(),on);
  const rows=await outbox();
  assert.equal(rows.length,1,'one message, no duplicates, nothing for quote_created or the request event');
  assert.equal(rows[0].event_id,dispatch);assert.equal(rows[0].channel,'whatsapp');
  assert.doesNotMatch(rows[0].payload,/8031234567|RIDER/,'payload is sealed');

  const sent:OutgoingOrderMessage[]=[];
  const totals=await drainOrderMessages(f.db,key,async m=>{sent.push(m);return {provider:'twilio',messageId:'SM1'};},on);
  assert.deepEqual(totals,{sent:1,failed:0,deferred:0,skipped:0});
  assert.equal(sent[0].to,'+2348031234567');assert.equal(sent[0].channel,'whatsapp');
  assert.match(sent[0].body,/out for delivery\. Tracking ref RIDER-22/);
  assert.doesNotMatch(sent[0].body,/Recipient|Private address|\+2348012345678/,'no recipient details');
  const after=(await outbox())[0];assert.ok(after.sent_at);assert.equal(after.payload,'');assert.equal(after.provider_message_id,'SM1');

  // Other customers who did not opt in receive nothing.
  const other=await f.api.create(f.other.secret,{...f.input()});
  await f.db.query("INSERT INTO order_events(id,order_id,actor_id,from_state,to_state,order_version,event_type) VALUES($1,$2,$3,'preparing','ready_for_dispatch',5,'ready')",[randomUUID(),other.id,f.vendor.id]);
  await produceNotifications(f.db,key,origin,new Date(),on);
  assert.equal((await outbox()).length,1);

  // Turning updates off stops further texts.
  const current=(await prefs.read(f.customer.secret)).preference!;
  await prefs.save(f.customer.secret,{enabled:false,version:current.version});
  await event('delivered');await produceNotifications(f.db,key,origin,new Date(),on);
  assert.equal((await outbox()).length,1);

  // Turning back on keeps the saved number when none is typed.
  const again=await prefs.save(f.customer.secret,{enabled:true,channel:'sms',version:current.version+1});
  assert.equal(again.phone,'+234••••567');
  await assert.rejects(prefs.save(f.customer.secret,{enabled:true,channel:'sms',version:0}),/Reload/);
 }finally{await f.db.close();}
});

test('failed sends retry with backoff, the daily cap defers, and stale messages are dropped',async()=>{
 const {f,event,outbox}=await setup();try{
  await orderUpdatePreferences(f.db,key,on).save(f.customer.secret,{enabled:true,channel:'sms',phone:'+447700900123'});
  await event('prepare');await produceNotifications(f.db,key,origin,new Date(),on);
  const failing=await drainOrderMessages(f.db,key,async()=>{throw Object.assign(Error('x'),{code:'TWILIO_500'});},on);
  assert.equal(failing.failed,1);
  let row=(await outbox())[0];assert.equal(row.sent_at,null);assert.equal(row.last_error_code,'TWILIO_500');
  await f.db.query('UPDATE order_message_outbox SET next_attempt_at=now()');
  assert.equal((await drainOrderMessages(f.db,key,async()=>({provider:'twilio'}),{...on,dailyLimit:0})).deferred,1);
  row=(await outbox())[0];assert.equal(row.last_error_code,'DAILY_LIMIT');
  await f.db.query("UPDATE order_message_outbox SET next_attempt_at=now(),created_at=now()-interval '13 hours'");
  assert.equal((await drainOrderMessages(f.db,key,async()=>{throw Error('must not send');},on)).skipped,1);
  row=(await outbox())[0];assert.equal(row.last_error_code,'STALE');assert.equal(row.payload,'');
 }finally{await f.db.close();}
});

test('preferences API is customer-only and reports unavailable while texting is off',async()=>{
 const f=await fixture();try{
  const settings={origin:'http://localhost:3000',outboxKey:key,secure:false};
  const call=(secret?:string)=>handleIdentity(new Request(`${settings.origin}/api/account/order-updates`,{headers:secret?{cookie:`fendor_session=${secret}`}:{}}),['account','order-updates'],{db:f.db,settings});
  assert.equal((await call()).status,401);
  const response=await call(f.customer.secret);assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{available:false,channels:[],preference:null});
  await assert.rejects(orderUpdatePreferences(f.db,key,off).save(f.customer.secret,{enabled:true,channel:'sms',phone:'+447700900123'}),/not available/);
  await assert.rejects(orderUpdatePreferences(f.db,key,{...on,channels:['sms']}).save(f.customer.secret,{enabled:true,channel:'whatsapp',phone:'+447700900123'}),/available update channel/);
 }finally{await f.db.close();}
});

test('provider adapters send the expected requests',async()=>{
 const calls:{url:string;init:RequestInit}[]=[];
 const fake=(async(url:string,init:RequestInit)=>{calls.push({url,init});return Response.json(url.includes('twilio')?{sid:'SM9'}:{message_id:'77'});}) as unknown as typeof fetch;
 const message:OutgoingOrderMessage={channel:'whatsapp',to:'+447700900123',body:'Fendora: hi',variables:{reference:'ABCD1234',status:'is out for delivery.',link:`${origin}/orders/x/delivery`}};
 const twilio=createOrderMessageSender({ORDER_MESSAGES_PROVIDER:'twilio',TWILIO_ACCOUNT_SID:'AC1',TWILIO_AUTH_TOKEN:'t',TWILIO_WHATSAPP_FROM:'+15550001',TWILIO_WHATSAPP_CONTENT_SID:'HX1'},fake);
 assert.deepEqual(await twilio(message),{provider:'twilio',messageId:'SM9'});
 const form=new URLSearchParams(String(calls[0].init.body));
 assert.equal(calls[0].url,'https://api.twilio.com/2010-04-01/Accounts/AC1/Messages.json');
 assert.equal(form.get('To'),'whatsapp:+447700900123');assert.equal(form.get('From'),'whatsapp:+15550001');assert.equal(form.get('ContentSid'),'HX1');
 assert.deepEqual(JSON.parse(form.get('ContentVariables')!),{1:'ABCD1234',2:'is out for delivery.',3:`${origin}/orders/x/delivery`});
 await assert.rejects(twilio({...message,channel:'sms'}),/CHANNEL_UNAVAILABLE/);
 const termii=createOrderMessageSender({ORDER_MESSAGES_PROVIDER:'termii',TERMII_API_KEY:'k',TERMII_SENDER_ID:'Fendora'},fake);
 assert.deepEqual(await termii({...message,channel:'sms'}),{provider:'termii',messageId:'77'});
 const body=JSON.parse(String(calls[1].init.body));
 assert.equal(calls[1].url,'https://v3.api.termii.com/api/sms/send');
 assert.deepEqual({to:body.to,from:body.from,sms:body.sms,channel:body.channel},{to:'447700900123',from:'Fendora',sms:'Fendora: hi',channel:'dnd'});
 const broken=createOrderMessageSender({ORDER_MESSAGES_PROVIDER:'termii',TERMII_API_KEY:'k',TERMII_SENDER_ID:'Fendora'},(async()=>new Response('no',{status:401})) as unknown as typeof fetch);
 await assert.rejects(broken({...message,channel:'sms'}),/TERMII_401/);
});

