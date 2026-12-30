import {readFileSync} from 'node:fs';
const O='http://localhost:3000', PW=process.env.DEMO_PASSWORD, jar={};
const ids=JSON.parse(readFileSync('/home/user/seed/ids.json'));
async function api(who,method,path,body,raw){const h={'Origin':O}; if(jar[who])h.Cookie=jar[who];let b; if(raw){b=raw;h['Content-Type']='application/octet-stream';} else if(body!==undefined){b=JSON.stringify(body);h['Content-Type']='application/json';}
 const r=await fetch(O+'/api/'+path,{method,headers:h,body:b}); const sc=r.headers.get('set-cookie'); if(sc)jar[who]=sc.split(';')[0]; const t=await r.text(); let d; try{d=JSON.parse(t)}catch{d=t} if(!r.ok) throw Error(`${who} ${method} ${path} -> ${r.status} ${t.slice(0,300)}`); return d;}
const T=async(label,f)=>{try{const r=await f();console.log('OK',label,JSON.stringify(r).slice(0,300));return r;}catch(e){console.log('ERR',label,e.message.slice(0,300));}};
for(const [k,e] of Object.entries({admin:'ada.admin@demo.fendora.test',admin2:'bayo.admin@demo.fendora.test',vendor2:'oven.vendor@demo.fendora.test'})) await api(k,'POST','auth/login',{email:e,password:PW});
const proof=(await api('admin2','POST','uploads?purpose=proof',undefined,readFileSync('/home/user/seed/img/proof.png'))).id;
await T('verify delivery',()=>api('admin2','POST',`admin/payouts/orders/${ids.delivered}/verify-delivery`,{method:'recipient_confirmed_by_call',evidenceUploadIds:[proof],evidenceChecked:true,note:'Recipient confirmed by phone (fictional demo).'}));
const mine=(await api('vendor2','GET','vendor/products')).products.map(p=>p.id);
await T('flash',()=>api('vendor2','POST','vendor/promotions/flash-sales',{title:'Weekend cake sale (demo)',percentOff:15,startsAt:new Date(Date.now()+60000).toISOString(),endsAt:new Date(Date.now()+3*864e5).toISOString(),productIds:mine.slice(0,1)}));
const p=await api('admin','GET','admin/logistics/providers'); console.log(JSON.stringify(p.providers.map(x=>({id:x.id,name:x.name,active:x.active,unconfirmed:x.unconfirmedTerms?.length,rate:!!x.activeRateCard}))));
