import { refunds } from './refunds.ts';
import { checkout } from './checkout.ts';
import type { Database } from './database.ts';
import { orders } from './orders.ts';
import { body } from './http-input.ts';
import { fail } from './identity.ts';
import { onlinePayments } from './online-payments.ts';
import { logistics } from './logistics.ts';
import { livePricesEnabled, logisticsCompare } from './logistics-compare.ts';
import { checkoutGateEnabled } from './logistics-checkout.ts';
export async function orderResponse(req:Request,path:string[],db:Database,secret:string|undefined,headers:Headers):Promise<Response|null> {
  const scope=path[0]==='orders'?'customer':path[1]==='orders' && ['vendor','admin'].includes(path[0])?path[0] as 'vendor'|'admin':null;
  if(!scope) return null;
  const rest=path.slice(scope==='customer'?1:2),service=orders(db,{reservationMinutes:Number(process.env.RESERVATION_MINUTES),responseMinutes:Number(process.env.VENDOR_RESPONSE_MINUTES)});
  const payments=checkout(db,Date.now,{reviewMode:false});
  const online=onlinePayments(db,process.env.APP_ORIGIN!);
  if(req.method==='GET') {
    if(rest.length===2 && rest[1]==='checkout' && scope!=='vendor') return Response.json({...await payments.summary(secret,rest[0],scope==='admin'),paymentProviders:scope==='customer'?await online.providers(secret):[]},{headers});
    if(rest.length===2 && rest[1]==='delivery-price' && scope==='customer') {
      // Shown while the customer fills in the address. Fendora's own cost is never returned.
      if(!livePricesEnabled()||checkoutGateEnabled()) return Response.json({feeKobo:null,live:false},{headers});
      const q=new URL(req.url).searchParams,zoneId=q.get('zoneId')??'',price=await logisticsCompare(db,process.env.OUTBOX_KEY??'').customerPrice(secret,rest[0],{zoneId,mode:q.get('mode')??undefined});
      const area=price?null:(await db.query<{fee_kobo:string|null}>('SELECT fee_kobo FROM delivery_zones WHERE id=$1 AND active',[zoneId])).rows[0]?.fee_kobo;
      return Response.json({feeKobo:price?.feeKobo??(area==null?null:Number(area)),live:!!price},{headers});
    }
    if(rest.length===0) return Response.json(await service.list(secret,scope,new URL(req.url).searchParams),{headers});
    if(rest.length===1) return Response.json({order:await service.detail(secret,rest[0],scope)},{headers});
  } else if(req.method==='POST') {
    if(scope==='admin' && rest.length===2 && ['archive','unarchive'].includes(rest[1])) return Response.json({order:await service.archive(secret,rest[0],await body(req),rest[1] as 'archive'|'unarchive')},{headers});
    if(scope==='admin' && rest.length===2 && ['record-refund','close-refunded'].includes(rest[1])) {
      const input=await body(req);
      const allowed=rest[1]==='record-refund'?['version','paymentId','bankReference','amountKobo','note','bankRefundChecked','payoutAcknowledged']:['version','note'];
      if(Object.keys(input).some(k=>!allowed.includes(k))) fail(400,'UNKNOWN_FIELD','Unexpected request fields.');
      return Response.json(await refunds(db).change(secret,rest[0],input,rest[1] as 'record-refund'|'close-refunded'),{headers});
    }
    const paymentAction=rest[1];
    if(rest.length===2 && scope==='customer'&&paymentAction==='pay') {const input=await body(req);if(Object.keys(input).some(k=>k!=='provider'))fail(400,'UNKNOWN_FIELD','Unexpected request fields.');return Response.json(await online.start(secret,rest[0],String(input.provider) as never),{headers});}
    if(rest.length===2 && scope==='customer' && paymentAction==='auto-quote') {
      const input=await body(req);if(Object.keys(input).some(k=>!['version','packagingId','promoCode'].includes(k)))fail(400,'UNKNOWN_FIELD','Unexpected request fields.');
      // Checkout gate: make sure Fendora has a shipment to quote before the total is calculated.
      if(checkoutGateEnabled()) await logistics(db,process.env.OUTBOX_KEY??'').ensureCheckoutShipment(secret,rest[0]);
      const live=livePricesEnabled()&&!checkoutGateEnabled()?await logisticsCompare(db,process.env.OUTBOX_KEY??'').customerPrice(secret,rest[0]):null;
      return Response.json(await payments.change(secret,rest[0],input,'auto-quote',live),{headers});
    }
    if(rest.length===2 && (scope==='admin'?['quote','record-payment','reject-payment','verify-payment','simulate-payment'].includes(paymentAction):scope==='customer'&&paymentAction==='accept-quote')) {
      const input=await body(req);
      const allowed:Record<string,string[]>={quote:['version','packagingKobo','deliveryKobo','fulfilmentChecked','fulfilmentPlan'],'record-payment':['version','bankReference','receivedKobo','receiptNote'],'verify-payment':['version','paymentId','bankReceiptChecked'],'reject-payment':['version','paymentId','reviewNote'],'simulate-payment':['version','reviewModeAcknowledged'],'accept-quote':['version','quoteId','totalKobo']};
      if(Object.keys(input).some(k=>!allowed[paymentAction].includes(k))) fail(400,'UNKNOWN_FIELD','Unexpected request fields.');
      return Response.json(await payments.change(secret,rest[0],input,paymentAction as 'quote'|'record-payment'|'reject-payment'|'verify-payment'|'simulate-payment'|'accept-quote'),{headers});
    }
    const create=scope==='customer' && rest.length===0;
    const action=rest[1];
    if(!create && !(rest.length===2 && (scope==='customer'?['personalise','cancel'].includes(action):scope==='vendor'?['reserve','decline'].includes(action):false))) fail(404,'NOT_FOUND','Endpoint not found.');
    const input=await body(req);
    const fields=create?['clientRequestId','productVariantId','quantity']:action==='personalise'?['version','giftDetails']:['version'];
    if(Object.keys(input).some(k=>!fields.includes(k))) fail(400,'UNKNOWN_FIELD','Unexpected request fields.');
    const order=create?await service.create(secret,input):await service.change(secret,rest[0],input,action as 'personalise'|'cancel'|'reserve'|'decline');
    return Response.json({order},{status:create?201:200,headers});
  }
  fail(404,'NOT_FOUND','Endpoint not found.');
}
