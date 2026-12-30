import {createRequire} from 'node:module'; const {chromium,devices}=createRequire(import.meta.url)('playwright');
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
const O='http://localhost:3000', PW=process.env.DEMO_PASSWORD, OUT='/home/user/shots';
const ids=JSON.parse(readFileSync('/home/user/seed/ids.json'));
const roses='a2c375ff-b3a5-4561-9633-9f7898b2f111';
const browser=await chromium.launch(); const texts=[];
async function ctxFor(email,mode='desktop'){const c=await browser.newContext(mode==='desktop'?{viewport:{width:1440,height:900}}:{...devices['iPhone 13']});if(email){const r=await c.request.post(O+'/api/auth/login',{headers:{Origin:O},data:{email,password:PW}});if(!r.ok())throw Error(await r.text());}return c;}
async function shot(page,dir,name,full=true){mkdirSync(`${OUT}/${dir}`,{recursive:true});await page.waitForTimeout(2000);await page.screenshot({path:`${OUT}/${dir}/${name}.jpg`,fullPage:full,type:'jpeg',quality:78});texts.push({name,url:page.url(),text:(await page.evaluate(()=>document.body.innerText)).replace(/\n{2,}/g,'\n').slice(0,3500)});console.log('ok',name);}
const go=async(p,u)=>{await p.goto(O+u,{waitUntil:'load'});await p.waitForTimeout(2500);};
const safe=async(label,f)=>{try{await f();}catch(e){console.log('FAIL',label,e.message.slice(0,200));}};
for(const mode of ['desktop','phone']){
 // customer cart + request builder + chat start
 let c=await ctxFor('ngozi.customer@demo.fendora.test',mode),p=await c.newPage();
 await safe('cart',async()=>{await go(p,'/product/'+roses);await p.getByRole('button',{name:'Add to cart'}).first().click();await p.waitForTimeout(1500);await go(p,'/cart');await shot(p,'customer',`cart-with-item-${mode}`);await go(p,'/orders/new');await shot(p,'customer',`order-request-builder-${mode}`);});
 await safe('gift',async()=>{await go(p,'/product/'+roses);await p.getByRole('button',{name:/Prepare as a gift/}).click();await shot(p,'customer',`product-gift-option-${mode}`,false);});
 await c.close();
 // vendor2 with pending request
 c=await ctxFor('oven.vendor@demo.fendora.test',mode);p=await c.newPage();
 await safe('v2',async()=>{await go(p,'/vendor/orders');await shot(p,'vendor',`vendor-orders-pending-request-${mode}`);await go(p,'/vendor');await shot(p,'vendor',`vendor-overview-pending-${mode}`);await go(p,'/vendor/promotions');await shot(p,'vendor',`vendor-promotions-flash-sale-${mode}`);});
 await c.close();
 // unapplied vendor onboarding + pending applicant
 c=await ctxFor('funmi.newvendor@demo.fendora.test',mode);p=await c.newPage();
 await safe('onb',async()=>{await go(p,'/vendor/onboarding');await shot(p,'vendor',`vendor-onboarding-start-${mode}`);await go(p,'/vendor');await shot(p,'vendor',`vendor-hub-not-approved-${mode}`);});
 await c.close();
 c=await ctxFor('efe.applicant@demo.fendora.test',mode);p=await c.newPage();
 await safe('onb2',async()=>{await go(p,'/vendor/onboarding');await shot(p,'vendor',`vendor-onboarding-submitted-${mode}`);});
 await c.close();
 if(mode==='phone')break;
}
// desktop-only drawers and tabs
let c=await ctxFor('bloom.vendor@demo.fendora.test'),p=await c.newPage();
await safe('edit',async()=>{await go(p,'/vendor/products');await p.getByRole('button',{name:'Edit'}).first().click();await shot(p,'vendor','vendor-product-edit-desktop');});
await safe('parcel',async()=>{await go(p,'/vendor/orders');await p.getByRole('button',{name:'Parcel checklist'}).first().click();await shot(p,'vendor','vendor-parcel-checklist-desktop');});
await safe('vpay',async()=>{await go(p,'/vendor/payments');await shot(p,'vendor','vendor-payments-desktop');});
await c.close();
c=await ctxFor('ada.admin@demo.fendora.test');p=await c.newPage();
await safe('vendors',async()=>{await go(p,'/admin/vendors');await shot(p,'admin','admin-vendors-pending-application-desktop');});
for(const [label,key] of [['awaiting-payment',ids.awaiting],['delivery-failed',ids.failed],['remedy',ids.remedy],['ready',ids.ready],['out',ids.out]]){
 await safe('drawer '+label,async()=>{await go(p,'/admin/orders');const row=p.locator('div',{hasText:'#'+key.slice(0,8).toUpperCase()}).filter({has:p.getByRole('button',{name:'Open'})}).last();await row.getByRole('button',{name:'Open'}).click();await shot(p,'admin',`admin-order-drawer-${label}-desktop`);});
}
for(const tab of ['Earnings','Payouts','Bank accounts','Reconciliation','Agreement']) await safe('payouts '+tab,async()=>{await go(p,'/admin/payouts');await p.getByRole('button',{name:tab,exact:true}).click();await shot(p,'admin',`admin-payouts-${tab.toLowerCase().replace(' ','-')}-desktop`);});
for(const tab of ['Providers & pricing','Invoices','Performance & margin','Data retention']) await safe('log '+tab,async()=>{await go(p,'/admin/logistics');await p.getByRole('button',{name:tab,exact:true}).click();await shot(p,'admin',`admin-logistics-${tab.toLowerCase().replace(/[^a-z]+/g,'-')}-desktop`);});
await c.close();
writeFileSync('/home/user/seed/interactive.json',JSON.stringify(texts,null,1));
await browser.close();
