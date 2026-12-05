import type { Database } from './database.ts';
import { body } from './http-input.ts';
import { fail } from './identity.ts';
import { wishlist } from './wishlist.ts';
// GET /api/wishlist, POST /api/wishlist {productId}, POST /api/wishlist/remove {productId},
// POST /api/restock-alerts {productId}, POST /api/restock-alerts/cancel {productId}.
export async function wishlistResponse(req:Request,path:string[],db:Database,secret:string|undefined,headers:Headers):Promise<Response|null> {
  if(path[0]!=='wishlist'&&path[0]!=='restock-alerts') return null;
  const service=wishlist(db);
  if(req.method==='GET'&&path.length===1&&path[0]==='wishlist') return Response.json(await service.list(secret),{headers});
  if(req.method!=='POST') fail(404,'NOT_FOUND','Endpoint not found.');
  const action=path[0]==='wishlist'?(path.length===1?'add':path[1]==='remove'&&path.length===2?'remove':null):(path.length===1?'subscribe':path[1]==='cancel'&&path.length===2?'unsubscribe':null);
  if(!action) fail(404,'NOT_FOUND','Endpoint not found.');
  const input=await body(req);
  if(Object.keys(input).some(k=>k!=='productId')) fail(400,'UNKNOWN_FIELD','Unexpected request fields.');
  return Response.json(await service[action](secret,input),{headers});
}
