import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { testDatabase } from './database.ts';
import { migrate, checkDatabase } from '../src/lib/server/migrations.ts';
import { catalogue } from '../src/lib/server/catalogue.ts';
import { stores, storeProfile } from '../src/lib/server/stores.ts';
import { uploads } from '../src/lib/server/uploads.ts';
import { handleIdentity } from '../src/lib/server/http-identity.ts';
import { digest, token } from '../src/lib/server/security.ts';
import { storeSlug, storeSlugPrefix } from '../src/lib/store-slug.ts';
import type { Database } from '../src/lib/server/database.ts';

async function account(db:Database,role:string,business='Mama’s Cakes & Gifts') {
  const id=randomUUID(),secret=token();
  await db.query('INSERT INTO users(id,email,password_hash,email_verified_at) VALUES($1,$2,$3,now())',[id,`${id}@example.com`,'fixture-no-login']);
  await db.query('INSERT INTO user_roles(user_id,role) VALUES($1,$2)',[id,role]);
  await db.query("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')",[digest(secret),id]);
  if(role==='vendor') await db.query(`INSERT INTO vendor_applications(id,user_id,business_name,business_location,registration_number,status,reviewed_at)
    VALUES($1,$2,$3,'12 Private Close, Wuse','RC-SECRET-1','approved','2026-11-02T10:00:00Z')`,[randomUUID(),id,business]);
  return {id,secret};
}
const input={title:'Celebration hamper',description:'A selection of gifts in a presentation box.',category:'hampers',imagePath:'/media/catalogue/hamper.webp',sku:'HAMPER-1',priceKobo:2500000,stockQuantity:5};

test('store slugs are readable and resolve by the vendor id prefix',()=>{
  const id='3f2a91c4-0000-4000-8000-000000000000';
  assert.equal(storeSlug('Mama’s Cakes & Gifts',id),'mama-s-cakes-and-gifts-3f2a91');
  assert.equal(storeSlug('Ẹ̀kọ́ Blooms',id),'eko-blooms-3f2a91');
  assert.equal(storeSlug('!!!',id),'vendor-3f2a91');
  assert.equal(storeSlugPrefix('mama-s-cakes-and-gifts-3f2a91'),'3f2a91');
  for(const bad of ['3f2a91','Mama-3f2a91','mama--3f2a91','mama-3f2a9','../x-3f2a91','a'.repeat(80)+'-3f2a91']) assert.equal(storeSlugPrefix(bad),null);
});

