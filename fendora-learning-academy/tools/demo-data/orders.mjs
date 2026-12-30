import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
const O='http://localhost:3000', PW=process.env.DEMO_PASSWORD, jar={};
const emails={admin:'ada.admin@demo.fendora.test',admin2:'bayo.admin@demo.fendora.test',vendor1:'bloom.vendor@demo.fendora.test',vendor2:'oven.vendor@demo.fendora.test',cust1:'ngozi.customer@demo.fendora.test',cust2:'tunde.customer@demo.fendora.test'};
async function api(who,method,path,body,raw){
 const h={'Origin':O}; if(jar[who])h.Cookie=jar[who];
 let b; if(raw){b=raw;h['Content-Type']='application/octet-stream';} else if(body!==undefined){b=JSON.stringify(body);h['Content-Type']='application/json';}
 const r=await fetch(O+'/api/'+path,{method,headers:h,body:b});
 const sc=r.headers.get('set-cookie'); if(sc)jar[who]=sc.split(';')[0];
 const t=await r.text(); let d; try{d=JSON.parse(t)}catch{d=t}
 if(!r.ok) throw Error(`${who} ${method} ${path} -> ${r.status} ${t.slice(0,300)}`);
 return d;
}
for(const [k,e] of Object.entries(emails)) await api(k,'POST','auth/login',{email:e,password:PW});
const products=(await api('cust1','GET','products?limit=50')).products;
const P=t=>products.find(p=>p.title.startsWith(t));
const zones=(await api('cust1','GET','delivery-zones')).zones, packs=(await api('cust1','GET','packaging-options')).options;
const me=(await api('admin2','GET','auth/me')).user;
const ver=async(c,id)=>(await api(c,'GET',`orders/${id}`)).order.version;
const vver=async(id)=>(await api('admin','GET',`admin/orders/${id}`)).order.version;
async function flow(c,title,target,opts={}){
 const p=P(title); const o=(await api(c,'POST','orders',{clientRequestId:randomUUID(),productVariantId:p.variantId,quantity:1})).order; const id=o.id;
 if(opts.gift) await api(c,'POST',`orders/${id}/personalise`,{version:await ver(c,id),giftDetails:opts.gift});
 if(target==='checking') return id;
 const vendor=p.vendor.name.startsWith('Bloom')?'vendor1':'vendor2';
 if(target==='declined'){await api(vendor,'POST',`vendor/orders/${id}/decline`,{version:await ver(c,id)});return id;}
 if(target==='cancelled'){await api(c,'POST',`orders/${id}/cancel`,{version:await ver(c,id)});return id;}
 await api(vendor,'POST',`vendor/orders/${id}/reserve`,{version:await ver(c,id)});
 await api(c,'POST',`orders/${id}/delivery`,{version:await ver(c,id),zoneId:zones[0].id,recipientName:'Mama Ifeoma (fictional)',phone:'08031234567',address:'House 5, Demo Close, Wuse 2, Abuja (fictional)',instructions:'Call before arriving. Fictional demo data.',landmark:'Opposite the demo pharmacy',deliveryMode:opts.mode||'standard',senderPhone:'+447700900123',...(opts.mode==='surprise'?{}:{contactBeforeArrival:'recipient'})});
 const pk=packs.find(x=>x.name==='Gift wrap')||packs[0];
 const qte=await api(c,'POST',`orders/${id}/auto-quote`,{version:await ver(c,id),packagingId:pk.id,...(opts.promo?{promoCode:opts.promo}:{})});
 if(target==='quoted') return id;
 await api(c,'POST',`orders/${id}/accept-quote`,{version:await ver(c,id),quoteId:qte.quoteId,totalKobo:qte.totalKobo});
 if(target==='awaiting') return id;
 const pay=await api('admin','POST',`admin/orders/${id}/record-payment`,{version:await vver(id),bankReference:'DEMO-TRF-'+id.slice(0,6),receivedKobo:qte.totalKobo,receiptNote:'Fictional demo bank transfer.'});
 await api('admin2','POST',`admin/orders/${id}/verify-payment`,{version:await vver(id),paymentId:pay.paymentId,bankReceiptChecked:true});
 if(target==='confirmed') return id;
 if(target==='remedy'){await api(c,'POST',`orders/${id}/request-remedy`,{version:await ver(c,id),kind:'cancellation',note:'Recipient travelling that week (fictional demo).'});return id;}
 await api(vendor,'POST',`vendor/orders/${id}/prepare`,{version:await ver(c,id),note:'Started preparing (demo).'});
 if(target==='preparing') return id;
 await api(vendor,'POST',`vendor/orders/${id}/ready`,{version:await ver(c,id),note:'Wrapped and ready (demo).'});
 if(target==='ready') return id;
 await api('admin','POST',`admin/orders/${id}/dispatch`,{version:await vver(id),note:'Rider booked (demo).',assignedTo:me.id,trackingReference:'DEMO-TRK-'+id.slice(0,4)});
 if(target==='out') return id;
 if(target==='failed'){await api('admin','POST',`admin/orders/${id}/delivery-failed`,{version:await vver(id),note:'Recipient unreachable (demo).'});return id;}
 const proof=(await api('admin','POST','uploads?purpose=proof',undefined,readFileSync('/home/user/seed/img/proof.png'))).id;
 await api('admin','POST',`admin/orders/${id}/delivered`,{version:await vver(id),note:'Handed to recipient (demo).',proofId:proof,proofChecked:true});
 return id;
}
// promotions
await api('vendor1','POST','vendor/promotions/codes',{code:'BLOOM10',kind:'percent',value:10,minSubtotalKobo:0,maxRedemptions:50,startsAt:new Date().toISOString(),endsAt:new Date(Date.now()+30*864e5).toISOString()}).catch(e=>console.log('promo',e.message));
const gift={recipientName:'Mama Ifeoma (fictional)',occasion:'Birthday',relationship:'Mother',giftMessage:'Happy birthday Mum! Love from London. (demo)'};
const ids={};
ids.delivered=await flow('cust1','Red Rose','delivered',{gift});
ids.out=await flow('cust1','Chocolate','out',{gift});
ids.ready=await flow('cust1','Abuja Family','ready');
ids.preparing=await flow('cust1','Personalised','preparing',{gift});
ids.confirmed=await flow('cust1','Lavender','confirmed');
ids.awaiting=await flow('cust1','Adire','awaiting',{mode:'surprise'});
ids.quoted=await flow('cust2','Chocolate','quoted',{promo:undefined});
ids.checking=await flow('cust2','Abuja Family','checking');
ids.declined=await flow('cust2','Personalised','declined');
ids.cancelled=await flow('cust2','Lavender','cancelled');
ids.remedy=await flow('cust2','Red Rose','remedy');
ids.failed=await flow('cust2','Adire','failed');
console.log(JSON.stringify(ids));
// review, wishlist, chat, support
await api('cust1','POST',`reviews/orders/${ids.delivered}`,{rating:5,body:'Beautiful roses and on time. My mum loved them! (fictional demo review)'}).catch(e=>console.log('review',e.message));
await api('cust1','POST','wishlist',{productId:P('Abuja Family').id}).catch(e=>console.log('wish',e.message));
await api('cust1','POST','wishlist',{productId:P('Adire').id}).catch(e=>console.log('wish',e.message));
const chat=await api('cust1','POST','chat',{storeSlug:P('Red Rose').vendor.storeSlug,productId:P('Red Rose').id,message:'Hello, can you add a small card to the bouquet?',requestId:randomUUID()}).catch(e=>console.log('chat',e.message));
if(chat){const cid=chat.conversation?.id??chat.id;if(cid)await api('vendor1','POST',`vendor/chat/${cid}/messages`,{message:'Yes, we can add a handwritten card at no extra cost.',requestId:randomUUID()}).catch(e=>console.log('chat2',e.message));}
await api('cust1','POST','support',{requestId:randomUUID(),subject:'Question about my delivery day',message:'Can the cake arrive before noon? (fictional demo)',orderId:ids.out}).catch(e=>console.log('support',e.message));
import {writeFileSync} from 'node:fs'; writeFileSync('/home/user/seed/ids.json',JSON.stringify(ids,null,1));
