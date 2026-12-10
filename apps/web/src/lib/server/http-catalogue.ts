import type { Database } from './database.ts';
import { catalogue } from './catalogue.ts';
import { body } from './http-input.ts';
import { fail } from './identity.ts';
import { stores, storeProfile } from './stores.ts';
import { vendorSales } from './vendor-sales.ts';
import { promotions } from './promotions.ts';
// 'sku' is still accepted from older cached app versions but ignored: Fendora generates SKUs.
const fields=['title','description','category','imagePath','galleryPaths','sku','priceKobo','compareAtKobo','stockQuantity'];
export async function catalogueResponse(req:Request,path:string[],db:Database,secret:string|undefined,headers:Headers,settings?:{outboxKey:string;origin:string}):Promise<Response|null> {
  if(path[0]==='stores') {
    if(req.method!=='GET'||path.length>2) fail(404,'NOT_FOUND','Endpoint not found.');
    const service=stores(db);
    return Response.json(path.length===1?await service.list():await service.detail(path[1],new URL(req.url).searchParams,secret),{headers});
  }
  if(path[0]==='vendor'&&path[1]==='sales'&&path.length===2) {
    if(req.method!=='GET') fail(404,'NOT_FOUND','Endpoint not found.');
    return Response.json(await vendorSales(db).summary(secret,new URL(req.url).searchParams),{headers});
  }
  if(path[0]==='vendor'&&path[1]==='store'&&path.length===2) {
    const service=storeProfile(db);
    if(req.method==='GET') return Response.json(await service.get(secret),{headers});
    if(req.method==='POST') {
      const input=await body(req);
      if(Object.keys(input).some(k=>!['version','headline','tagline','story','accent','logoPath','bannerPath'].includes(k))) fail(400,'UNKNOWN_FIELD','Unexpected request fields.');
      return Response.json(await service.save(secret,input),{headers});
    }
    fail(404,'NOT_FOUND','Endpoint not found.');
  }
  // Promo codes and flash sales: /api/{vendor|admin}/promotions[/flash-sales[/<id>/stop]|/codes[/<id>/active]]
  if(['vendor','admin'].includes(path[0])&&path[1]==='promotions') {
    const scope=path[0] as 'vendor'|'admin',service=promotions(db),rest=path.slice(2);
    if(req.method==='GET'&&rest.length===0) return Response.json(await service.list(secret,scope),{headers});
    if(req.method==='POST') {
      const input=await body(req);
      const only=(keys:string[])=>{if(Object.keys(input).some(k=>!keys.includes(k))) fail(400,'UNKNOWN_FIELD','Unexpected request fields.');};
      if(rest.length===1&&rest[0]==='flash-sales'){only(['title','percentOff','startsAt','endsAt','productIds']);return Response.json(await service.createFlashSale(secret,scope,input),{status:201,headers});}
      if(rest.length===3&&rest[0]==='flash-sales'&&rest[2]==='stop'){only([]);return Response.json(await service.stopFlashSale(secret,scope,rest[1]),{headers});}
      if(rest.length===1&&rest[0]==='codes'){only(['code','kind','value','minSubtotalKobo','maxRedemptions','startsAt','endsAt']);return Response.json(await service.createCode(secret,scope,input),{status:201,headers});}
      if(rest.length===3&&rest[0]==='codes'&&rest[2]==='active'){only(['active']);return Response.json(await service.setCodeActive(secret,scope,rest[1],input),{headers});}
    }
    fail(404,'NOT_FOUND','Endpoint not found.');
  }
  const scope=path[0]==='products'?'public':path[1]==='products' && ['vendor','admin'].includes(path[0])?path[0] as 'vendor'|'admin':null;
  if(!scope) return null;
  const rest=path.slice(scope==='public'?1:2), service=catalogue(db,settings);
  if(req.method==='GET') {
    if(rest.length===0) return Response.json(await service.list(new URL(req.url).searchParams,secret,scope),{headers});
    if(rest.length===1) return Response.json({product:await service.detail(rest[0],secret,scope)},{headers});
  } else if(req.method==='POST' && scope!=='public') {
    const create=scope==='vendor' && rest.length===0;
    const action=rest[1];
    const mutation=rest.length===2 && (scope==='admin'?action==='review':['edit','submit','pause'].includes(action));
    if(!create && !mutation) fail(404,'NOT_FOUND','Endpoint not found.');
    const input=await body(req);
    const allowed=create?fields:action==='edit'?['version',...fields]:action==='review'?['version','decision','note']:['version'];
    if(Object.keys(input).some(k=>!allowed.includes(k))) fail(400,'UNKNOWN_FIELD','Unexpected request fields.');
    const product=create?await service.create(secret,input):await service.mutate(secret,rest[0],input,action as 'edit'|'submit'|'pause'|'review');
    return Response.json({product},{status:create?201:200,headers});
  }
  fail(404,'NOT_FOUND','Endpoint not found.');
}
