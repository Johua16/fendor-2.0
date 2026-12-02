import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { testDatabase } from './database.ts';
import { migrate, checkDatabase } from '../src/lib/server/migrations.ts';
import { catalogue } from '../src/lib/server/catalogue.ts';
import { wishlist, produceRestockAlerts } from '../src/lib/server/wishlist.ts';
import { handleIdentity } from '../src/lib/server/http-identity.ts';
import { digest, token, unseal } from '../src/lib/server/security.ts';
import type { Database } from '../src/lib/server/database.ts';

const key='ab'.repeat(32),origin='http://localhost:3000';
async function account(db:Database,role:string) {
  const id=randomUUID(),secret=token();
  await db.query('INSERT INTO users(id,email,password_hash,email_verified_at) VALUES($1,$2,$3,now())',[id,`${id}@example.com`,'fixture-no-login']);
  await db.query('INSERT INTO user_roles(user_id,role) VALUES($1,$2)',[id,role]);
  await db.query("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')",[digest(secret),id]);
  if(role==='vendor') await db.query("INSERT INTO vendor_applications(id,user_id,business_name,status) VALUES($1,$2,'Test Gifts','approved')",[randomUUID(),id]);
  return {id,secret};
}
const input={title:'Celebration hamper',description:'A selection of gifts in a presentation box.',category:'hampers',imagePath:'/media/catalogue/hamper.webp',sku:'HAMPER-1',priceKobo:2500000,stockQuantity:0};
async function fixture() {
  const db=await testDatabase(); await migrate(db,resolve('../../server/db')); await checkDatabase(db);
  const api=catalogue(db),vendor=await account(db,'vendor'),customer=await account(db,'customer'),other=await account(db,'customer');
  const product=await api.create(vendor.secret,input);
  await api.mutate(vendor.secret,product.id,{version:0},'submit');
  return {db,api,vendor,customer,other,product,service:wishlist(db)};
}

test('customers keep a private wishlist of live products',async()=>{
  const {db,api,vendor,customer,other,product,service}=await fixture();
  try {
    await assert.rejects(service.list(undefined),{code:'UNAUTHENTICATED'});
    await assert.rejects(service.add(customer.secret,{productId:randomUUID()}),{code:'NOT_FOUND'});
    await service.add(customer.secret,{productId:product.id});
    await service.add(customer.secret,{productId:product.id});
    const mine=await service.list(customer.secret);
    assert.equal(mine.items.length,1,'saving twice keeps one entry');
    assert.equal(mine.items[0].product?.title,'Celebration hamper');
    assert.equal(mine.items[0].product?.availability,'out_of_stock');
    assert.equal(JSON.stringify(mine).includes('stockQuantity'),false,'stock quantities stay private');
    assert.equal((await service.list(other.secret)).items.length,0,'lists are per customer');

    // A paused listing stays on the list without its details; a draft cannot be newly saved.
    const live=await api.detail(product.id,vendor.secret,'vendor') as {version:number};
    await api.mutate(vendor.secret,product.id,{version:live.version},'pause');
    assert.equal((await service.list(customer.secret)).items[0].product,null);
    await assert.rejects(service.add(other.secret,{productId:product.id}),{code:'NOT_FOUND'});

    await service.remove(customer.secret,{productId:product.id});
    assert.equal((await service.list(customer.secret)).items.length,0);
  } finally { await db.close(); }
});

test('back-in-stock alerts fire once when unreserved stock returns',async()=>{
  const {db,api,vendor,customer,other,product,service}=await fixture();
  try {
    await service.subscribe(customer.secret,{productId:product.id});
    await service.subscribe(customer.secret,{productId:product.id});
    await service.subscribe(other.secret,{productId:product.id});
    await service.unsubscribe(other.secret,{productId:product.id});
    assert.deepEqual((await service.list(customer.secret)).restockAlerts,[product.id]);
    assert.equal(await produceRestockAlerts(db,key,origin),0,'nothing to send while sold out');

    const live=await api.detail(product.id,vendor.secret,'vendor') as {version:number};
    await api.mutate(vendor.secret,product.id,{...input,stockQuantity:3,version:live.version},'edit');
    assert.equal((await api.detail(product.id)).availability,'confirmation_required');
    assert.equal(await produceRestockAlerts(db,key,origin),1,'one alert for the subscribed customer, none for the cancelled one');
    assert.equal(await produceRestockAlerts(db,key,origin),0,'alerts are sent once');

    const note=(await db.query<{user_id:string;title:string}>("SELECT user_id,title FROM notifications WHERE dedupe_key LIKE 'restock:%'")).rows;
    assert.deepEqual(note,[{user_id:customer.id,title:'Back in stock on Fendora'}]);
    const mail=(await db.query<{payload:string}>('SELECT payload FROM email_outbox')).rows.map(r=>unseal(r.payload,key) as {to:string;text:string});
    const alertMail=mail.filter(m=>m.to===`${customer.id}@example.com`&&m.text.includes(`/product/${product.id}`));
    assert.equal(alertMail.length,1);
    assert.deepEqual((await service.list(customer.secret)).restockAlerts,[]);
    await assert.rejects(service.subscribe(other.secret,{productId:product.id}),{code:'IN_STOCK'});
  } finally { await db.close(); }
});

test('wishlist endpoints accept only known fields and same-origin writes',async()=>{
  const {db,customer,product}=await fixture();
  try {
    const settings={origin,outboxKey:key,secure:false} as never;
    const call=(path:string,method='GET',body?:unknown)=>handleIdentity(new Request(`${origin}/api/${path}`,{method,headers:{cookie:`fendor_session=${customer.secret}`,origin,...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined}),path.split('/'),{db,settings});
    assert.equal((await call('wishlist','POST',{productId:product.id})).status,200);
    assert.equal((await call('wishlist','POST',{productId:product.id,extra:1})).status,400);
    assert.equal((await call('restock-alerts','POST',{productId:product.id})).status,200);
    const list=await (await call('wishlist')).json() as {items:unknown[];restockAlerts:string[]};
    assert.equal(list.items.length,1); assert.deepEqual(list.restockAlerts,[product.id]);
    assert.equal((await call('restock-alerts/cancel','POST',{productId:product.id})).status,200);
    assert.equal((await call('wishlist/remove','POST',{productId:product.id})).status,200);
    assert.equal((await call('wishlist/other','POST',{productId:product.id})).status,404);
  } finally { await db.close(); }
});
