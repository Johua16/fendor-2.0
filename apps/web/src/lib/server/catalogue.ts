import { randomUUID } from 'node:crypto';
import type { Database, Sql } from './database.ts';
import { fail, text } from './identity.ts';
import { digest } from './security.ts';
import { notify, notifyAdmins } from './notifications.ts';
import { storeSlug } from '../store-slug.ts';
import { flashSaleSql, parseFlashSale, salePrice, type FlashSaleInfo } from '../promotion-pricing.ts';

export function uuid(value: unknown): string {
  if(typeof value!=='string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) fail(400,'INVALID_INPUT','Invalid ID.');
  return value.toLowerCase();
}
function integer(value: unknown, name:string, min=0, max=2147483647): number {
  if(typeof value!=='number' || !Number.isSafeInteger(value) || value<min || value>max) fail(400,'INVALID_INPUT',`Check ${name}.`);
  return value;
}
export const categories=['flowers','cakes','hampers','personalised-gifts','fashion','home','other'] as const;
function content(input:Record<string,unknown>) {
  const title=text(input.title,'title',2,160), description=text(input.description,'description',10,4000);
  const category=text(input.category,'category');
  if(!categories.includes(category as typeof categories[number])) fail(400,'INVALID_INPUT','Choose a supported category.');
  const imagePath=input.imagePath===null ? null : text(input.imagePath,'image path',1,300);
  // Only controlled, same-origin media. Never fetch arbitrary vendor URLs or render uploaded HTML/SVG.
  if(imagePath && !/^\/media\/catalogue\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(imagePath) && !/^\/api\/media\/[0-9a-f-]{36}$/.test(imagePath)) fail(400,'INVALID_INPUT','Use an approved catalogue media path.');
  const priceKobo=integer(input.priceKobo,'price',1,Number.MAX_SAFE_INTEGER);
  // Optional "was" price for a crossed-out sale price. Display only; it must be above the current price.
  const compareAtKobo=input.compareAtKobo===undefined||input.compareAtKobo===null?null:integer(input.compareAtKobo,'original price',1,Number.MAX_SAFE_INTEGER);
  if(compareAtKobo!==null&&compareAtKobo<=priceKobo) fail(400,'INVALID_INPUT','The original price must be higher than the selling price.');
  return {title,description,category,imagePath,sku:text(input.sku,'SKU',1,80),priceKobo,compareAtKobo,stockQuantity:integer(input.stockQuantity,'stock')};
}
export async function actor(tx:Sql,secret:string|undefined,role:'admin'|'vendor'|'customer') {
  if(!secret || !/^[A-Za-z0-9_-]{43}$/.test(secret)) fail(401,'UNAUTHENTICATED','Sign in to continue.');
  const user=(await tx.query<{id:string;verified:boolean;allowed:boolean}>(`SELECT u.id,u.email_verified_at IS NOT NULL AS verified,
    EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role=$3) AS allowed
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>$2`,[digest(secret),new Date(),role])).rows[0];
  if(!user) fail(401,'UNAUTHENTICATED','Sign in to continue.');
  if(!user.verified || !user.allowed) fail(403,'FORBIDDEN','Verified account with appropriate access required.');
  if(role==='vendor') await approvedVendor(tx,user.id);
  return user.id;
}
async function approvedVendor(tx:Sql,id:string) {
  // Hold approval stable until the write commits; suspension locks the same row.
  const application=(await tx.query<{status:string}>('SELECT status FROM vendor_applications WHERE user_id=$1 FOR SHARE',[id])).rows[0];
  if(application?.status!=='approved') fail(403,'VENDOR_NOT_APPROVED','Approved vendor access required.');
}
export const publicGate=`p.status='approved' AND EXISTS(SELECT 1 FROM vendor_applications a WHERE a.user_id=p.vendor_user_id AND a.status='approved')
 AND EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=p.vendor_user_id AND r.role='vendor')`;
export const columns=`p.id,p.vendor_user_id,p.title,p.description,p.category,p.image_path,p.status,p.version,p.review_note,
 v.id AS variant_id,v.sku,v.price_kobo,v.compare_at_kobo,v.stock_quantity,v.reserved_quantity,p.created_at,
 (SELECT va.business_name FROM vendor_applications va WHERE va.user_id=p.vendor_user_id) AS vendor_name,
 ${flashSaleSql('now()')} AS flash_sale`;
export type Row=Record<string,unknown>&{id:string;vendor_user_id:string;vendor_name:string|null;title:string;description:string;category:string;image_path:string|null;status:string;version:number;review_note:string|null;variant_id:string;sku:string;price_kobo:string|number;compare_at_kobo:string|number|null;created_at:Date|string;stock_quantity:number;reserved_quantity:number;flash_sale?:unknown};
// Founder-facing storefront change 2026-12-01: public products name their approved vendor and link to its store.
// Only the business name and store slug are public; contact, address and registration details stay private.
type PublicProduct={id:string;title:string;description:string;category:string;imagePath:string|null;variantId:string;priceKobo:number;compareAtKobo:number|null;currency:string;availability:string;vendor:{name:string;storeSlug:string};flashSale:FlashSaleInfo|null};
type ManagedProduct=PublicProduct&{status:string;version:number;reviewNote:string|null;sku:string;stockQuantity:number;reservedQuantity:number};
// Public listings say only whether any unreserved stock is left; quantities stay private.
export function availability(row:{stock_quantity:number;reserved_quantity:number}):'confirmation_required'|'out_of_stock' {
  return Number(row.stock_quantity)-Number(row.reserved_quantity)>0?'confirmation_required':'out_of_stock';
}
export function present(row:Row,internal:true):ManagedProduct;
export function present(row:Row,internal?:false):PublicProduct;
export function present(row:Row,internal:boolean):PublicProduct|ManagedProduct;
export function present(row:Row,internal=false):PublicProduct|ManagedProduct {
  const base=Number(row.price_kobo),flashSale=parseFlashSale(row.flash_sale);
  const product={id:row.id,title:row.title,description:row.description,category:row.category,imagePath:row.image_path,
    variantId:row.variant_id,priceKobo:base,compareAtKobo:row.compare_at_kobo!==null&&row.compare_at_kobo!==undefined&&Number(row.compare_at_kobo)>base?Number(row.compare_at_kobo):null,currency:'NGN',availability:availability(row),
    vendor:{name:row.vendor_name??'Fendora vendor',storeSlug:storeSlug(row.vendor_name??'',row.vendor_user_id)},flashSale};
  // Vendors and admins edit the base price, so they see it unchanged alongside any live sale.
  if(internal) return {...product,status:row.status,version:row.version,reviewNote:row.review_note,sku:row.sku,stockQuantity:row.stock_quantity,reservedQuantity:row.reserved_quantity};
  // Customers see the flash price with the regular price crossed out. Order requests snapshot the
  // same price on the server (orders.ts), so what is shown is what is quoted.
  return flashSale?{...product,priceKobo:salePrice(base,flashSale.percentOff),compareAtKobo:base}:product;
}
async function get(tx:Sql,id:string):Promise<Row> {
  const row=(await tx.query<Row>(`SELECT ${columns} FROM products p JOIN product_variants v ON v.product_id=p.id WHERE p.id=$1`,[id])).rows[0];
  if(!row) fail(404,'NOT_FOUND','Product not found.');
  return row;
}
type NotificationSettings={outboxKey:string;origin:string};
export const sortOrders=['default','newest','popular','price_asc','price_desc','rating'] as const;
const MAX_SORTED_OFFSET=9950;
async function ratingSummaryExists(tx:Sql) {
  // Unqualified so it follows search_path (tests run in their own schema).
  return Boolean((await tx.query<{found:boolean}>(`SELECT to_regclass('product_rating_summary') IS NOT NULL AS found`)).rows[0]?.found);
}
export function catalogue(db:Database,notifications?:NotificationSettings) {
  async function audit(tx:Sql,id:string,by:string,from:string|null,to:string,version:number,note:string) {
    const eventId=randomUUID();
    await tx.query('INSERT INTO product_events(id,product_id,actor_id,from_status,to_status,product_version,note) VALUES($1,$2,$3,$4,$5,$6,$7)',[eventId,id,by,from,to,version,note]);
    return eventId;
  }
  async function mutate(secret:string|undefined,id:string,input:Record<string,unknown>,action:'edit'|'submit'|'pause'|'review') {
    uuid(id); const version=integer(input.version,'version');
    const edited=action==='edit'?content(input):undefined;
    return db.transaction(async tx=>{
      const by=await actor(tx,secret,action==='review'?'admin':'vendor');
      if(action!=='review') await tx.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[by]);
      // Lock vendor before product, consistently with vendor writes and suspension.
      if(action==='review') {
        const owner=(await tx.query<{vendor_user_id:string}>('SELECT vendor_user_id FROM products WHERE id=$1',[id])).rows[0];
        if(!owner) fail(404,'NOT_FOUND','Product not found.');
        if(owner.vendor_user_id===by) fail(403,'SELF_REVIEW','You cannot review your own product.');
        await approvedVendor(tx,owner.vendor_user_id);
      }
      await tx.query('SELECT id FROM products WHERE id=$1 FOR UPDATE',[id]);
      const old=await get(tx,id);
      if(action!=='review' && old.vendor_user_id!==by) fail(404,'NOT_FOUND','Product not found.');
      if(old.version!==version) fail(409,'STALE_VERSION','Product changed. Reload before saving.');
      let status=old.status, note='';
      if(edited) {
        if(edited.imagePath?.startsWith('/api/media/') && !(await tx.query("SELECT id FROM uploads WHERE id=$1 AND owner_id=$2 AND purpose='product' AND status<>'rejected'",[edited.imagePath.split('/').pop(),by])).rows.length) fail(400,'IMAGE_REQUIRED','Owned product image required.');
        if(old.reserved_quantity>0) fail(409,'ACTIVE_RESERVATIONS','Product has active reservations. Contact Fendor before editing.');
        // Founder decision 2026-12-01: vendors manage their own listings. A live or paused
        // listing keeps its state after an edit; one Fendora took down returns to draft.
        if(old.status==='approved'&&!edited.imagePath) fail(400,'IMAGE_REQUIRED','Live products need an image.');
        status=['approved','paused'].includes(old.status)?old.status:'draft';
        note=status==='approved'?'Vendor edited live listing':'Product edited';
        if(status==='approved'&&edited.imagePath?.startsWith('/api/media/')) await tx.query("UPDATE uploads SET status='approved' WHERE id=$1 AND owner_id=$2 AND purpose='product' AND status='pending'",[edited.imagePath.split('/').pop(),by]);
        await tx.query('UPDATE products SET title=$2,description=$3,category=$4,image_path=$5 WHERE id=$1',[id,edited.title,edited.description,edited.category,edited.imagePath]);
        const conflict=(await tx.query('SELECT id FROM product_variants WHERE vendor_user_id=$1 AND sku=$2 AND product_id<>$3',[by,edited.sku,id])).rows.length;
        if(conflict) fail(409,'SKU_EXISTS','SKU already belongs to another product.');
        await tx.query('UPDATE product_variants SET sku=$2,price_kobo=$3,stock_quantity=$4,compare_at_kobo=$5 WHERE product_id=$1',[id,edited.sku,edited.priceKobo,edited.stockQuantity,edited.compareAtKobo]);
      } else if(action==='submit') {
        // 'submit' now publishes directly. A listing Fendora took down (rejected) must be edited first.
        if(old.status==='rejected') fail(409,'TAKEN_DOWN','Fendora took this listing down. Edit it to address the note, then publish again.');
        if(!['draft','paused','under_review'].includes(old.status)) fail(409,'INVALID_STATE','Product cannot be published in its current state.');
        if(!old.image_path) fail(400,'IMAGE_REQUIRED','Add a product image before publishing.');
        if(old.image_path.startsWith('/api/media/')) {
          const media=old.image_path.split('/').pop();
          if(!(await tx.query("SELECT id FROM uploads WHERE id=$1 AND owner_id=$2 AND purpose='product' AND status<>'rejected'",[media,by])).rows.length) fail(409,'IMAGE_REJECTED','Upload a new product image before publishing.');
          // Images are decoded and re-encoded on upload; publishing makes the vendor's own image public.
          await tx.query("UPDATE uploads SET status='approved' WHERE id=$1 AND owner_id=$2 AND purpose='product' AND status='pending'",[media,by]);
        }
        status='approved'; note=old.status==='paused'?'Vendor republished listing':'Vendor published listing';
      } else if(action==='pause') {
        if(!['approved','under_review'].includes(old.status)) fail(409,'INVALID_STATE','Only live or pending products can be paused.');
        status='paused'; note='Vendor paused listing';
      } else {
        const decision=text(input.decision,'decision'); note=text(input.note,'review note',1,1000);
        if(!['approved','rejected','paused'].includes(decision)) fail(400,'INVALID_INPUT','Invalid decision.');
        // Admin no longer gates publishing; it can take a listing down (rejected), pause a live one,
        // or approve a legacy under-review listing.
        const from:Record<string,string[]>={approved:['under_review'],rejected:['draft','under_review','approved','paused'],paused:['approved']};
        if(!from[decision].includes(old.status)) fail(409,'INVALID_STATE','Review does not match the current state.');
        status=decision;
      }
      await tx.query('UPDATE products SET status=$2,version=version+1,review_note=$3,updated_at=now() WHERE id=$1',[id,status,action==='review'?note:null]);
      const eventId=await audit(tx,id,by,old.status,status,version+1,note);
      // Admins are told about every publish in the app (no email) and can watch it in Live activity.
      if(notifications&&action==='submit')await notifyAdmins(tx,`product-published:${eventId}`,'Vendor published a product',`${old.vendor_name??'A vendor'} published "${old.title}". It is live now; open Products to take it down if needed.`,notifications.outboxKey,notifications.origin,'/admin/products',false);
      if(notifications&&action==='review')await notify(tx,old.vendor_user_id,`product-review:${eventId}`,'Fendora product listing update',`Fendora marked "${old.title}" as ${status==='rejected'?'taken down':status.replaceAll('_',' ')}. Open Products to read the note.`,notifications.outboxKey,notifications.origin,true,'/vendor/products');
      return present(await get(tx,id),true);
    });
  }
  return {
    async create(secret:string|undefined,input:Record<string,unknown>) {
      const data=content(input);
      return db.transaction(async tx=>{
        const by=await actor(tx,secret,'vendor');
        if(data.imagePath?.startsWith('/api/media/') && !(await tx.query("SELECT id FROM uploads WHERE id=$1 AND owner_id=$2 AND purpose='product'",[data.imagePath.split('/').pop(),by])).rows.length) fail(400,'IMAGE_REQUIRED','Owned product image required.');
        // Serialize creates/edits for a vendor's SKU uniqueness and predictable conflicts.
        await tx.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[by]);
        if((await tx.query('SELECT id FROM product_variants WHERE vendor_user_id=$1 AND sku=$2',[by,data.sku])).rows.length) fail(409,'SKU_EXISTS','SKU already exists.');
        const id=randomUUID();
        await tx.query('INSERT INTO products(id,vendor_user_id,title,description,category,image_path) VALUES($1,$2,$3,$4,$5,$6)',[id,by,data.title,data.description,data.category,data.imagePath]);
        await tx.query('INSERT INTO product_variants(id,product_id,vendor_user_id,sku,price_kobo,stock_quantity,compare_at_kobo) VALUES($1,$2,$3,$4,$5,$6,$7)',[randomUUID(),id,by,data.sku,data.priceKobo,data.stockQuantity,data.compareAtKobo]);
        await audit(tx,id,by,null,'draft',0,'Product created');
        return present(await get(tx,id),true);
      });
    },
    mutate,
    async detail(id:string,secret?:string,scope:'public'|'vendor'|'admin'='public') {
      uuid(id);
      return db.transaction(async tx=>{
        const by=scope==='public'?undefined:await actor(tx,secret,scope);
        const row=(await tx.query<Row>(`SELECT ${columns} FROM products p JOIN product_variants v ON v.product_id=p.id WHERE p.id=$1 ${scope==='public'?`AND ${publicGate}`:scope==='vendor'?'AND p.vendor_user_id=$2':''}` ,scope==='vendor'?[id,by]:[id])).rows[0];
        if(!row) fail(404,'NOT_FOUND','Product not found.');
        return present(row,scope!=='public');
      });
    },
    async list(query:URLSearchParams,secret?:string,scope:'public'|'vendor'|'admin'='public') {
      const allowed=['limit','after','category','q','status','sort','minPriceKobo','maxPriceKobo','minRating'];
      if([...query.keys()].some(k=>!allowed.includes(k)||query.getAll(k).length!==1)) fail(400,'INVALID_INPUT','Unsupported or repeated query parameter.');
      const raw=query.get('limit')??'20';
      if(!/^\d+$/.test(raw)) fail(400,'INVALID_INPUT','Invalid page size.');
      const limit=integer(Number(raw),'limit',1,50);
      const sort=query.get('sort')??'default';
      if(!(sortOrders as readonly string[]).includes(sort)) fail(400,'INVALID_INPUT','Invalid sort order.');
      // The default order pages by product id; the other orders page by position (capped) because
      // their keys (price, rating, sales) are not unique.
      const after=query.get('after');
      let afterId:string|null=null, offset=0;
      if(after && sort==='default') afterId=uuid(after);
      else if(after) { if(!/^\d{1,4}$/.test(after)) fail(400,'INVALID_INPUT','Invalid page cursor.'); offset=Number(after); }
      const category=query.get('category'); if(category && !categories.includes(category as typeof categories[number])) fail(400,'INVALID_INPUT','Invalid category.');
      const search=(query.get('q')??'').trim(); if(search.length>100) fail(400,'INVALID_INPUT','Search too long.');
      const status=query.get('status');
      if(status && (scope==='public'||!['draft','under_review','approved','paused','rejected'].includes(status))) fail(400,'INVALID_INPUT','Invalid status filter.');
      const money=(name:string)=>{const v=query.get(name); if(v===null||v==='') return null; if(!/^\d{1,15}$/.test(v)) fail(400,'INVALID_INPUT','Invalid price filter.'); return Number(v);};
      const minPrice=money('minPriceKobo'), maxPrice=money('maxPriceKobo');
      if(minPrice!==null&&maxPrice!==null&&minPrice>maxPrice) fail(400,'INVALID_INPUT','The minimum price must not be above the maximum price.');
      const ratingRaw=query.get('minRating');
      if(ratingRaw!==null&&!/^[1-5]$/.test(ratingRaw)) fail(400,'INVALID_INPUT','Invalid rating filter.');
      const minRating=ratingRaw===null?null:Number(ratingRaw);
      return db.transaction(async tx=>{
        const by=scope==='public'?null:await actor(tx,secret,scope);
        // Ratings live in a separate feature; until its summary view exists, a rating filter matches
        // nothing and rating sort falls back to popularity. No rating is ever invented.
        const ratingsAvailable=await ratingSummaryExists(tx);
        const ratingJoin=ratingsAvailable?'LEFT JOIN product_rating_summary rs ON rs.product_id=p.id':'';
        const ratingColumns=ratingsAvailable?',rs.average_rating,rs.review_count':'';
        const values:unknown[]=[afterId,category,search,status,minPrice,maxPrice];
        const where=[`($1::uuid IS NULL OR p.id>$1)`,`($2::text IS NULL OR p.category=$2)`,
          // Search matches the title, description or the approved vendor's business name.
          `($3::text='' OR strpos(lower(p.title||' '||p.description||' '||COALESCE((SELECT sa.business_name FROM vendor_applications sa WHERE sa.user_id=p.vendor_user_id),'')),lower($3))>0)`,
          `($4::text IS NULL OR p.status=$4)`,`($5::bigint IS NULL OR v.price_kobo>=$5)`,`($6::bigint IS NULL OR v.price_kobo<=$6)`];
        if(minRating!==null) where.push(ratingsAvailable?`rs.average_rating>=${minRating}`:'false');
        if(scope==='public') where.push(publicGate);
        if(scope==='vendor') { values.push(by); where.push(`p.vendor_user_id=$${values.length}`); }
        const popularity=`(SELECT count(*) FROM order_requests o WHERE o.product_variant_id=v.id AND o.payment_verified)`;
        const orders:Record<typeof sortOrders[number],string>={default:'p.id',newest:'p.created_at DESC,p.id',
          price_asc:'v.price_kobo,p.id',price_desc:'v.price_kobo DESC,p.id',popular:`${popularity} DESC,p.created_at DESC,p.id`,
          rating:ratingsAvailable?`rs.average_rating DESC NULLS LAST,rs.review_count DESC NULLS LAST,${popularity} DESC,p.id`:`${popularity} DESC,p.created_at DESC,p.id`};
        values.push(limit+1,offset);
        const rows=(await tx.query<Row&{average_rating?:string|number|null;review_count?:number|null}>(`SELECT ${columns}${ratingColumns} FROM products p JOIN product_variants v ON v.product_id=p.id ${ratingJoin}
          WHERE ${where.join(' AND ')} ORDER BY ${orders[sort as typeof sortOrders[number]]} LIMIT $${values.length-1} OFFSET $${values.length}`,values)).rows;
        const page=rows.slice(0,limit);
        const more=rows.length>limit&&(sort==='default'||offset+limit<=MAX_SORTED_OFFSET);
        return {
          products:page.map(r=>{
            const product=present(r,scope!=='public');
            return ratingsAvailable?{...product,rating:r.review_count?{average:Number(r.average_rating),count:Number(r.review_count)}:null}:product;
          }),
          nextCursor:more?(sort==='default'?page[limit-1].id:String(offset+limit)):null,
          ratingsAvailable,
        };
      });
    }
  };
}
