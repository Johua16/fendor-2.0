import {readFileSync} from 'node:fs';
const O='http://localhost:3000', PW=process.env.DEMO_PASSWORD, jar={};
const ids=JSON.parse(readFileSync('/home/user/seed/ids.json'));
async function api(who,method,path,body,raw){
 const h={'Origin':O}; if(jar[who])h.Cookie=jar[who];
 let b; if(raw){b=raw;h['Content-Type']='application/octet-stream';} else if(body!==undefined){b=JSON.stringify(body);h['Content-Type']='application/json';}
 const r=await fetch(O+'/api/'+path,{method,headers:h,body:b}); const sc=r.headers.get('set-cookie'); if(sc)jar[who]=sc.split(';')[0];
 const t=await r.text(); let d; try{d=JSON.parse(t)}catch{d=t} if(!r.ok) throw Error(`${who} ${method} ${path} -> ${r.status} ${t.slice(0,300)}`); return d;
}
const T=async(label,f)=>{try{const r=await f();console.log('OK',label,JSON.stringify(r).slice(0,200));return r;}catch(e){console.log('ERR',label,e.message.slice(0,300));}};
for(const [k,e] of Object.entries({admin:'ada.admin@demo.fendora.test',vendor1:'bloom.vendor@demo.fendora.test',vendor2:'oven.vendor@demo.fendora.test'})) await api(k,'POST','auth/login',{email:e,password:PW});
// pending vendor application + unapplied vendor
for(const [k,name,email,apply] of [['v3','Efe Hampers (demo applicant)','efe.applicant@demo.fendora.test',true],['v4','Funmi New Vendor (demo)','funmi.newvendor@demo.fendora.test',false]]){
 await T('signup '+k,()=>api(k,'POST','auth/signup',{email,password:PW,fullName:name,accountType:'vendor',acceptedTerms:true}));
}
import pg from '/home/user/fendor-2.0/apps/web/node_modules/pg/esm/index.mjs';
const db=new pg.Pool({connectionString:process.env.DEMO_DATABASE_URL});
await db.query("UPDATE users SET email_verified_at=now() WHERE email LIKE '%@demo.fendora.test' AND email_verified_at IS NULL");
await api('v3','POST','auth/login',{email:'efe.applicant@demo.fendora.test',password:PW});
await T('profile v3',()=>api('v3','POST','auth/profile',{dateOfBirth:'1988-02-01',phone:'08035550000'}));
await T('apply v3',()=>api('v3','POST','vendor/application',{businessName:'Efe Hampers (demo applicant)',businessLocation:'7 Sample Road, Jabi, Abuja',country:'NG',registrationNumber:'RC-DEMO-777',accountType:'company',acceptedTerms:true}));
// logistics shipment
const prov=await T('providers',()=>api('admin','GET','admin/logistics/providers'));
if(prov?.providers?.[0]) await T('open shipment',()=>api('admin','POST',`admin/logistics/orders/${ids.confirmed}/shipment`,{providerId:prov.providers[0].id}));
// payouts: vendor bank account + delivery verification
await T('banks',()=>api('vendor1','GET','vendor/payouts/banks'));
await T('vendor account',async()=>{const b=(await api('vendor1','GET','vendor/payouts/banks')).banks[0];return api('vendor1','POST','vendor/payouts/account',{bankCode:b.code,accountNumber:'0123456789',accountName:'Bloom and Bow Abuja Demo'});});
const proof=(await api('admin','POST','uploads?purpose=proof',undefined,readFileSync('/home/user/seed/img/proof.png'))).id;
await T('verify delivery',()=>api('admin','POST',`admin/payouts/orders/${ids.delivered}/verify-delivery`,{method:'recipient_confirmed_by_call',evidenceUploadIds:[proof],evidenceChecked:true,note:'Recipient confirmed by phone (fictional demo).'}));
// flash sale by vendor2
await T('flash',()=>api('vendor2','POST','vendor/promotions/flash-sales',{title:'Weekend cake sale (demo)',percentOff:15,startsAt:new Date().toISOString(),endsAt:new Date(Date.now()+3*864e5).toISOString(),productIds:[]}));
await db.end();
