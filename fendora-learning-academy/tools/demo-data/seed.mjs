// Fictional demo data for the Fendora audit. Local database only.
import {readFileSync} from 'node:fs';
import pg from '/home/user/fendor-2.0/apps/web/node_modules/pg/esm/index.mjs';
const O='http://localhost:3000', db=new pg.Pool({connectionString:process.env.DEMO_DATABASE_URL});
const PW=process.env.DEMO_PASSWORD;
const jar={};
async function api(who,method,path,body,raw){
 const h={'Origin':O}; if(jar[who])h.Cookie=jar[who];
 let b; if(raw){b=raw;h['Content-Type']='application/octet-stream';} else if(body!==undefined){b=JSON.stringify(body);h['Content-Type']='application/json';}
 const r=await fetch(O+'/api/'+path,{method,headers:h,body:b});
 const sc=r.headers.get('set-cookie'); if(sc){jar[who]=sc.split(';')[0];}
 const t=await r.text(); let d; try{d=JSON.parse(t)}catch{d=t}
 if(!r.ok) throw Error(`${who} ${method} ${path} -> ${r.status} ${t.slice(0,300)}`);
 return d;
}
const q=(s,v)=>db.query(s,v).then(r=>r.rows);
const users={
 admin:['Ada Okafor (demo admin)','ada.admin@demo.fendora.test','customer'],
 admin2:['Bayo Adeyemi (demo admin)','bayo.admin@demo.fendora.test','customer'],
 vendor1:['Chiamaka Eze (demo vendor)','bloom.vendor@demo.fendora.test','vendor'],
 vendor2:['Dapo Bello (demo vendor)','oven.vendor@demo.fendora.test','vendor'],
 cust1:['Ngozi Diaspora (demo customer)','ngozi.customer@demo.fendora.test','customer'],
 cust2:['Tunde London (demo customer)','tunde.customer@demo.fendora.test','customer'],
};
const step=process.argv[2]||'all';
if(step==='all'||step==='users'){
 for(const [k,[name,email,type]] of Object.entries(users)){
  await api(k,'POST','auth/signup',{email,password:PW,fullName:name,accountType:type,acceptedTerms:true});
 }
 await q("UPDATE users SET email_verified_at=now() WHERE email LIKE '%@demo.fendora.test'");
 await q("INSERT INTO user_roles(user_id,role) SELECT id,'admin' FROM users WHERE email IN ('ada.admin@demo.fendora.test','bayo.admin@demo.fendora.test') ON CONFLICT DO NOTHING");
 for(const k of Object.keys(users)) await api(k,'POST','auth/login',{email:users[k][1],password:PW});
 for(const [k,biz,loc] of [['vendor1','Bloom & Bow Abuja (demo)','Plot 12 Demo Crescent, Wuse 2, Abuja'],['vendor2','Golden Oven Cakes (demo)','14 Example Street, Garki, Abuja']]){
  await api(k,'POST','auth/profile',{dateOfBirth:'1990-05-14',phone:'08030000000'});
  await api(k,'POST','vendor/application',{businessName:biz,businessLocation:loc,country:'NG',registrationNumber:'BN-DEMO-0001',accountType:'individual',acceptedTerms:true});
 }
 const apps=await api('admin','GET','admin/vendor-applications');
 for(const a of apps.applications) await api('admin','POST',`admin/vendor-applications/${a.id}/review`,{decision:'approved',note:'Demo approval: identity checked (fictional).'});
 console.log('users ok');
}
for(const k of Object.keys(users)) if(!jar[k]) await api(k,'POST','auth/login',{email:users[k][1],password:PW});
if(step==='all'||step==='catalogue'){
 const zone=await api('admin','POST','admin/delivery-zones',{name:'Wuse',state:'FCT',city:'Abuja'});
 const zone2=await api('admin','POST','admin/delivery-zones',{name:'Maitama',state:'FCT',city:'Abuja'});
 await api('admin','POST','admin/standard-prices',{kind:'zone',id:zone.id,priceKobo:500000,previousPriceKobo:null});
 await api('admin','POST','admin/standard-prices',{kind:'zone',id:zone2.id,priceKobo:600000,previousPriceKobo:null});
 for(const [n,p] of [['No packaging',0],['Gift wrap',200000],['Premium gift box',450000]]) await api('admin','POST','admin/packaging-options',{name:n,priceKobo:p}).catch(e=>console.log(e.message));
 const up=async(who,f,purpose='product')=>(await api(who,'POST','uploads?purpose='+purpose,undefined,readFileSync('/home/user/seed/img/'+f+'.png'))).id;
 const prods=[
  ['vendor1','roses','Red Rose Celebration Bouquet','Twenty-four fresh red roses hand-tied with greenery and a satin ribbon. Fictional demo listing.','flowers',3500000,4000000,8],
  ['vendor1','candle','Lavender Calm Candle Set','Three hand-poured soy candles in lavender, vanilla and cedar. Fictional demo listing.','home',1800000,null,15],
  ['vendor1','scarf','Adire Silk Scarf','Hand-dyed adire silk scarf in indigo and gold. Fictional demo listing.','fashion',2500000,null,4],
  ['vendor2','cake','Chocolate Celebration Cake','Two-tier chocolate sponge with ganache and a piped message. Fictional demo listing.','cakes',2800000,null,6],
  ['vendor2','hamper','Abuja Family Hamper','Wine, biscuits, chocolates and fruit in a woven basket. Fictional demo listing.','hampers',6500000,7200000,5],
  ['vendor2','mug','Personalised Name Mug','Ceramic mug printed with the recipient’s name. Fictional demo listing.','personalised-gifts',900000,null,20],
 ];
 for(const [v,img,title,description,category,priceKobo,compareAtKobo,stockQuantity] of prods){
  const id=await up(v,img);
  const p=(await api(v,'POST','vendor/products',{title,description,category,imagePath:`/api/media/${id}`,priceKobo,compareAtKobo,stockQuantity})).product;
  await api(v,'POST',`vendor/products/${p.id}/submit`,{version:p.version});
 }
 const st=await api('vendor1','GET','vendor/store');
 const logo=await up('vendor1','logo'),banner=await up('vendor1','banner');
 await api('vendor1','POST','vendor/store',{version:st.version??st.store?.version??0,headline:'Flowers and keepsakes for every Abuja celebration',tagline:'Same-day blooms (demo)',story:'Bloom & Bow is a fictional demo florist used to illustrate Fendora storefronts.',accent:'#c2185b',logoPath:`/api/media/${logo}`,bannerPath:`/api/media/${banner}`}).catch(e=>console.log('store',e.message));
 console.log('catalogue ok');
}
await db.end();
