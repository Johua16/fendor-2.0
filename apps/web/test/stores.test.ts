import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { testDatabase } from './database.ts';
import { migrate, checkDatabase } from '../src/lib/server/migrations.ts';
import { catalogue } from '../src/lib/server/catalogue.ts';
import { stores } from '../src/lib/server/stores.ts';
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
    const vendor=await account(db,'vendor'),quiet=await account(db,'vendor','Quiet Shop'),admin=await account(db,'admin');
    const slug=storeSlug('Mama’s Cakes & Gifts',vendor.id);
    const empty=await shops.detail(slug,new URLSearchParams());
    assert.deepEqual(empty.store,{name:'Mama’s Cakes & Gifts',slug,verifiedSince:'2026-11-02T10:00:00.000Z'});
    assert.equal(empty.products.length,0);
    assert.equal((await shops.detail(storeSlug('Quiet Shop',quiet.id),new URLSearchParams())).store.name,'Quiet Shop');
    assert.deepEqual((await shops.list()).stores,[],'directory lists only stores with live products');

    const product=await api.create(vendor.secret,input);
    await api.mutate(vendor.secret,product.id,{version:0},'submit');
    assert.equal((await shops.detail(slug,new URLSearchParams())).products.length,0,'unapproved listings stay hidden');
    await api.mutate(admin.secret,product.id,{version:1,decision:'approved',note:'Reviewed content and image'},'review');

    const page=await shops.detail(slug,new URLSearchParams());
    assert.deepEqual(page.products.map(p=>p.id),[product.id]);
    assert.deepEqual(page.products[0].vendor,{name:'Mama’s Cakes & Gifts',storeSlug:slug});
    assert.deepEqual((await api.detail(product.id)).vendor,{name:'Mama’s Cakes & Gifts',storeSlug:slug});
    const serialised=JSON.stringify([page,await shops.list()]);
    for(const secret of [vendor.id,'Private Close','RC-SECRET-1','@example.com','stockQuantity','sku']) assert.equal(serialised.includes(secret),false,secret);
    assert.deepEqual((await shops.list()).stores,[{name:'Mama’s Cakes & Gifts',slug,verifiedSince:'2026-11-02T10:00:00.000Z',productCount:1}]);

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
