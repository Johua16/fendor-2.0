import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { testDatabase } from './database.ts';
import { migrate } from '../src/lib/server/migrations.ts';
import { handleIdentity } from '../src/lib/server/http-identity.ts';
import { buckets, vendorSales } from '../src/lib/server/vendor-sales.ts';
import { digest, token } from '../src/lib/server/security.ts';
import type { Database } from '../src/lib/server/database.ts';

async function account(db:Database,role:string) {
  const id=randomUUID(),secret=token();
  await db.query("INSERT INTO users(id,email,password_hash,email_verified_at) VALUES($1,$2,'fixture',now())",[id,`${id}@example.com`]);
  await db.query('INSERT INTO user_roles(user_id,role) VALUES($1,$2)',[id,role]);
  await db.query("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')",[digest(secret),id]);
  if(role==='vendor') await db.query("INSERT INTO vendor_applications(id,user_id,business_name,status) VALUES($1,$2,'Gifts','approved')",[randomUUID(),id]);
  return {id,secret};
}
async function product(db:Database,vendor:string,title:string,priceKobo:number) {
  const productId=randomUUID(),variantId=randomUUID();
  await db.query("INSERT INTO products(id,vendor_user_id,title,status) VALUES($1,$2,$3,'approved')",[productId,vendor,title]);
  await db.query("INSERT INTO product_variants(id,product_id,vendor_user_id,sku,price_kobo,stock_quantity) VALUES($1,$2,$3,$4,$5,50)",[variantId,productId,vendor,randomUUID().slice(0,8),priceKobo]);
  return {variantId,title,priceKobo};
}
async function order(db:Database,customer:string,vendor:string,p:{variantId:string;title:string;priceKobo:number},o:{state:string;quantity?:number;daysAgo:number;paid?:boolean;hold?:boolean}) {
  const id=randomUUID(),quantity=o.quantity??1,total=p.priceKobo*quantity+500000;
  await db.query(`INSERT INTO order_requests(id,customer_id,vendor_id,product_variant_id,quantity,state,product_snapshot,total_kobo,accepted_total_kobo,payment_verified,financial_hold,created_at,gift_details)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,now()-($12||' days')::interval,$13)`,
    [id,customer,vendor,p.variantId,quantity,o.state,JSON.stringify({title:p.title,imagePath:null,unitPriceKobo:p.priceKobo,currency:'NGN',productVersion:0}),o.paid?total:null,o.paid?total:null,!!o.paid,!!o.hold,String(o.daysAgo),JSON.stringify({recipientName:'Private Recipient'})]);
  if(o.state==='delivered') await db.query("INSERT INTO order_events(id,order_id,actor_id,from_state,to_state,order_version) VALUES($1,$2,NULL,'out_for_delivery','delivered',1)",[randomUUID(),id]);
  return id;
}

