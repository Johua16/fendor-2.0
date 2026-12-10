import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { testDatabase } from './database.ts';
import { migrate, checkDatabase } from '../src/lib/server/migrations.ts';
import { catalogue } from '../src/lib/server/catalogue.ts';
import { handleIdentity } from '../src/lib/server/http-identity.ts';
import { digest, token } from '../src/lib/server/security.ts';
import type { Database } from '../src/lib/server/database.ts';

async function account(db:Database,role:string) {
  const id=randomUUID(),secret=token();
  await db.query('INSERT INTO users(id,email,password_hash,email_verified_at) VALUES($1,$2,$3,now())',[id,`${id}@example.com`,'fixture-no-login']);
  await db.query('INSERT INTO user_roles(user_id,role) VALUES($1,$2)',[id,role]);
  await db.query("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')",[digest(secret),id]);
  if(role==='vendor') await db.query("INSERT INTO vendor_applications(id,user_id,business_name,status) VALUES($1,$2,'Test Gifts','approved')",[randomUUID(),id]);
  return {id,secret};
}
const input={title:'Celebration hamper',description:'A selection of gifts in a presentation box.',category:'hampers',imagePath:'/media/catalogue/hamper.webp',sku:'HAMPER-1',priceKobo:2500000,stockQuantity:5};
async function fixture() {
  const db=await testDatabase(); await migrate(db,resolve('../../server/db')); await checkDatabase(db);
  return {db,api:catalogue(db),vendor:await account(db,'vendor'),other:await account(db,'vendor'),admin:await account(db,'admin'),customer:await account(db,'customer')};
}
test('vendors publish directly, edits stay live, admin take-down and vendor suspension',async()=>{
  const {db,api,vendor,other,admin,customer}=await fixture();
  try {
    await assert.rejects(api.create(customer.secret,input),{code:'FORBIDDEN'});
    const product=await api.create(vendor.secret,input);
    assert.equal(product.status,'draft');
    assert.equal((await api.list(new URLSearchParams())).products.length,0);
    await assert.rejects(api.detail(product.id),{code:'NOT_FOUND'});
    await assert.rejects(api.mutate(other.secret,product.id,{...input,version:0},'edit'),{code:'NOT_FOUND'});
    await assert.rejects(api.mutate(other.secret,product.id,{version:0},'submit'),{code:'NOT_FOUND'});
    assert.equal((await api.list(new URLSearchParams(),other.secret,'vendor')).products.length,0);
    assert.equal((await api.mutate(vendor.secret,product.id,{version:0},'submit')).status,'approved','publishing needs no admin step');
    const visible=await api.detail(product.id);
    assert.equal(visible.priceKobo,2500000);
    assert.equal(visible.availability,'confirmation_required');
    for(const field of ['vendor_user_id','sku','stockQuantity','reviewNote','email']) assert.equal(field in visible,false);
    await assert.rejects(api.mutate(customer.secret,product.id,{version:1,decision:'rejected',note:'No'},'review'),{code:'FORBIDDEN'});
    assert.equal((await api.mutate(vendor.secret,product.id,{...input,title:'Updated hamper',version:1},'edit')).status,'approved');
    assert.equal((await api.detail(product.id)).title,'Updated hamper','edits to a live listing show straight away');
    await api.mutate(admin.secret,product.id,{version:2,decision:'rejected',note:'Photo shows a different product'},'review');
    await assert.rejects(api.detail(product.id),{code:'NOT_FOUND'});
    await assert.rejects(api.mutate(vendor.secret,product.id,{version:3},'submit'),{code:'TAKEN_DOWN'});
    assert.equal((await api.mutate(vendor.secret,product.id,{...input,title:'Fixed hamper',version:3},'edit')).status,'draft');
    await api.mutate(vendor.secret,product.id,{version:4},'submit');
    assert.equal((await api.detail(product.id)).title,'Fixed hamper');
    await db.query("UPDATE vendor_applications SET status='suspended' WHERE user_id=$1",[vendor.id]);
    await assert.rejects(api.detail(product.id),{code:'NOT_FOUND'});
    assert.equal((await api.list(new URLSearchParams())).products.length,0);
    await assert.rejects(api.mutate(vendor.secret,product.id,{version:5},'pause'),{code:'VENDOR_NOT_APPROVED'});
    assert.equal((await db.query('SELECT * FROM product_events')).rows.length,6);
  } finally {await db.close();}
});
test('a vendor publish alerts administrators in the app only and a take-down alerts the vendor',async()=>{
  const {db,vendor,admin}=await fixture();
  const api=catalogue(db,{outboxKey:'ab'.repeat(32),origin:'http://localhost:3000'});
  try {
    const product=await api.create(vendor.secret,{...input,sku:'ALERT-1'});
    await api.mutate(vendor.secret,product.id,{version:0},'submit');
    const adminAlerts=(await db.query<{title:string;message:string}>('SELECT title,message FROM notifications WHERE user_id=$1',[admin.id])).rows;
    assert.deepEqual(adminAlerts.map(x=>x.title),['Vendor published a product']);
    assert.match(adminAlerts[0].message,/Test Gifts published "Celebration hamper"/);
    assert.equal((await db.query('SELECT id FROM email_outbox')).rows.length,0,'publishing does not email admins');
    await api.mutate(admin.secret,product.id,{version:1,decision:'rejected',note:'Listing breaks the rules'},'review');
    const vendorAlerts=(await db.query<{title:string;message:string}>('SELECT title,message FROM notifications WHERE user_id=$1',[vendor.id])).rows;
    assert.deepEqual(vendorAlerts.map(x=>x.title),['Fendora product listing update']);
    assert.match(vendorAlerts[0].message,/taken down/);
    assert.equal((await db.query('SELECT id FROM email_outbox')).rows.length,1);
  } finally {await db.close();}
});
test('catalogue conflicts, invalid data, rollback, reservations and concurrent updates',async()=>{
  const {db,api,vendor,admin}=await fixture();
  try {
    await assert.rejects(api.create(vendor.secret,{...input,priceKobo:1.5}),{code:'INVALID_INPUT'});
    await assert.rejects(api.create(vendor.secret,{...input,imagePath:'https://untrusted.example/image.svg'}),{code:'INVALID_INPUT'});
    const p=await api.create(vendor.secret,input);
    // Fendora generates SKUs: a vendor can't reuse (or type) another product's SKU.
    const twin=await api.create(vendor.secret,input);
    assert.match(p.sku,/^FND-[2-9A-HJKMNP-Z]{8}$/);
    assert.notEqual(twin.sku,p.sku,'the same typed SKU no longer clashes or gets reused');
    assert.notEqual(p.sku,input.sku,'a typed SKU is ignored');
    const other=await api.create(vendor.secret,{...input,sku:'HAMPER-2',imagePath:null});
    await assert.rejects(api.mutate(vendor.secret,other.id,{version:0},'submit'),{code:'IMAGE_REQUIRED'});
    const upload=randomUUID();
    await db.query("INSERT INTO uploads(id,owner_id,purpose,payload,bytes) VALUES($1,$2,'product','fixture',1)",[upload,vendor.id]);
    const pending=await api.create(vendor.secret,{...input,sku:'HAMPER-UPLOAD',imagePath:`/api/media/${upload}`});
    assert.equal((await api.mutate(vendor.secret,pending.id,{version:0},'submit')).status,'approved');
    assert.equal((await db.query<{status:string}>('SELECT status FROM uploads WHERE id=$1',[upload])).rows[0].status,'approved','publishing makes the vendor image public');
    const refused=randomUUID();
    await db.query("INSERT INTO uploads(id,owner_id,purpose,payload,bytes,status) VALUES($1,$2,'product','fixture',1,'rejected')",[refused,vendor.id]);
    await db.query('UPDATE products SET image_path=$2 WHERE id=$1',[other.id,`/api/media/${refused}`]);
    await assert.rejects(api.mutate(vendor.secret,other.id,{version:0},'submit'),{code:'IMAGE_REJECTED'});
    await db.query('UPDATE products SET image_path=NULL WHERE id=$1',[other.id]);
    const edited=await api.mutate(vendor.secret,other.id,{...input,sku:twin.sku,title:'Edited title',version:0},'edit');
    assert.equal(edited.sku,other.sku,'edits never change the SKU');
    assert.equal(edited.title,'Edited title');
    const results=await Promise.allSettled([
      api.mutate(vendor.secret,p.id,{...input,title:'First edit',version:0},'edit'),
      api.mutate(vendor.secret,p.id,{...input,title:'Second edit',version:0},'edit')
    ]);
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
    const rejected=results.find(r=>r.status==='rejected') as PromiseRejectedResult;
    assert.equal(rejected.reason.code,'STALE_VERSION');
    await db.query('UPDATE product_variants SET reserved_quantity=1 WHERE product_id=$1',[p.id]);
    await assert.rejects(api.mutate(vendor.secret,p.id,{...input,version:1},'edit'),{code:'ACTIVE_RESERVATIONS'});
    await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')",[vendor.id]);
    await api.mutate(vendor.secret,p.id,{version:1},'submit');
    await assert.rejects(api.mutate(vendor.secret,p.id,{version:2,decision:'rejected',note:'Self'},'review'),{code:'SELF_REVIEW'});
    await api.mutate(admin.secret,p.id,{version:2,decision:'rejected',note:'Needs revision'},'review');
    await assert.rejects(api.mutate(admin.secret,p.id,{version:3,decision:'approved',note:'Bad transition'},'review'),{code:'INVALID_STATE'});
    // Listings submitted under the old review flow can still be approved by an admin or published by the vendor.
    const legacy=await api.create(vendor.secret,{...input,sku:'LEGACY-1'});
    await db.query("UPDATE products SET status='under_review' WHERE id=$1",[legacy.id]);
    assert.equal((await api.mutate(admin.secret,legacy.id,{version:0,decision:'approved',note:'Old queue item checked'},'review')).status,'approved');
  } finally {await db.close();}
});
test('catalogue HTTP contract, pagination, filtering and CSRF',async()=>{
  const {db,api,vendor}=await fixture();
  const settings={origin:'http://localhost:3000',outboxKey:'ab'.repeat(32),secure:false};
  const call=(path:string,method='GET',body?:unknown,secret?:string,origin=settings.origin)=>handleIdentity(new Request(`${settings.origin}/api/${path}`,{
    method,headers:{origin,'content-type':'application/json',...(secret?{cookie:`fendor_session=${secret}`}:{})},...(body?{body:JSON.stringify(body)}:{})
  }),path.split('?')[0].split('/'),{db,settings});
  try {
    assert.equal((await call('vendor/products','POST',input,vendor.secret,'https://other.example')).status,403);
    assert.equal((await call('vendor/products','POST',{...input,vendorId:vendor.id},vendor.secret)).status,400);
    assert.equal((await call('vendor/products','POST',input)).status,401);
    for(let i=0;i<3;i++) {
      const response=await call('vendor/products','POST',{...input,sku:`HTTP-${i}`},vendor.secret);
      assert.equal(response.status,201);
      const {product}=await response.json();
      await api.mutate(vendor.secret,product.id,{version:0},'submit');
    }
    const first=await (await call('products?limit=2')).json();
    assert.equal(first.products.length,2); assert.ok(first.nextCursor);
    const second=await (await call(`products?limit=2&after=${first.nextCursor}`)).json();
    assert.equal(second.products.length,1);assert.equal(second.nextCursor,null);
    assert.equal(new Set([...first.products,...second.products].map(p=>p.id)).size,3);
    assert.equal((await (await call('products?category=flowers')).json()).products.length,0);
    assert.equal((await call('products?status=draft')).status,400);
    assert.equal((await call('products?limit=-1')).status,400);
    assert.equal((await call('products/not-a-uuid')).status,400);
    assert.equal((await call('admin/products')).status,401);
    const detail=await call(`products/${first.products[0].id}`);
    assert.equal(detail.headers.get('cache-control'),'no-store');
    assert.equal(detail.status,200);
  } finally {await db.close();}
});
test('products keep several images in the vendor order, and gallery images become public with the listing',async()=>{
  const {db,api,vendor,other}=await fixture();
  const { uploads } = await import('../src/lib/server/uploads.ts');
  const { seal } = await import('../src/lib/server/security.ts');
  const key='ab'.repeat(32);
  try {
    const photo=async(owner:string,status='approved')=>{const id=randomUUID();await db.query('INSERT INTO uploads(id,owner_id,purpose,payload,bytes,status) VALUES($1,$2,$3,$4,1,$5)',[id,owner,'product',seal(Buffer.from('img').toString('base64'),key),status]);return id;};
    const [a,b,c]=[await photo(vendor.id,'pending'),await photo(vendor.id,'pending'),await photo(vendor.id,'pending')];
    const cover=`/api/media/${a}`, second=`/api/media/${b}`, third=`/api/media/${c}`;
    const created=await api.create(vendor.secret,{...input,imagePath:cover,galleryPaths:[second,third]});
    assert.deepEqual(created.galleryPaths,[second,third]);
    assert.deepEqual((await api.create(vendor.secret,input)).galleryPaths,[],'older clients without a gallery still work');
    await assert.rejects(api.create(vendor.secret,{...input,galleryPaths:Array.from({length:8},(_,i)=>`/media/catalogue/p${i}.webp`)}),{code:'INVALID_INPUT'});
    await assert.rejects(api.create(vendor.secret,{...input,imagePath:cover,galleryPaths:[cover]}),{code:'INVALID_INPUT'});
    await assert.rejects(api.create(vendor.secret,{...input,imagePath:null,galleryPaths:[second]}),{code:'INVALID_INPUT'});
    await assert.rejects(api.create(vendor.secret,{...input,galleryPaths:['https://example.com/x.jpg']}),{code:'INVALID_INPUT'});
    await assert.rejects(api.create(vendor.secret,{...input,imagePath:cover,galleryPaths:[`/api/media/${await photo(other.id)}`]}),{code:'IMAGE_REQUIRED'},'another vendor\'s image cannot be borrowed');

    await api.mutate(vendor.secret,created.id,{version:0},'submit');
    const statuses=(await db.query<{status:string}>('SELECT status FROM uploads WHERE id=ANY($1::uuid[])',[[a,b,c]])).rows.map(r=>r.status);
    assert.deepEqual(statuses,['approved','approved','approved'],'publishing makes every listing image public');
    const live=await api.detail(created.id);
    assert.equal(live.imagePath,cover);
    assert.deepEqual(live.galleryPaths,[second,third]);
    const files=uploads(db,key,'http://localhost');
    assert.equal((await files.read(undefined,c)).toString(),'img','gallery images are served publicly on a live listing');

    // Reorder: the third image becomes the cover; an edit without galleryPaths keeps the gallery.
    const reordered=await api.mutate(vendor.secret,created.id,{...input,imagePath:third,galleryPaths:[cover,second],version:1},'edit');
    assert.equal(reordered.imagePath,third);
    assert.deepEqual(reordered.galleryPaths,[cover,second]);
    const kept=await api.mutate(vendor.secret,created.id,{...input,imagePath:third,version:2},'edit');
    assert.deepEqual(kept.galleryPaths,[cover,second]);
    const trimmed=await api.mutate(vendor.secret,created.id,{...input,imagePath:third,galleryPaths:[],version:3},'edit');
    assert.deepEqual(trimmed.galleryPaths,[]);
    await assert.rejects(files.read(undefined,b),{code:'UNAUTHENTICATED'},'a removed image is no longer public');

    // A rejected gallery image blocks publishing until it is replaced or removed.
    const refused=await photo(vendor.id,'rejected');
    const draft=await api.create(vendor.secret,{...input});
    await db.query('UPDATE products SET gallery_paths=$2::text[] WHERE id=$1',[draft.id,[`/api/media/${refused}`]]);
    await assert.rejects(api.mutate(vendor.secret,draft.id,{version:0},'submit'),{code:'IMAGE_REJECTED'});
  } finally {await db.close();}
});
