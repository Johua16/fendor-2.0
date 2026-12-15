import type {Database} from './database.ts';
import {actor} from './catalogue.ts';
import {fail} from './identity.ts';
import {integer,audit} from './operations-common.ts';
// Founder decision 2026-12-15: replaces dated selling windows. Vendors are open by default (no row)
// and switch themselves to closed in Settings; closed vendors cannot receive new order requests.
export function vendorStoreStatus(db:Database) {
 return {
  async read(secret:string|undefined) {
   return db.transaction(async tx=>{const by=await actor(tx,secret,'vendor');
    const row=(await tx.query<{accepting_orders:boolean;version:number;updated_at:Date}>('SELECT accepting_orders,version,updated_at FROM vendor_store_status WHERE user_id=$1',[by])).rows[0];
    return {open:row?row.accepting_orders:true,version:row?.version??0,updatedAt:row?.updated_at??null};});
  },
  async save(secret:string|undefined,input:Record<string,unknown>) {
   if(typeof input.open!=='boolean') fail(400,'INVALID_INPUT','Choose open or closed.');
   const open=input.open as boolean,version=integer(input.version);
   return db.transaction(async tx=>{const by=await actor(tx,secret,'vendor');
    const old=(await tx.query<{version:number}>('SELECT version FROM vendor_store_status WHERE user_id=$1 FOR UPDATE',[by])).rows[0];
    if(version!==(old?.version??0)) fail(409,'STALE_VERSION','Reload the page and try again.');
    await tx.query('INSERT INTO vendor_store_status(user_id,accepting_orders,version,updated_at) VALUES($1,$2,1,now()) ON CONFLICT(user_id) DO UPDATE SET accepting_orders=$2,version=vendor_store_status.version+1,updated_at=now()',[by,open]);
    await audit(tx,by,by,open?'vendor_store_opened':'vendor_store_closed',open?'Vendor opened their store for orders':'Vendor closed their store for orders');
    return {open,version:version+1};});
  },
 };
}
