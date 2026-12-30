import type {Database} from './database.ts';
import {body} from './http-input.ts';
import {fields} from './operations-common.ts';
import {identity,fail} from './identity.ts';
import {actor,uuid} from './catalogue.ts';
import {uploads} from './uploads.ts';
import {fulfilment} from './fulfilment.ts';
import {remedies} from './remedies.ts';
import {support} from './support.ts';
import {vendorProfile} from './vendor-profile.ts';
import {vendorStoreStatus} from './vendor-store-status.ts';
import {unseal} from './security.ts';
import {adminActivity} from './activity.ts';
import {orderMessagesConfig,orderUpdatePreferences} from './order-messages.ts';
// One cheap fingerprint of everything a signed-in user can see change; pages refetch when it moves.
const LIVE_VERSION_SQL=`SELECT md5(concat_ws('|',
 (SELECT count(*)||':'||count(read_at)||':'||coalesce(max(created_at)::text,'') FROM notifications WHERE user_id=$1),
 (SELECT coalesce(string_agg(o.id||o.state||o.version||coalesce(o.quote_id::text,'')||coalesce(o.accepted_quote_id::text,'')||o.payment_verified||coalesce(d.tracking_reference,'')||coalesce(d.attempts,0)||coalesce(d.proof_id::text,''),',' ORDER BY o.id),'') FROM order_requests o LEFT JOIN order_deliveries d ON d.order_id=o.id WHERE o.customer_id=$1 OR o.vendor_id=$1),
 (SELECT coalesce(string_agg(id||status||version,',' ORDER BY id),'') FROM products WHERE vendor_user_id=$1),
 (SELECT coalesce(max(status),'') FROM vendor_applications WHERE user_id=$1),
 (SELECT coalesce(string_agg(id||status,',' ORDER BY id),'') FROM payment_attempts WHERE customer_id=$1),
 (SELECT count(m.*)||':'||coalesce(string_agg(DISTINCT c.status||c.version,','),'') FROM support_cases c LEFT JOIN support_messages m ON m.case_id=c.id AND NOT m.internal WHERE c.customer_id=$1),
 (SELECT count(*)||':'||coalesce(max(m.created_at)::text,'') FROM chat_conversations c JOIN chat_messages m ON m.conversation_id=c.id AND m.author_id<>$1 WHERE c.customer_id=$1 OR c.vendor_id=$1),
 CASE WHEN $2::boolean THEN concat_ws(';',
  (SELECT count(*)||':'||coalesce(sum(version),0) FROM order_requests),
  (SELECT count(*)||':'||coalesce(max(created_at)::text,'') FROM order_events),
  (SELECT coalesce(string_agg(status||n,','),'') FROM (SELECT status,count(*) n FROM vendor_applications GROUP BY status ORDER BY status) a),
  (SELECT count(*)||':'||coalesce(max(updated_at)::text,'') FROM products),
  (SELECT coalesce(string_agg(status||n,','),'') FROM (SELECT status,count(*) n FROM uploads GROUP BY status ORDER BY status) u),
  (SELECT count(*) FROM support_messages),
  (SELECT coalesce(string_agg(status||version,',' ORDER BY id),'') FROM support_cases),
  (SELECT coalesce(string_agg(status||n,','),'') FROM (SELECT status,count(*) n FROM payment_attempts GROUP BY status ORDER BY status) p),
  (SELECT count(*) FROM users)) END)) AS v`;
