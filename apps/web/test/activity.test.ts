import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture } from './order-fixture.ts';
import { adminActivity } from '../src/lib/server/activity.ts';
import { catalogue } from '../src/lib/server/catalogue.ts';
import { handleIdentity } from '../src/lib/server/http-identity.ts';

test('admin live activity shows publishes, order steps and the delivery board without private details',async()=>{
  const f=await fixture();
  try {
    const order=await f.api.create(f.customer.secret,f.input());
    const id=(order as {id:string}).id;
    await f.db.query("UPDATE order_requests SET total_kobo=10000,accepted_total_kobo=10000,payment_verified=true,state='out_for_delivery' WHERE id=$1",[id]);
    await f.db.query("INSERT INTO order_events(id,order_id,actor_id,from_state,to_state,order_version,event_type) VALUES($1,$2,$3,'ready_for_dispatch','out_for_delivery',99,'dispatch')",[randomUUID(),id,f.admin.id]);
    await f.seedDelivery(id);
    const product=await catalogue(f.db).create(f.vendor.secret,{title:'Birthday cake',description:'Two-tier vanilla cake.',category:'cakes',imagePath:'/media/catalogue/cake.webp',sku:'CAKE-1',priceKobo:500000,stockQuantity:2});
    await catalogue(f.db).mutate(f.vendor.secret,product.id,{version:0},'submit');

    const activity=await adminActivity(f.db);
    assert.equal(activity.summary.liveProducts,2);
    assert.equal(activity.summary.publishedToday,1);
    const delivery=activity.deliveries.find(d=>d.id===id);
    assert.ok(delivery,'paid order in delivery appears on the board');
    assert.equal(delivery.state,'out_for_delivery');
    assert.equal(delivery.zone,'Central');
    assert.equal(delivery.vendor,'Gifts');
    const actions=activity.events.map(e=>`${e.kind}:${e.action}`);
    assert.ok(actions.includes('order:dispatch'));
    assert.ok(actions.includes('order:request_created'));
    assert.ok(actions.includes('product:Vendor published listing'));
    const serialised=JSON.stringify(activity);
    for(const secret of ['Private address','+2348012345678','@example.com','Recipient']) assert.equal(serialised.includes(secret),false,secret);

    const origin='http://localhost:3000',settings={origin,outboxKey:'ab'.repeat(32),secure:false};
    const call=(secret:string)=>handleIdentity(new Request(`${origin}/api/admin/activity`,{headers:{origin,cookie:`fendor_session=${secret}`}}),['admin','activity'],{db:f.db,settings});
    assert.equal((await call(f.vendor.secret)).status,403);
    assert.equal((await call(f.customer.secret)).status,403);
    const response=await call(f.admin.secret);
    assert.equal(response.status,200);
    assert.equal((await response.json()).deliveries.length,1);
  } finally {await f.db.close();}
});
