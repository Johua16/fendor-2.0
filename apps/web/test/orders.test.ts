import { fixture } from './order-fixture.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orders } from '../src/lib/server/orders.ts';
import { handleIdentity } from '../src/lib/server/http-identity.ts';
test('vendor sees payment-review flag without receipt details and cannot reserve recorded funds',async()=>{
 const f=await fixture();try{
  const o=await f.api.create(f.customer.secret,f.input());
  await f.db.query("INSERT INTO payment_records(id,order_id,bank_reference,received_kobo,status) VALUES(gen_random_uuid(),$1,'PRIVATE-RECEIPT',10000,'under_review')",[o.id]);
  const detail=await f.api.detail(f.vendor.secret,o.id,'vendor');
  const list=await f.api.list(f.vendor.secret,'vendor',new URLSearchParams());
  assert.equal(detail.fundsRecorded,true);assert.equal(list.orders[0].fundsRecorded,true);
  assert.equal(JSON.stringify(detail).includes('PRIVATE-RECEIPT'),false);
  await assert.rejects(f.api.change(f.vendor.secret,o.id,{version:o.version},'reserve'),{code:'PAYMENT_REVIEW_REQUIRED'});
 }finally{await f.db.close();}
});
test('vendor can reconfirm an expired hold directly without a worker or stale-version retry',async()=>{
 const f=await fixture();
 try {
  const request=await f.api.create(f.customer.secret,f.input());
  const held=await f.api.change(f.vendor.secret,request.id,{version:request.version},'reserve');
  f.advance();
  const renewed=await f.api.change(f.vendor.secret,request.id,{version:held.version},'reserve');
  assert.equal(renewed.state,'reserved');assert.equal(renewed.reservationExpired,false);
  assert.equal(renewed.version,held.version+2);
  assert.equal((await f.db.query('SELECT reserved_quantity FROM product_variants WHERE id=$1',[f.variantId])).rows[0].reserved_quantity,1);
  await assert.rejects(f.api.change(f.vendor.secret,request.id,{version:held.version},'reserve'),{code:'STALE_VERSION'});
 } finally {await f.db.close();}
});
test('request retries, private personalisation, ownership and cancellation release',async()=>{
  const f=await fixture();const {db,api,customer,other,vendor,outsider,input}=f;
  try {
    const data=input();const order=await api.create(customer.secret,data);
    const replay=await api.create(customer.secret,data);assert.equal(replay.id,order.id);
    await assert.rejects(api.create(customer.secret,{...data,quantity:2}),{code:'IDEMPOTENCY_CONFLICT'});
    await assert.rejects(api.detail(other.secret,order.id,'customer'),{code:'NOT_FOUND'});
    await assert.rejects(api.change(outsider.secret,order.id,{version:0},'reserve'),{code:'NOT_FOUND'});
    await api.change(customer.secret,order.id,{version:0,giftDetails:{recipientName:'Private name',giftMessage:'A private message'}},'personalise');
    const view=await api.detail(vendor.secret,order.id,'vendor');assert.equal('giftDetails' in view,false);assert.equal('customer_id' in view,false);
    const held=await api.change(vendor.secret,order.id,{version:1},'reserve');assert.equal(held.state,'reserved');assert.equal(held.orderConfirmed,false);
    assert.equal((await db.query<{reserved_quantity:number}>('SELECT reserved_quantity FROM product_variants')).rows[0].reserved_quantity,1);
    await assert.rejects(api.change(vendor.secret,order.id,{version:1},'reserve'),{code:'STALE_VERSION'});
    await api.change(customer.secret,order.id,{version:2},'cancel');
    assert.equal((await db.query<{reserved_quantity:number}>('SELECT reserved_quantity FROM product_variants')).rows[0].reserved_quantity,0);
    await assert.rejects(api.change(customer.secret,order.id,{version:2},'cancel'),{code:'STALE_VERSION'});
    assert.equal((await db.query('SELECT * FROM order_events')).rows.length,4);
  } finally {await db.close();}
});
test('competing requests cannot oversell; expiry releases once and permits reconfirmation',async()=>{
  const f=await fixture();const {db,api,customer,other,vendor,input}=f;
  try {
    const a=await api.create(customer.secret,input()),b=await api.create(other.secret,input());
    const results=await Promise.allSettled([api.change(vendor.secret,a.id,{version:0},'reserve'),api.change(vendor.secret,b.id,{version:0},'reserve')]);
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
    assert.equal((results.find(r=>r.status==='rejected') as PromiseRejectedResult).reason.code,'INSUFFICIENT_STOCK');
    const winner=results[0].status==='fulfilled'?a:b,owner=winner.id===a.id?customer:other;
    f.advance();assert.equal((await api.detail(owner.secret,winner.id,'customer')).reservationExpired,true);
    assert.equal(await api.expireBatch(),1);assert.equal(await api.expireBatch(),0);
    const expired=await api.detail(owner.secret,winner.id,'customer');assert.equal(expired.state,'checking_availability');assert.equal(expired.version,2);
    const renewed=await api.change(vendor.secret,winner.id,{version:2},'reserve');assert.equal(renewed.state,'reserved');
    await api.change(vendor.secret,winner.id,{version:3},'decline');
    assert.equal((await db.query<{reserved_quantity:number}>('SELECT reserved_quantity FROM product_variants')).rows[0].reserved_quantity,0);
    const event=(await db.query("SELECT actor_id FROM order_events WHERE event_type='reservation_expired'")).rows[0];assert.equal(event.actor_id,null);
  } finally {await db.close();}
});
test('HTTP guards, suspended vendors, missing policy and product changes',async()=>{
  const f=await fixture();const {db,api,customer,vendor,productId,input}=f;
  const previousResponseMinutes=process.env.VENDOR_RESPONSE_MINUTES;process.env.VENDOR_RESPONSE_MINUTES='30';
  const settings={origin:'http://localhost:3000',secure:false,outboxKey:'ab'.repeat(32)};
  async function call(path:string,body:unknown,origin=settings.origin) {
    return handleIdentity(new Request(`${settings.origin}/api/${path}`,{method:'POST',headers:{origin,'content-type':'application/json',cookie:`fendor_session=${customer.secret}`},body:JSON.stringify(body)}),path.split('/'),{db,settings});
  }
  try {
    assert.equal((await call('orders',input(),'https://evil.example')).status,403);
    assert.equal((await call('orders',{...input(),vendorId:vendor.id})).status,400);
    const created=await call('orders',input());assert.equal(created.status,201);const {order}=await created.json();
    await assert.rejects(orders(db).change(vendor.secret,order.id,{version:0},'reserve'),{code:'RESERVATION_POLICY_REQUIRED'});
    await db.query('UPDATE products SET version=version+1,title=$2 WHERE id=$1',[productId,'New hamper']);
    await assert.rejects(api.change(vendor.secret,order.id,{version:0},'reserve'),{code:'PRODUCT_CHANGED'});
    const snapshot=await api.detail(customer.secret,order.id,'customer');assert.equal(snapshot.product.title,'Hamper');
    await db.query("UPDATE vendor_applications SET status='suspended' WHERE user_id=$1",[vendor.id]);
    await assert.rejects(api.create(customer.secret,input()),{code:'NOT_FOUND'});
    await assert.rejects(api.change(vendor.secret,order.id,{version:0},'decline'),{code:'VENDOR_NOT_APPROVED'});
    assert.equal((await call(`orders/${order.id}/verify-payment`,{version:0})).status,404);
  } finally {if(previousResponseMinutes===undefined)delete process.env.VENDOR_RESPONSE_MINUTES;else process.env.VENDOR_RESPONSE_MINUTES=previousResponseMinutes;await db.close();}
});
test('a lapsed unpaid hold gives the vendor a fresh response window instead of an instant overdue alert',async()=>{
  const {produceNotifications}=await import('../src/lib/server/notifications.ts');
  const f=await fixture();const key='ab'.repeat(32),origin='http://localhost:3000';
  try {
    const order=await f.api.create(f.customer.secret,f.input());
    await f.api.change(f.vendor.secret,order.id,{version:0},'reserve');
    f.advance();assert.equal(await f.api.expireBatch(),1);
    const row=(await f.db.query<{availability_deadline:Date}>('SELECT availability_deadline FROM order_requests WHERE id=$1',[order.id])).rows[0];
    assert.equal(new Date(row.availability_deadline).getTime(),f.now()+30*60000);
    await produceNotifications(f.db,key,origin,new Date(f.now()));
    assert.equal((await f.db.query("SELECT id FROM notifications WHERE title='Vendor response overdue'")).rows.length,0);
    // If the vendor still does not answer, the alert fires once and the vendor is told as well.
    await produceNotifications(f.db,key,origin,new Date(f.now()+31*60000));
    assert.equal((await f.db.query("SELECT id FROM notifications WHERE title='Vendor response overdue'")).rows.length,1);
    assert.equal((await f.db.query("SELECT id FROM notifications WHERE title='Response deadline passed' AND user_id=$1",[f.vendor.id])).rows.length,1);
  } finally {await f.db.close();}
});
test('admin archive hides an order from the admin list only, keeps it, and can be undone',async()=>{
 const f=await fixture();try{
  const o=await f.api.create(f.customer.secret,f.input());
  await assert.rejects(f.api.archive(f.customer.secret,o.id,{note:'Pre-launch test order'},'archive'));
  await assert.rejects(f.api.archive(f.admin.secret,o.id,{note:'short'},'archive'),{code:'INVALID_INPUT'});
  await assert.rejects(f.api.archive(f.admin.secret,o.id,{note:'Pre-launch test order',extra:1},'archive'),{code:'UNKNOWN_FIELD'});
  const archived=await f.api.archive(f.admin.secret,o.id,{note:'Pre-launch test order'},'archive');
  assert.ok(archived.archivedAt);assert.equal(archived.archiveNote,'Pre-launch test order');
  await assert.rejects(f.api.archive(f.admin.secret,o.id,{note:'Pre-launch test order'},'archive'),{code:'ALREADY_ARCHIVED'});
  assert.equal((await f.api.list(f.admin.secret,'admin',new URLSearchParams())).orders.length,0);
  assert.deepEqual((await f.api.list(f.admin.secret,'admin',new URLSearchParams('archived=1'))).orders.map(x=>x.id),[o.id]);
  assert.equal((await f.api.list(f.customer.secret,'customer',new URLSearchParams())).orders.length,1);
  assert.equal((await f.api.list(f.vendor.secret,'vendor',new URLSearchParams())).orders.length,1);
  await assert.rejects(f.api.list(f.customer.secret,'customer',new URLSearchParams('archived=1')),{code:'INVALID_INPUT'});
  assert.equal((await f.db.query("SELECT count(*)::int AS n FROM operation_audit WHERE subject_id=$1 AND action='order_archived'",[o.id])).rows[0].n,1);
  const restored=await f.api.archive(f.admin.secret,o.id,{note:'Restored after review'},'unarchive');
  assert.equal(restored.archivedAt,null);
  assert.equal((await f.api.list(f.admin.secret,'admin',new URLSearchParams())).orders.length,1);
  await assert.rejects(f.api.archive(f.admin.secret,o.id,{note:'Restored after review'},'unarchive'),{code:'NOT_ARCHIVED'});
 }finally{await f.db.close();}
});