test('public storefronts show approved vendors and their live products without private details',async()=>{
  const db=await testDatabase(); await migrate(db,resolve('../../server/db')); await checkDatabase(db);
  try {
    const api=catalogue(db),shops=stores(db);
    const vendor=await account(db,'vendor'),quiet=await account(db,'vendor','Quiet Shop');
    const slug=storeSlug('Mama’s Cakes & Gifts',vendor.id);
    const empty=await shops.detail(slug,new URLSearchParams());
    assert.deepEqual(empty.store,{name:'Mama’s Cakes & Gifts',slug,verifiedSince:'2026-11-02T10:00:00.000Z',headline:'',tagline:'',story:'',accent:null,logoPath:null,bannerPath:null});
    assert.equal(empty.products.length,0);
    assert.equal((await shops.detail(storeSlug('Quiet Shop',quiet.id),new URLSearchParams())).store.name,'Quiet Shop');
    assert.deepEqual((await shops.list()).stores,[],'directory lists only stores with live products');

    const product=await api.create(vendor.secret,input);
    assert.equal((await shops.detail(slug,new URLSearchParams())).products.length,0,'draft listings stay hidden');
    await api.mutate(vendor.secret,product.id,{version:0},'submit');

    const page=await shops.detail(slug,new URLSearchParams());
    // Only the store's own vendor gets the share tools; customers, other vendors and visitors don't.
    assert.equal(page.viewerOwnsStore,false);
    assert.equal((await shops.detail(slug,new URLSearchParams(),vendor.secret)).viewerOwnsStore,true);
    assert.equal((await shops.detail(slug,new URLSearchParams(),quiet.secret)).viewerOwnsStore,false);
    assert.equal((await shops.detail(slug,new URLSearchParams(),'not-a-session')).viewerOwnsStore,false);
    assert.deepEqual(page.products.map(p=>p.id),[product.id]);
    assert.deepEqual(page.products[0].vendor,{name:'Mama’s Cakes & Gifts',storeSlug:slug});
    assert.deepEqual((await api.detail(product.id)).vendor,{name:'Mama’s Cakes & Gifts',storeSlug:slug});
    const serialised=JSON.stringify([page,await shops.list()]);
    for(const secret of [vendor.id,'Private Close','RC-SECRET-1','@example.com','stockQuantity','sku']) assert.equal(serialised.includes(secret),false,secret);
    assert.deepEqual((await shops.list()).stores,[{name:'Mama’s Cakes & Gifts',slug,verifiedSince:'2026-11-02T10:00:00.000Z',headline:'',tagline:'',story:'',accent:null,logoPath:null,bannerPath:null,productCount:1}]);

    // Renamed vendors keep working links; the page receives the canonical slug to redirect to.
    assert.equal((await shops.detail(`old-name-${slug.slice(-6)}`,new URLSearchParams())).store.slug,slug);
    await assert.rejects(shops.detail('mama-000000',new URLSearchParams()),{code:'NOT_FOUND'});
    await assert.rejects(shops.detail('not a slug',new URLSearchParams()),{code:'NOT_FOUND'});
    await assert.rejects(shops.detail(slug,new URLSearchParams('limit=500')),{code:'INVALID_INPUT'});
    await assert.rejects(shops.detail(slug,new URLSearchParams('vendor=x')),{code:'INVALID_INPUT'});

    const response=await handleIdentity(new Request(`http://localhost/api/stores/${slug}`),['stores',slug],{db,settings:{origin:'http://localhost',outboxKey:'ab'.repeat(32),secure:false} as never});
    assert.equal(response.status,200);
    assert.equal((await response.json()).store.slug,slug);

    await db.query("UPDATE vendor_applications SET status='suspended' WHERE user_id=$1",[vendor.id]);
    await assert.rejects(shops.detail(slug,new URLSearchParams()),{code:'NOT_FOUND'});
    assert.deepEqual((await shops.list()).stores,[]);
    await db.query("DELETE FROM user_roles WHERE user_id=$1 AND role='vendor'",[quiet.id]);
    await assert.rejects(shops.detail(storeSlug('Quiet Shop',quiet.id),new URLSearchParams()),{code:'NOT_FOUND'});
  } finally {await db.close();}
});