// Public product images and store logos/banners are the same for everyone, so
// browsers and the Worker's edge cache (cloudflare/worker.ts) may keep them for
// an hour instead of decrypting them again on every view.  Private uploads
// (delivery proofs, verification documents, unapproved images) stay no-store.
export const PUBLIC_MEDIA_CACHE='public, max-age=3600, s-maxage=3600';
export async function operationsResponse(req:Request,path:string[],db:Database,secret:string|undefined,headers:Headers,settings:{outboxKey:string;origin:string}):Promise<Response|null> {
 const key=path.join('/'),admin=path[0]==='admin',files=uploads(db,settings.outboxKey,settings.origin),ship=fulfilment(db,settings.outboxKey),help=support(db,settings.outboxKey,settings.origin);
 const result=(value:unknown,status=200)=>Response.json(value,{status,headers});
 const query=new URL(req.url).searchParams;
 if(req.method==='GET') {
  if(key==='admin/standard-prices'){await actor(db,secret,'admin');return result({packaging:(await db.query('SELECT id,name,price_kobo::text AS "priceKobo" FROM packaging_options WHERE active ORDER BY name')).rows,zones:(await db.query('SELECT id,name,city,state,fee_kobo::text AS "priceKobo" FROM delivery_zones WHERE active ORDER BY state,city,name')).rows});}
  if(path[0]==='media'&&path.length===2){const {bytes,isPublic}=await files.media(secret,path[1]);return new Response(new Uint8Array(bytes),{headers:{'Content-Type':'image/webp','X-Content-Type-Options':'nosniff','Cache-Control':isPublic?PUBLIC_MEDIA_CACHE:'private, no-store','Content-Security-Policy':"default-src 'none'",'Content-Disposition':'inline'}});}
  if(key==='account/order-updates')return result(await orderUpdatePreferences(db,settings.outboxKey).read(secret));
  if(key==='delivery-zones')return result({zones:await ship.zones()});
  if(key==='packaging-options')return result({options:(await db.query('SELECT id,name,price_kobo::text AS "priceKobo" FROM packaging_options WHERE active ORDER BY price_kobo,id')).rows});
  if(key==='vendor/profile')return result(await vendorProfile(db,settings.outboxKey,settings.origin).read(secret));
  if(key==='vendor/store-status')return result(await vendorStoreStatus(db).read(secret));
  if(path[0]==='admin'&&path[1]==='vendor-profiles'&&path.length===3){await actor(db,secret,'admin');const row=(await db.query<{private_details:string}>('SELECT * FROM vendor_profiles WHERE user_id=$1',[uuid(path[2])])).rows[0];if(!row)fail(404,'NOT_FOUND','Profile not found.');const {private_details,...rest}=row;return result({...rest,...unseal(private_details,settings.outboxKey) as Record<string,unknown>});}
  if(key==='live'){const u=await identity(db,settings).me(secret);const isAdmin=u.roles.includes('admin')&&query.get('scope')!=='self';const row=(await db.query<{v:string}>(LIVE_VERSION_SQL,[u.id,isAdmin])).rows[0];return result({version:row?.v??''});}
  if(key==='notifications'){const u=await identity(db,settings).me(secret);const after=query.get('after');if(after)uuid(after);const rows=(await db.query('SELECT id,title,message,read_at,created_at FROM notifications WHERE user_id=$1 AND ($2::uuid IS NULL OR id>$2) ORDER BY id LIMIT 51',[u.id,after])).rows;return result({notifications:rows.slice(0,50),nextCursor:rows.length>50?rows[49].id:null});}
  if(key==='admin/uploads'){await actor(db,secret,'admin');const after=query.get('after');if(after)uuid(after);return result({uploads:(await db.query("SELECT id,owner_id,purpose,status,created_at FROM uploads WHERE status='pending' AND ($1::uuid IS NULL OR id>$1) ORDER BY id LIMIT 100",[after])).rows});}
  if(key==='admin/operations'){await actor(db,secret,'admin');return result({orders:(await db.query('SELECT state,count(*)::int AS count FROM order_requests GROUP BY state')).rows,
   overdue:(await db.query("SELECT id,version,availability_deadline FROM order_requests WHERE state='checking_availability' AND availability_deadline<now() ORDER BY availability_deadline LIMIT 100")).rows,
   finance:(await db.query('SELECT id,state,version FROM order_requests WHERE financial_hold ORDER BY id LIMIT 100')).rows,
   paymentExceptions:(await db.query(`SELECT pa.id,pa.order_id,pa.provider,pa.reference,pa.status,pa.failure_reason,pa.expires_at,pa.last_checked_at,pa.updated_at
    FROM payment_attempts pa WHERE pa.status IN ('failed','cancelled') OR (pa.status IN ('initializing','pending') AND pa.expires_at<=now())
    ORDER BY pa.updated_at DESC LIMIT 100`)).rows,
   webhookFailures:(await db.query("SELECT id,provider,event_type,reference,attempts,last_error,next_attempt_at,received_at FROM payment_webhook_events WHERE status='failed' ORDER BY received_at LIMIT 100")).rows,
   refunds:(await db.query(`SELECT r.id,p.order_id,p.provider,r.bank_reference,r.amount_kobo::text,r.created_at
    FROM payment_refunds r JOIN payment_records p ON p.id=r.payment_id ORDER BY r.created_at DESC LIMIT 100`)).rows,
   remedies:(await db.query("SELECT id,order_id,status,kind FROM order_remedies WHERE status IN ('requested','approved') ORDER BY created_at LIMIT 100")).rows,
   workers:(await db.query("SELECT name,last_started,last_succeeded,last_failed,lease_until FROM worker_health WHERE name='operations'")).rows,
   mail:{...(await db.query("SELECT count(*) FILTER(WHERE sent_at IS NULL AND next_attempt_at<>'infinity'::timestamptz)::int AS pending,count(*) FILTER(WHERE sent_at IS NULL AND attempts>=5 AND next_attempt_at<>'infinity'::timestamptz)::int AS failed,count(*) FILTER(WHERE sent_at IS NULL AND next_attempt_at='infinity'::timestamptz)::int AS suppressed,count(*) FILTER(WHERE provider=$1 AND sent_at>=date_trunc('day',now()))::int AS \"sentToday\",count(*) FILTER(WHERE sent_at IS NOT NULL AND provider_status IN ('failed','complained'))::int AS \"providerFailures\" FROM email_outbox",[(process.env.EMAIL_PROVIDER??'smtp').toLowerCase()])).rows[0],provider:(process.env.EMAIL_PROVIDER??'smtp').toLowerCase(),dailyLimit:Number(process.env.EMAIL_DAILY_LIMIT??((process.env.EMAIL_PROVIDER??'smtp').toLowerCase()==='brevo'?300:0))}});}
  if(key==='admin/order-messages'){await actor(db,secret,'admin');const texts=orderMessagesConfig();if(!texts.channels.length)return result({provider:texts.provider,channels:[],dailyLimit:texts.dailyLimit});
   return result({provider:texts.provider,channels:texts.channels,dailyLimit:texts.dailyLimit,...(await db.query("SELECT count(*) FILTER(WHERE sent_at IS NULL AND next_attempt_at<>'infinity'::timestamptz AND attempts<5)::int AS pending,count(*) FILTER(WHERE sent_at IS NULL AND attempts>=5)::int AS failed,count(*) FILTER(WHERE sent_at>=date_trunc('day',now()))::int AS \"sentToday\" FROM order_message_outbox")).rows[0],subscribers:Number((await db.query<{n:number}>('SELECT count(*)::int AS n FROM order_update_preferences WHERE enabled')).rows[0]?.n??0)});}
  if(key==='admin/activity'){await actor(db,secret,'admin');return result(await adminActivity(db));}
  if(key==='admin/audit'){await actor(db,secret,'admin');const after=query.get('after');if(after)uuid(after);return result({events:(await db.query('SELECT * FROM operation_audit WHERE ($1::uuid IS NULL OR id>$1) ORDER BY id LIMIT 100',[after])).rows});}
  if(key==='admin/mail-failures'){await actor(db,secret,'admin');return result({failures:(await db.query("SELECT id,attempts,created_at,next_attempt_at,provider,provider_status,last_error_code,(sent_at IS NULL AND payload<>'') AS retryable FROM email_outbox WHERE (sent_at IS NULL AND attempts>=5 AND next_attempt_at<>'infinity'::timestamptz) OR provider_status IN ('failed','complained') ORDER BY created_at LIMIT 100")).rows});}
  if(path[0]==='support' || (admin&&path[1]==='support')){const rest=path.slice(admin?2:1);if(!rest.length)return result(await help.list(secret,admin,query.get('after')??undefined));if(rest.length===1)return result(await help.read(secret,rest[0],admin,query.get('after')??undefined));}
 }
 const scoped=path[0]==='orders'?'customer':path[1]==='orders'&&['vendor','admin'].includes(path[0])?path[0] as 'vendor'|'admin':null;
 if(scoped){const rest=path.slice(scoped==='customer'?1:2);if(rest.length===2) {
  if(req.method==='GET'&&rest[1]==='delivery')return result(await ship.read(secret,rest[0],scoped));
  if(req.method==='GET'&&rest[1]==='history'){await (await import('./orders.ts')).orders(db).detail(secret,rest[0],scoped);return result({events:(await db.query(`SELECT id,from_state,to_state,event_type,order_version,created_at ${scoped==='admin'?',review_note':''} FROM order_events WHERE order_id=$1 ORDER BY order_version LIMIT 500`,[rest[0]])).rows});}
  if(req.method==='GET'&&rest[1]==='remedy'&&scoped!=='vendor'){await (await import('./orders.ts')).orders(db).detail(secret,rest[0],scoped);return result((await db.query('SELECT id,kind,status,reason,refund_limit_kobo,review_note,restock_quantity FROM order_remedies WHERE order_id=$1',[rest[0]])).rows[0]??null);}
  if(req.method==='POST') {
   if(rest[1]==='delivery'&&scoped==='customer'){const input=await body(req);fields(input,['version','zoneId','recipientName','phone','address','instructions','deliveryDate','landmark','mapLocation','deliveryMode','preferredTime','contactBeforeArrival','senderPhone','photoConsent']);return result(await ship.delivery(secret,rest[0],input));}
   const actions:Record<string,string[]>= {prepare:['version','note'],ready:['version','note'],dispatch:['version','note','assignedTo','trackingReference'],'delivery-failed':['version','note'],delivered:['version','note','proofId','proofChecked'],returned:['version','note','proofId','proofChecked']};
   if(actions[rest[1]]&&scoped!=='customer'){const input=await body(req);fields(input,actions[rest[1]]);return result(await ship.advance(secret,rest[0],input,rest[1],scoped));}
   const remedyActions:Record<string,string[]>={'request-remedy':['version','note','kind'],'review-remedy':['version','note','decision'],'close-remedy':['version','note','restockQuantity','stockChecked'],'correct-receipt':['version','note','paymentId','requestId','correctedKobo','bankChecked'],reconcile:['version','note','bankChecked']};
   if(remedyActions[rest[1]]){if(scoped!==(rest[1]==='request-remedy'?'customer':'admin'))fail(403,'FORBIDDEN','Wrong operation scope.');const input=await body(req);fields(input,remedyActions[rest[1]]);return result(await remedies(db).change(secret,rest[0],input,rest[1]));}
  }
 }}
 if(req.method==='POST') {
  if(key==='admin/packaging-options'){
   const input=await body(req);fields(input,['name','priceKobo']);
   const name=typeof input.name==='string'?input.name.trim().replace(/\s+/g,' '):'';
   if(name.length<2||name.length>80)fail(400,'INVALID_INPUT','Give the packaging option a name of 2–80 characters.');
   if(!Number.isSafeInteger(input.priceKobo)||Number(input.priceKobo)<0)fail(400,'INVALID_INPUT','Enter a non-negative price.');
   const id=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'packaging';
   return result(await db.transaction(async tx=>{const by=await actor(tx,secret,'admin');
    const row=(await tx.query<{id:string}>('INSERT INTO packaging_options(id,name,price_kobo) VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING RETURNING id',[id,name,input.priceKobo])).rows[0];
    if(!row)fail(409,'DUPLICATE','A packaging option with this name already exists.');
    await tx.query('INSERT INTO operation_audit(id,actor_id,action,note) VALUES(gen_random_uuid(),$1,$2,$3)',[by,'packaging_option_created',`${id} at ${input.priceKobo} kobo`]);return {id};}),201);
  }
  if(key==='admin/standard-prices'){
   const input=await body(req);fields(input,['kind','id','priceKobo','previousPriceKobo']);
   if(!['packaging','zone'].includes(String(input.kind))||typeof input.id!=='string'||!Number.isSafeInteger(input.priceKobo)||Number(input.priceKobo)<0)fail(400,'INVALID_INPUT','Choose a rate and non-negative integer price.');
   if(input.previousPriceKobo!==null && (typeof input.previousPriceKobo!=='string'||!/^\d+$/.test(input.previousPriceKobo)))fail(400,'INVALID_INPUT','Reload the previous price.');
   return result(await db.transaction(async tx=>{const by=await actor(tx,secret,'admin');const table=input.kind==='zone'?'delivery_zones':'packaging_options',column=input.kind==='zone'?'fee_kobo':'price_kobo';
    const rows=(await tx.query(`UPDATE ${table} SET ${column}=$2 WHERE id=$1 AND ${column} IS NOT DISTINCT FROM $3::bigint RETURNING id`,[input.id,input.priceKobo,input.previousPriceKobo])).rows;
    if(!rows.length)fail(409,'STALE_VERSION','This rate changed. Reload before saving.');
    await tx.query('INSERT INTO operation_audit(id,actor_id,action,note) VALUES(gen_random_uuid(),$1,$2,$3)',[by,'standard_price_updated',`${input.kind}:${input.id} set to ${input.priceKobo} kobo`]);return {saved:true};}));
  }
  if(key==='uploads') {
   await identity(db,settings).me(secret);
   const reader=req.body?.getReader();if(!reader)fail(400,'INVALID_IMAGE','Image required.');let size=0;const chunks:Uint8Array[]=[];
   while(true){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>5*1024*1024){void reader.cancel();fail(413,'UPLOAD_TOO_LARGE','Maximum 5 MB.');}chunks.push(part.value);}
   return result(await files.create(secret,query.get('purpose')??'',Buffer.concat(chunks)),201);
  }
  if(admin&&path[1]==='uploads'&&path.length===4&&path[3]==='review'){const input=await body(req);fields(input,['status','note']);return result(await files.review(secret,path[2],input));}
  if(key==='vendor/store-status'){const input=await body(req);fields(input,['open','version']);return result(await vendorStoreStatus(db).save(secret,input));}
  if(key==='vendor/profile'){const input=await body(req);fields(input,['version','phone','backupPhone','pickupAddress','documentId','windowStart','windowEnd']);return result(await vendorProfile(db,settings.outboxKey,settings.origin).save(secret,input));}
  if(key==='account/order-updates'){const input=await body(req);fields(input,['enabled','channel','phone','version']);return result(await orderUpdatePreferences(db,settings.outboxKey).save(secret,input));}
  if(key==='admin/delivery-zones'){const input=await body(req);fields(input,['id','name','state','city','active','version']);return result(await ship.zone(secret,input));}
  if(path[0]==='notifications'&&path.length===3&&path[2]==='read'){const u=await identity(db,settings).me(secret);const input=await body(req);fields(input,[]);const row=(await db.query('UPDATE notifications SET read_at=COALESCE(read_at,now()) WHERE id=$1 AND user_id=$2 RETURNING id',[uuid(path[1]),u.id])).rows[0];if(!row)fail(404,'NOT_FOUND','Notification not found.');return result(row);}
  if(admin&&path[1]==='mail-failures'&&path.length===4&&path[3]==='retry'){await actor(db,secret,'admin');fields(await body(req),[]);await db.query("UPDATE email_outbox SET attempts=0,next_attempt_at=now() WHERE id=$1 AND sent_at IS NULL AND next_attempt_at<>'infinity'::timestamptz",[uuid(path[2])]);return result({message:'Queued for retry.'});}
  if(key==='support'){const input=await body(req);fields(input,['requestId','subject','message','orderId']);return result(await help.create(secret,input),201);}
  if((path[0]==='support'&&path.length===2)||(admin&&path[1]==='support'&&path.length===3)){const input=await body(req);fields(input,admin?['version','message','internal','status','assignedTo']:['version','message']);return result(await help.update(secret,path[admin?2:1],input,admin));}
 }
 return null;
}
