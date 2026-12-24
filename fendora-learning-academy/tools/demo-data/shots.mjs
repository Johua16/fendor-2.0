import {createRequire} from 'node:module'; const {chromium,devices}=createRequire(import.meta.url)('playwright');
import {writeFileSync,mkdirSync,readFileSync} from 'node:fs';
const O='http://localhost:3000', PW=process.env.DEMO_PASSWORD, OUT='/home/user/shots';
const ids=JSON.parse(readFileSync('/home/user/seed/ids.json'));
const emails={admin:'ada.admin@demo.fendora.test',vendor:'bloom.vendor@demo.fendora.test',customer:'ngozi.customer@demo.fendora.test',customer2:'tunde.customer@demo.fendora.test'};
const store='bloom-and-bow-abuja-demo-b1c478', roses='a2c375ff-b3a5-4561-9633-9f7898b2f111';
const R={
 public:[['home','/'],['shop','/shop'],['stores','/stores'],['store','/store/'+store],['product','/product/'+roses],['cart-empty','/cart'],['login','/login'],['signup','/signup'],['forgot-password','/forgot-password'],['reset-password','/reset-password'],['verify-email','/verify-email'],['password-created','/password-created'],['welcome','/welcome'],['help','/help'],['policy-terms','/policies/terms'],['policy-privacy','/policies/privacy'],['policy-refunds','/policies/refunds'],['policy-returns','/policies/returns'],['policy-vendor-agreement','/policies/vendor-agreement'],['review-access','/review-access'],['saved-signed-out','/saved'],['orders-signed-out','/orders']],
 customer:[['account','/account'],['orders','/orders'],['order-delivered','/orders/'+ids.delivered],['order-out-for-delivery','/orders/'+ids.out],['order-preparing','/orders/'+ids.preparing],['order-confirmed','/orders/'+ids.confirmed],['order-awaiting-payment','/orders/'+ids.awaiting],['checkout-awaiting-payment','/orders/'+ids.awaiting+'/checkout'],['delivery-awaiting-payment','/orders/'+ids.awaiting+'/delivery'],['delivery-delivered','/orders/'+ids.delivered+'/delivery'],['remedy-delivered','/orders/'+ids.delivered+'/remedy'],['notifications','/notifications'],['messages','/messages'],['support','/support'],['saved','/saved'],['product-signed-in','/product/'+roses],['order-new','/orders/new?product='+roses]],
 customer2:[['order-checking-availability','/orders/'+ids.checking],['order-reserved-quoted','/orders/'+ids.quoted],['checkout-quoted','/orders/'+ids.quoted+'/checkout'],['order-unavailable','/orders/'+ids.declined],['order-cancelled','/orders/'+ids.cancelled],['order-remedy-requested','/orders/'+ids.remedy],['remedy-requested','/orders/'+ids.remedy+'/remedy'],['order-delivery-failed','/orders/'+ids.failed],['orders-list','/orders']],
 vendor:[['vendor-overview','/vendor'],['vendor-orders','/vendor/orders'],['vendor-products','/vendor/products'],['vendor-product-new','/vendor/products/new'],['vendor-messages','/vendor/messages'],['vendor-customers','/vendor/customers'],['vendor-analytics','/vendor/analytics'],['vendor-payments','/vendor/payments'],['vendor-promotions','/vendor/promotions'],['vendor-sales','/vendor/sales'],['vendor-settings','/vendor/settings'],['vendor-store','/vendor/store'],['vendor-onboarding','/vendor/onboarding']],
 admin:[['admin-overview','/admin'],['admin-activity','/admin/activity'],['admin-vendors','/admin/vendors'],['admin-products','/admin/products'],['admin-orders','/admin/orders'],['admin-support','/admin/support'],['admin-reviews','/admin/reviews'],['admin-messages','/admin/messages'],['admin-operations','/admin/operations'],['admin-logistics','/admin/logistics'],['admin-payouts','/admin/payouts'],['admin-pricing','/admin/pricing'],['admin-promotions','/admin/promotions']],
};
const only=process.argv[2];
const browser=await chromium.launch();
async function login(ctx,who){const r=await ctx.request.post(O+'/api/auth/login',{headers:{Origin:O},data:{email:emails[who],password:PW}});if(!r.ok())throw Error('login '+who+await r.text());}
const inventory=[];
for(const [role,routes] of Object.entries(R)){
 if(only&&role!==only)continue;
 for(const mode of ['desktop','phone']){
  const ctx=await browser.newContext(mode==='desktop'?{viewport:{width:1440,height:900},deviceScaleFactor:1}:{...devices['iPhone 13']});
  if(role!=='public')await login(ctx,role);
  const page=await ctx.newPage();
  for(const [name,path] of routes){
   try{
    await page.goto(O+path,{waitUntil:'load',timeout:60000});
    await page.waitForTimeout(3000);
    const dir=`${OUT}/${role.startsWith('customer')||role==='public'?'customer':role}`;mkdirSync(dir,{recursive:true});
    await page.screenshot({path:`${dir}/${name}-${mode}.jpg`,fullPage:true,type:'jpeg',quality:78});
    if(mode==='desktop'){
     const info=await page.evaluate(()=>{const vis=e=>!!(e.offsetWidth||e.offsetHeight);const t=s=>[...document.querySelectorAll(s)].filter(vis).map(e=>(e.innerText||e.getAttribute('aria-label')||e.getAttribute('placeholder')||e.value||'').trim().replace(/\s+/g,' ').slice(0,120)).filter(Boolean);
      return {url:location.pathname+location.search,title:document.title,h:t('h1,h2,h3'),buttons:t('button'),links:t('main a, nav a, aside a'),inputs:[...document.querySelectorAll('input,select,textarea')].filter(vis).map(e=>(e.labels?.[0]?.innerText||e.getAttribute('aria-label')||e.name||e.placeholder||e.type).trim().replace(/\s+/g,' ').slice(0,80)),status:t('[role=status],[role=alert],em,[data-status]').slice(0,40),text:document.body.innerText.replace(/\n{2,}/g,'\n').slice(0,4000)};});
     inventory.push({role,name,path,...info});
    }
    console.log('ok',role,mode,name);
   }catch(e){console.log('FAIL',role,mode,name,e.message.slice(0,150));}
  }
  await ctx.close();
 }
}
writeFileSync(`/home/user/seed/pages-${only||'all'}.json`,JSON.stringify(inventory,null,1));
await browser.close();
