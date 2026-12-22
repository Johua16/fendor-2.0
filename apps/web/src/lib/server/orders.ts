import { randomUUID } from 'node:crypto';
import type { Database, Sql } from './database.ts';
import { actor, uuid } from './catalogue.ts';
import { flashSaleSql, parseFlashSale, salePrice } from '../promotion-pricing.ts';
import { fail, text } from './identity.ts';
import { transition, DomainError, type Order, type OrderState } from '../../../../../server/src/order.ts';
type Scope='customer'|'vendor'|'admin';
type Stored=Record<string,unknown>&{id:string;customer_id:string;vendor_id:string;product_variant_id:string;quantity:number;state:OrderState;version:number;stock_held:boolean;reservation_expires_at:Date|null;product_snapshot:Record<string,unknown>;gift_details:Record<string,unknown>;payment_verified:boolean};
function number(value:unknown,name:string,min=0,max=2147483647):number {
  if(typeof value!=='number'||!Number.isSafeInteger(value)||value<min||value>max) fail(400,'INVALID_INPUT',`Check ${name}.`);
  return value;
}
function gifts(value:unknown) {
  if(!value||typeof value!=='object'||Array.isArray(value)) fail(400,'INVALID_INPUT','Gift details must be an object.');
  const fields:Record<string,number>={recipientName:100,occasion:100,relationship:100,giftMessage:1000,packagingPreference:200,packagingId:80};
  const result:Record<string,string>={};
  for(const [key,item] of Object.entries(value)) {
    if(!Object.hasOwn(fields,key)) fail(400,'UNKNOWN_FIELD','Unsupported gift detail.');
    result[key]=text(item,key,0,fields[key]);
  }
  return result;
}
export function orders(db:Database,options:{now?:()=>number;reservationMinutes?:number;responseMinutes?:number}={}) {
  const now=options.now??Date.now;
  function present(row:Stored,scope:Scope) {
    const base={id:row.id,productVariantId:row.product_variant_id,quantity:row.quantity,state:row.state,version:row.version,product:row.product_snapshot,
      reservationExpiresAt:row.reservation_expires_at, reservationExpired:row.stock_held && !!row.reservation_expires_at && new Date(row.reservation_expires_at).getTime()<=now(),financialHold:row.financial_hold,fundsRecorded:row.funds_recorded===true,orderConfirmed:row.payment_verified&&!['refunded','cancelled','returned'].includes(row.state)};
    // Vendors only need the item/quantity to answer availability; personalisation stays with Fendor.
    if(scope==='admin') return {...base,giftDetails:row.gift_details,quoteId:row.quote_id??null,acceptedQuoteId:row.accepted_quote_id??null,totalKobo:row.total_kobo==null?null:Number(row.total_kobo),archivedAt:row.archived_at??null,archiveNote:row.archive_note??null};
    return scope==='vendor'?base:{...base,giftDetails:row.gift_details,quoteId:row.quote_id??null,acceptedQuoteId:row.accepted_quote_id??null,totalKobo:row.total_kobo==null?null:Number(row.total_kobo)};
  }
  async function event(tx:Sql,row:Stored,by:string|null,to:string,type:string) {
    await tx.query('INSERT INTO order_events(id,order_id,actor_id,from_state,to_state,order_version,event_type) VALUES($1,$2,$3,$4,$5,$6,$7)',[randomUUID(),row.id,by,row.state,to,row.version+1,type]);
  }
  async function owned(tx:Sql,id:string,by:string,scope:Scope,lock=false):Promise<Stored> {
    const row=(await tx.query<Stored>(`SELECT *,EXISTS(SELECT 1 FROM payment_records p WHERE p.order_id=order_requests.id AND p.status<>$$discrepancy$$) AS funds_recorded FROM order_requests WHERE id=$1 ${lock?'FOR UPDATE':''}`,[id])).rows[0];
    if(!row || (scope==='customer'&&row.customer_id!==by)||(scope==='vendor'&&row.vendor_id!==by)) fail(404,'NOT_FOUND','Order request not found.');
    return row;
  }
  function responseDeadline() {
    const minutes=Number(options.responseMinutes??process.env.VENDOR_RESPONSE_MINUTES);
    return new Date(now()+(Number.isInteger(minutes)&&minutes>=1&&minutes<=1440?minutes:60)*60000);
  }
  async function expireVariant(variantId:string) {
    return db.transaction(async tx=>{
      await tx.query('SELECT id FROM product_variants WHERE id=$1 FOR UPDATE',[variantId]);
      const expired=(await tx.query<Stored>('SELECT * FROM order_requests WHERE product_variant_id=$1 AND stock_held AND reservation_expires_at<=$2 ORDER BY id FOR UPDATE',[variantId,new Date(now())])).rows;
      for(const row of expired) {
        await tx.query('UPDATE product_variants SET reserved_quantity=reserved_quantity-$2 WHERE id=$1',[variantId,row.quantity]);
        // The vendor gets a fresh response window to reconfirm. Setting the deadline to "now" made every
        // unpaid hold that lapsed raise an instant "Vendor response overdue" alert to all admins.
        await tx.query("UPDATE order_requests SET stock_held=false,state='checking_availability',reservation_expires_at=NULL,total_kobo=NULL,accepted_total_kobo=NULL,quote_id=NULL,accepted_quote_id=NULL,availability_deadline=$2,reminder_sent=false,escalated_at=NULL,version=version+1 WHERE id=$1",[row.id,responseDeadline()]);
        await event(tx,row,null,'checking_availability','reservation_expired');
      }
      return expired.length;
    });
  }
  return {
    async expireBatch() {
      const rows=(await db.query<{product_variant_id:string}>('SELECT DISTINCT product_variant_id FROM order_requests WHERE stock_held AND reservation_expires_at<=$1 LIMIT 100',[new Date(now())])).rows;
      let count=0; for(const row of rows) count+=await expireVariant(row.product_variant_id);return count;
    },
    async create(secret:string|undefined,input:Record<string,unknown>) {
      const variant=uuid(input.productVariantId),key=uuid(input.clientRequestId),quantity=number(input.quantity,'quantity',1,1000);
      return db.transaction(async tx=>{
        const by=await actor(tx,secret,'customer');
        await tx.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[by]);
        const old=(await tx.query<Stored>('SELECT * FROM order_requests WHERE customer_id=$1 AND client_request_id=$2',[by,key])).rows[0];
        if(old) {if(old.product_variant_id!==variant||old.quantity!==quantity) fail(409,'IDEMPOTENCY_CONFLICT','This request ID was already used for different items.');return present(old,'customer');}
        const product=(await tx.query<Record<string,unknown>&{vendor_user_id:string;title:string;price_kobo:string;sku:string;image_path:string;status:string}>(`SELECT p.vendor_user_id,p.title,p.status,p.version,p.image_path,v.sku,v.price_kobo,${flashSaleSql('$2::timestamptz')} AS flash_sale FROM product_variants v JOIN products p ON p.id=v.product_id
          WHERE v.id=$1 AND p.status='approved' AND EXISTS(SELECT 1 FROM vendor_applications a WHERE a.user_id=p.vendor_user_id AND a.status='approved')
          AND EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=p.vendor_user_id AND r.role='vendor') FOR SHARE OF p,v`,[variant,new Date(now())])).rows[0];
        if(!product) fail(404,'NOT_FOUND','Product is not available to request.');
        // Founder decision 2026-12-15: vendors are open unless they switch to closed in Settings (no more dated selling windows).
        const status=(await tx.query<{accepting_orders:boolean}>('SELECT accepting_orders FROM vendor_store_status WHERE user_id=$1',[product.vendor_user_id])).rows[0];
        if(status&&!status.accepting_orders) fail(409,'VENDOR_CLOSED','This vendor is not taking orders right now. Use “Ask the vendor” to find out when they reopen.');
        const responseMinutes=Number(options.responseMinutes);
        if(!Number.isInteger(responseMinutes)||responseMinutes<1||responseMinutes>1440)fail(503,'RESPONSE_POLICY_REQUIRED','Configure vendor response policy.');
        const deadline=new Date(now()+responseMinutes*60000);
        const id=randomUUID();
        // A live flash sale sets the unit price for this request; later quotes use this snapshot even
        // if the sale ends, so the customer pays the price they were shown.
        const listPrice=Number(product.price_kobo),flash=parseFlashSale(product.flash_sale);
        const snapshot={title:product.title,imagePath:product.image_path,unitPriceKobo:flash?salePrice(listPrice,flash.percentOff):listPrice,currency:'NGN',productVersion:product.version,
          ...(flash?{listPriceKobo:listPrice,flashSale:{id:flash.id,title:flash.title,percentOff:flash.percentOff,fundedBy:flash.fundedBy}}:{})};
        await tx.query("INSERT INTO order_requests(id,customer_id,vendor_id,product_variant_id,quantity,state,client_request_id,product_snapshot) VALUES($1,$2,$3,$4,$5,'checking_availability',$6,$7)",[id,by,product.vendor_user_id,variant,quantity,key,JSON.stringify(snapshot)]);
        await tx.query('UPDATE order_requests SET availability_deadline=$2 WHERE id=$1',[id,deadline]);
        await tx.query("INSERT INTO order_events(id,order_id,actor_id,from_state,to_state,order_version,event_type) VALUES($1,$2,$3,'draft','checking_availability',0,'request_created')",[randomUUID(),id,by]);
        return present(await owned(tx,id,by,'customer'),'customer');
      });
    },
    async detail(secret:string|undefined,id:string,scope:Scope) {
      uuid(id);return db.transaction(async tx=>present(await owned(tx,id,await actor(tx,secret,scope),scope),scope));
    },
    async list(secret:string|undefined,scope:Scope,query:URLSearchParams) {
      if([...query.keys()].some(k=>!['after','limit',...(scope==='admin'?['archived']:[])].includes(k)||query.getAll(k).length!==1)) fail(400,'INVALID_INPUT','Invalid query.');
      const archived=query.get('archived');if(archived!==null&&!['0','1'].includes(archived)) fail(400,'INVALID_INPUT','Invalid archived filter.');
      // Admins see active orders by default; ?archived=1 lists the ones hidden with "Archive".
      const archiveFilter=scope==='admin'?(archived==='1'?' AND archived_at IS NOT NULL':' AND archived_at IS NULL'):'';
      const after=query.get('after');if(after) uuid(after);
      const raw=query.get('limit')??'20';if(!/^\d+$/.test(raw)) fail(400,'INVALID_INPUT','Invalid limit.');
      const limit=number(Number(raw),'limit',1,50);
      return db.transaction(async tx=>{
        const by=await actor(tx,secret,scope);
        const rows=(await tx.query<Stored>(`SELECT *,EXISTS(SELECT 1 FROM payment_records p WHERE p.order_id=order_requests.id AND p.status<>$$discrepancy$$) AS funds_recorded FROM order_requests WHERE ($1::uuid IS NULL OR id>$1)${archiveFilter} ${scope==='admin'?'':`AND ${scope==='customer'?'customer_id':'vendor_id'}=$3`} ORDER BY id LIMIT $2`,scope==='admin'?[after,limit+1]:[after,limit+1,by])).rows;
        return {orders:rows.slice(0,limit).map(row=>present(row,scope)),nextCursor:rows.length>limit?rows[limit-1].id:null};
      });
    },
    // Archive hides an order from the admin Orders list only. Nothing is deleted: payments, refunds,
    // ledger and delivery records stay, and the customer and vendor still see the order.
    async archive(secret:string|undefined,id:string,input:Record<string,unknown>,action:'archive'|'unarchive') {
      uuid(id);if(Object.keys(input).some(k=>k!=='note')) fail(400,'UNKNOWN_FIELD','Unexpected request fields.');
      const note=text(input.note,'note',10,500);
      return db.transaction(async tx=>{
        const by=await actor(tx,secret,'admin');
        const row=await owned(tx,id,by,'admin',true);
        if(action==='archive'&&row.archived_at) fail(409,'ALREADY_ARCHIVED','This order is already archived.');
        if(action==='unarchive'&&!row.archived_at) fail(409,'NOT_ARCHIVED','This order is not archived.');
        if(action==='archive') await tx.query('UPDATE order_requests SET archived_at=now(),archived_by=$2,archive_note=$3 WHERE id=$1',[id,by,note]);
        else await tx.query('UPDATE order_requests SET archived_at=NULL,archived_by=NULL,archive_note=NULL WHERE id=$1',[id]);
        await tx.query('INSERT INTO operation_audit(id,actor_id,subject_id,action,note) VALUES($1,$2,$3,$4,$5)',[randomUUID(),by,id,action==='archive'?'order_archived':'order_unarchived',note]);
        const saved=await owned(tx,id,by,'admin');
        return {...present(saved,'admin'),archivedAt:(saved.archived_at as Date|null)??null,archiveNote:(saved.archive_note as string|null)??null};
      });
    },
    async change(secret:string|undefined,id:string,input:Record<string,unknown>,action:'personalise'|'cancel'|'reserve'|'decline') {
      uuid(id);const version=number(input.version,'version'),scope=action==='reserve'||action==='decline'?'vendor':'customer';
      const details=action==='personalise'?gifts(input.giftDetails):undefined;
      // Authorise before performing lazy expiry; unauthorised requests cannot trigger changes.
      const initial=await db.transaction(async tx=>owned(tx,id,await actor(tx,secret,scope),scope));
      await expireVariant(initial.product_variant_id);
      return db.transaction(async tx=>{
        const by=await actor(tx,secret,scope);
        if(action==='reserve') {
          const product=(await tx.query<{status:string;version:number}>('SELECT p.status,p.version FROM products p JOIN product_variants v ON v.product_id=p.id WHERE v.id=$1 FOR SHARE OF p',[initial.product_variant_id])).rows[0];
          if(product && product.version!==initial.product_snapshot.productVersion) fail(409,'PRODUCT_CHANGED','Product changed. Ask the customer to create a new request.');
          if(product?.status!=='approved') fail(409,'PRODUCT_UNAVAILABLE','Fendor must approve this listing before reserving it.');
        }
        const stock=(await tx.query<{stock_quantity:number;reserved_quantity:number}>('SELECT stock_quantity,reserved_quantity FROM product_variants WHERE id=$1 FOR UPDATE',[initial.product_variant_id])).rows[0];
        const row=await owned(tx,id,by,scope,true);
        if((await tx.query('SELECT id FROM payment_records WHERE order_id=$1 AND status<>$$discrepancy$$ LIMIT 1',[id])).rows.length) fail(409,'PAYMENT_REVIEW_REQUIRED','Fendor must review recorded funds before changing this request.');
        // Reconfirmation may itself expire the hold and increment the version once.
        // Accept only that exact transition; unrelated concurrent edits still conflict.
        const reconfirmingOwnExpiry=action==='reserve' && initial.version===version && initial.stock_held && !!initial.reservation_expires_at && new Date(initial.reservation_expires_at).getTime()<=now() && row.version===version+1 && row.state==='checking_availability' && !row.stock_held;
        if(row.version!==version && !reconfirmingOwnExpiry) fail(409,'STALE_VERSION','Request changed. Reload before continuing.');
        if(details) {
          if(!['checking_availability','reserved'].includes(row.state)) fail(409,'INVALID_STATE','Personalisation cannot be changed now.');
          await tx.query('UPDATE order_requests SET gift_details=$2,version=version+1,total_kobo=NULL,accepted_total_kobo=NULL,quote_id=NULL,accepted_quote_id=NULL WHERE id=$1',[id,JSON.stringify(details)]);
          await event(tx,row,by,row.state,'personalisation_saved');
        } else {
          if(action==='reserve' && row.state!=='checking_availability') fail(409,'INVALID_STATE','Availability can only be confirmed for pending requests.');
          const minutes=options.reservationMinutes;
          if(action==='reserve' && (!Number.isInteger(minutes)||!minutes||minutes<1||minutes>1440)) fail(503,'RESERVATION_POLICY_REQUIRED','Fendor must configure its reservation duration.');
          const expiresAt=now()+(minutes??0)*60000;
          const domain:Order={id:row.id,customerId:row.customer_id,vendorId:row.vendor_id,productVariantId:row.product_variant_id,quantity:row.quantity,state:row.state,version:row.version,paymentVerified:row.payment_verified};
          let next:Order;
          try {next=transition(domain,{id:by,role:scope},action==='reserve'?{type:'reserve',expiresAt}:{type:action as 'cancel'|'decline'},now());}
          catch(error) {if(error instanceof DomainError) fail(409,error.code,error.message);throw error;}
          if(action==='reserve') {
            if(stock.stock_quantity-stock.reserved_quantity<row.quantity) fail(409,'INSUFFICIENT_STOCK','Not enough unreserved stock for this request.');
            await tx.query('UPDATE product_variants SET reserved_quantity=reserved_quantity+$2 WHERE id=$1',[row.product_variant_id,row.quantity]);
          } else if(row.stock_held) await tx.query('UPDATE product_variants SET reserved_quantity=reserved_quantity-$2 WHERE id=$1',[row.product_variant_id,row.quantity]);
          await tx.query('UPDATE order_requests SET state=$2,version=version+1,stock_held=$3,reservation_expires_at=$4,total_kobo=NULL,accepted_total_kobo=NULL,quote_id=NULL,accepted_quote_id=NULL WHERE id=$1',[id,next.state,action==='reserve',action==='reserve'?new Date(expiresAt):null]);
          await event(tx,row,by,next.state,action);
        }
        return present(await owned(tx,id,by,scope),scope);
      });
    }
  };
}
