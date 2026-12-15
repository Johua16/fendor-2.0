import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './order-fixture.ts';
import {handleIdentity} from '../src/lib/server/http-identity.ts';
import {randomUUID} from 'node:crypto';
import {chat} from '../src/lib/server/chat.ts';
const origin='http://localhost:3000',settings={origin,outboxKey:'ab'.repeat(32),secure:false};
test('live version moves for vendor, customer and admin when an order changes, and not for outsiders',async()=>{
 const f=await fixture();try{
  const live=async(secret?:string)=>{const response=await handleIdentity(new Request(`${origin}/api/live`,{headers:secret?{cookie:`fendor_session=${secret}`}:{}}),['live'],{db:f.db,settings});return {status:response.status,cache:response.headers.get('cache-control'),version:(await response.json() as {version?:string}).version};};
  assert.equal((await live()).status,401);
  const before={vendor:await live(f.vendor.secret),customer:await live(f.customer.secret),admin:await live(f.admin.secret),outsider:await live(f.outsider.secret)};
  assert.equal(before.vendor.status,200);assert.equal(before.vendor.cache,'no-store');assert.match(before.vendor.version??'',/^[0-9a-f]{32}$/);
  assert.equal((await live(f.vendor.secret)).version,before.vendor.version,'stable when nothing changes');
  const request=await f.api.create(f.customer.secret,f.input());
  for(const who of ['vendor','customer','admin'] as const)assert.notEqual((await live(f[who].secret)).version,before[who].version,`${who} sees the new request`);
  assert.equal((await live(f.outsider.secret)).version,before.outsider.version);
  const vendorBefore=(await live(f.vendor.secret)).version,customerBefore=(await live(f.customer.secret)).version;
  await f.api.change(f.vendor.secret,request.id,{version:request.version},'reserve');
  assert.notEqual((await live(f.customer.secret)).version,customerBefore,'customer sees the vendor confirm stock');
  assert.notEqual((await live(f.vendor.secret)).version,vendorBefore);
  // A new chat message moves the other side's version (so their unread badge updates) but not the sender's.
  const service=chat(f.db,settings.outboxKey,origin),vendorChat=(await live(f.vendor.secret)).version,customerChat=(await live(f.customer.secret)).version;
  const convo=await service.start(f.customer.secret,{productId:f.productId,message:'Hello, is this in stock?',requestId:randomUUID()});
  assert.notEqual((await live(f.vendor.secret)).version,vendorChat,'vendor hears about the new message');
  assert.equal((await live(f.customer.secret)).version,customerChat,'sending your own message does not count as news');
  assert.equal((await live(f.outsider.secret)).version,before.outsider.version);
  await service.send(f.vendor.secret,'vendor',convo.id,{message:'Yes it is',requestId:randomUUID()});
  assert.notEqual((await live(f.customer.secret)).version,customerChat,'customer hears about the reply');
 }finally{await f.db.close();}
});
test('an admin browsing as a shopper (scope=self) is not refreshed by other people’s activity',async()=>{
 const f=await fixture();try{
  const live=async(secret:string,scope='')=>(await (await handleIdentity(new Request(`${origin}/api/live${scope}`,{headers:{cookie:`fendor_session=${secret}`}}),['live'],{db:f.db,settings})).json() as {version:string}).version;
  const self=await live(f.admin.secret,'?scope=self'),all=await live(f.admin.secret);
  await f.api.create(f.customer.secret,f.input());
  assert.equal(await live(f.admin.secret,'?scope=self'),self,'someone else’s order does not move the admin’s own view');
  assert.notEqual(await live(f.admin.secret),all,'the admin dashboard still hears about it');
 }finally{await f.db.close();}
});