test('vendor sales dashboard totals paid product value, ranks products and reports payout status without customer details',async()=>{
  const db=await testDatabase();await migrate(db,resolve('../../server/db'));
  try {
    const vendor=await account(db,'vendor'),other=await account(db,'vendor'),customer=await account(db,'customer');
    const cake=await product(db,vendor.id,'Red velvet cake',2500000),flowers=await product(db,vendor.id,'Rose bouquet',1500000),theirs=await product(db,other.id,'Other vendor hamper',9900000);
    await order(db,customer.id,vendor.id,cake,{state:'delivered',paid:true,quantity:2,daysAgo:3});      // 50,000 delivered
    await order(db,customer.id,vendor.id,flowers,{state:'preparing',paid:true,daysAgo:1});               // 15,000 in fulfilment
    await order(db,customer.id,vendor.id,flowers,{state:'delivered',paid:true,daysAgo:5,hold:true});     // 15,000 on hold
    await order(db,customer.id,vendor.id,cake,{state:'awaiting_payment',daysAgo:2});                     // open request, not a sale
    await order(db,customer.id,vendor.id,cake,{state:'cancelled',daysAgo:2});
    await order(db,customer.id,vendor.id,cake,{state:'refunded',paid:true,daysAgo:4});                   // reversed, not a sale
    await order(db,customer.id,vendor.id,flowers,{state:'delivered',paid:true,daysAgo:45});              // previous 30-day period
    await order(db,customer.id,other.id,theirs,{state:'delivered',paid:true,daysAgo:1});                 // another vendor's sale

    const api=vendorSales(db);
    const month=await api.summary(vendor.secret,new URLSearchParams('period=30d'));
    assert.equal(month.totals.salesKobo,8000000);
    assert.equal(month.totals.previousSalesKobo,1500000);
    assert.equal(month.totals.paidOrders,3);
    assert.equal(month.totals.unitsSold,4);
    assert.equal(month.totals.deliveredOrders,2);
    assert.equal(month.totals.openRequests,1);
    assert.equal(month.totals.cancelledOrders,1);
    assert.equal(month.totals.reversedOrders,1);
    assert.equal(month.totals.requests,6);
    assert.equal(month.series.length,30);
    assert.equal(month.series.reduce((s,b)=>s+b.salesKobo,0),8000000);
    assert.deepEqual(month.topProducts.map(p=>[p.title,p.units,p.salesKobo]),[['Red velvet cake',2,5000000],['Rose bouquet',2,3000000]]);
    // Payouts cover every paid order regardless of the chart window.
    assert.equal(month.payouts.eligibleKobo,5000000+1500000);
    assert.equal(month.payouts.inProgressKobo,1500000);
    assert.equal(month.payouts.onHoldKobo,1500000);
    assert.equal(month.payouts.orders.length,4);
    assert.ok(month.payouts.orders.find(o=>o.status==='eligible')?.deliveredAt);
    const raw=JSON.stringify(month);
    for(const secret of ['Private Recipient','Other vendor hamper',customer.id,'@example.com']) assert.ok(!raw.includes(secret),`leaked ${secret}`);

    const all=await api.summary(vendor.secret,new URLSearchParams('period=all'));
    assert.equal(all.totals.salesKobo,9500000);
    assert.equal(all.totals.previousSalesKobo,null);

    const week=await api.summary(vendor.secret,new URLSearchParams('period=7d'));
    assert.equal(week.series.length,7);
    assert.equal(week.totals.salesKobo,8000000);

    // HTTP: vendors only, GET only, strict query.
    const call=(secret:string|null,query='period=30d',method='GET')=>handleIdentity(new Request(`http://localhost/api/vendor/sales?${query}`,{method,headers:{...(secret?{cookie:`fendor_session=${secret}`}:{}),origin:'http://localhost'}}),['vendor','sales'],{db,settings:{origin:'http://localhost',outboxKey:'ab'.repeat(32),secure:false} as never});
    assert.equal((await call(null)).status,401);
    assert.equal((await call(customer.secret)).status,403);
    assert.equal((await call(vendor.secret,'period=2y')).status,400);
    assert.equal((await call(vendor.secret,'period=30d&vendor=x')).status,400);
    const ok=await call(vendor.secret);
    assert.equal(ok.status,200);
    assert.equal(ok.headers.get('cache-control'),'no-store');
    assert.equal(((await ok.json()) as {totals:{salesKobo:number}}).totals.salesKobo,8000000);
    const theirsView=await (await call(other.secret)).json() as {totals:{salesKobo:number}};
    assert.equal(theirsView.totals.salesKobo,9900000);
  } finally { await db.close(); }
});

test('sales chart buckets are continuous in West Africa Time',()=>{
  const now=Date.parse('2026-12-02T06:00:00Z');
  const days=buckets('30d',now,null);
  assert.equal(days.length,30);assert.equal(days.at(-1)!.key,'2026-12-02');assert.equal(days[0].key,'2026-11-03');
  // 23:30 UTC on 1 Dec is already 2 Dec in Lagos.
  assert.equal(buckets('7d',Date.parse('2026-12-01T23:30:00Z'),null).at(-1)!.key,'2026-12-02');
  const months=buckets('12m',now,null);
  assert.equal(months.length,12);assert.equal(months[0].key,'2026-01');assert.equal(months.at(-1)!.key,'2026-12');
  assert.equal(buckets('all',now,Date.parse('2026-10-15T00:00:00Z')).map(b=>b.key).join(),'2026-10,2026-11,2026-12');
  assert.equal(buckets('90d',now,null).length,13);
});