test('vendors brand their store; badges and sale prices come from real data',async()=>{
  const db=await testDatabase(); await migrate(db,resolve('../../server/db')); await checkDatabase(db);
  try {
    const api=catalogue(db),shops=stores(db),branding=storeProfile(db);
    const vendor=await account(db,'vendor','Fragrance Haven'),other=await account(db,'vendor','Other Shop'),customer=await account(db,'customer');
    const slug=storeSlug('Fragrance Haven',vendor.id);
    const logo=randomUUID(),banner=randomUUID(),foreign=randomUUID();
    for(const [id,owner] of [[logo,vendor.id],[banner,vendor.id],[foreign,other.id]]) await db.query("INSERT INTO uploads(id,owner_id,purpose,payload,bytes,status) VALUES($1,$2,'product','fixture',1,'approved')",[id,owner]);

    await assert.rejects(branding.get(customer.secret),{code:'FORBIDDEN'});
    assert.deepEqual(await branding.get(vendor.secret),{headline:'',tagline:'',story:'',accent:null,logoPath:null,bannerPath:null,version:0});
    const settings={version:0,headline:'Find your signature scent',tagline:'Premium perfumes, delivered by Fendora',accent:'#7C3AED',logoPath:`/api/media/${logo}`,bannerPath:`/api/media/${banner}`};
    await assert.rejects(branding.save(vendor.secret,{...settings,accent:'purple'}),{code:'INVALID_INPUT'});
    await assert.rejects(branding.save(vendor.secret,{...settings,accent:'#7c3aed;background:url(x)'}),{code:'INVALID_INPUT'});
    await assert.rejects(branding.save(vendor.secret,{...settings,headline:'x'.repeat(61)}),{code:'INVALID_INPUT'});
    await assert.rejects(branding.save(vendor.secret,{...settings,logoPath:`/api/media/${foreign}`}),{code:'IMAGE_REQUIRED'},'cannot use another vendor’s image');
    await assert.rejects(branding.save(vendor.secret,{...settings,bannerPath:'https://evil.example/x.png'}),{code:'INVALID_INPUT'});
    const saved=await branding.save(vendor.secret,{...settings,headline:'  Find your\nsignature   scent '});
    assert.equal(saved.headline,'Find your signature scent');
    assert.equal(saved.version,1);
    await assert.rejects(branding.save(vendor.secret,settings),{code:'STALE_VERSION'});
    // Our story: keeps paragraph breaks, caps at 600 characters, and is kept when a save leaves it out.
    await assert.rejects(branding.save(vendor.secret,{...settings,version:1,story:'x'.repeat(601)}),{code:'INVALID_INPUT'});
    const told=await branding.save(vendor.secret,{...settings,version:1,story:'  We blend   in Abuja.\r\n\n\n\nEvery bottle is sealed by hand.\u0007 '});
    assert.equal(told.story,'We blend in Abuja.\n\nEvery bottle is sealed by hand.');
    const kept=await branding.save(vendor.secret,{...settings,version:2});
    assert.equal(kept.story,'We blend in Abuja.\n\nEvery bottle is sealed by hand.');
    assert.equal((await db.query("SELECT id FROM operation_audit WHERE action='store_profile_updated'")).rows.length,3);

    // Sale price: must be above the selling price; shown only on public products when higher.
    await assert.rejects(api.create(vendor.secret,{...input,compareAtKobo:2500000}),{code:'INVALID_INPUT'});
    const onSale=await api.create(vendor.secret,{...input,compareAtKobo:3000000});
    await api.mutate(vendor.secret,onSale.id,{version:0},'submit');
    const old=await api.create(vendor.secret,{...input,sku:'HAMPER-OLD'});
    await api.mutate(vendor.secret,old.id,{version:0},'submit');
    await db.query("UPDATE products SET created_at=now()-interval '30 days' WHERE id=$1",[old.id]);

    let page=await shops.detail(slug,new URLSearchParams());
    assert.deepEqual(page.store,{name:'Fragrance Haven',slug,verifiedSince:'2026-11-02T10:00:00.000Z',headline:'Find your signature scent',tagline:'Premium perfumes, delivered by Fendora',story:'We blend in Abuja.\n\nEvery bottle is sealed by hand.',accent:'#7c3aed',logoPath:`/api/media/${logo}`,bannerPath:`/api/media/${banner}`});
    const byId=new Map(page.products.map(p=>[p.id,p]));
    assert.equal(byId.get(onSale.id)?.compareAtKobo,3000000);
    assert.equal(byId.get(old.id)?.compareAtKobo,null);
    assert.equal(byId.get(onSale.id)?.badge,'new');
    assert.equal(byId.get(old.id)?.badge,null);
    assert.equal((await shops.list()).stores[0].accent,'#7c3aed');

    // Bestseller needs three verified-paid orders.
    const variant=(await db.query<{id:string}>('SELECT id FROM product_variants WHERE product_id=$1',[old.id])).rows[0].id;
    for(let i=0;i<3;i++) await db.query("INSERT INTO order_requests(id,customer_id,vendor_id,product_variant_id,quantity,state,total_kobo,accepted_total_kobo,payment_verified) VALUES($1,$2,$3,$4,1,'delivered',100,100,true)",[randomUUID(),customer.id,vendor.id,variant]);
    page=await shops.detail(slug,new URLSearchParams());
    assert.equal(page.products.find(p=>p.id===old.id)?.badge,'bestseller');

    // Branding images are public only while the store is live.
    const files=uploads(db,'ab'.repeat(32),'http://localhost');
    await assert.rejects(files.read(undefined,foreign),{code:'UNAUTHENTICATED'});
    await db.query("UPDATE vendor_applications SET status='suspended' WHERE user_id=$1",[vendor.id]);
    await assert.rejects(files.read(undefined,banner),{code:'UNAUTHENTICATED'});
  } finally {await db.close();}
});
