import type {OrderRequest,VendorProduct} from './marketplace';
type ErrorEnvelope={error?:{code?:string;message?:string}};
export class AdminApiError extends Error{status:number;code:string;constructor(status:number,code:string,message:string){super(message);this.status=status;this.code=code;}}
async function request<T>(path:string,body?:Record<string,unknown>):Promise<T>{const response=await fetch(path,{method:body?'POST':'GET',credentials:'same-origin',headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined});const value=await response.json().catch(()=>({})) as T&ErrorEnvelope;if(!response.ok)throw new AdminApiError(response.status,value.error?.code??'REQUEST_FAILED',value.error?.message??'Fendor could not complete this admin action.');return value;}
export type AdminApplication={id:string;business_name:string;business_location:string;country:string;registration_number:string;account_type:'individual'|'company';review_note:string|null;status:string;created_at:string;user_id:string;pickup_saved:boolean;pickup_area:string|null;live_products:number;contact_phone:string|null};
export type VendorPickup={phone:string;backupPhone:string;pickupAddress:string};
export type SupportCase={id:string;order_id:string|null;status:string;subject:string;version:number;assigned_to:string|null};
export type PendingUpload={id:string;owner_id:string;purpose:string;status:string;created_at:string};
export type Operations={orders:{state:string;count:number}[];overdue:{id:string;version:number;availability_deadline:string}[];finance:{id:string;state:string;version:number}[];paymentExceptions:{id:string;order_id:string;provider:string;reference:string;status:string;failure_reason:string|null;expires_at:string|null;last_checked_at:string|null;updated_at:string}[];webhookFailures:{id:string;provider:string;event_type:string;reference:string;attempts:number;last_error:string|null;next_attempt_at:string;received_at:string}[];refunds:{id:string;order_id:string;provider:string|null;bank_reference:string;amount_kobo:string;created_at:string}[];remedies:{id:string;order_id:string;status:string;kind:string}[];workers:{name:string;last_started:string|null;last_succeeded:string|null;last_failed:string|null;lease_until:string|null}[];mail:{pending:number;failed:number;suppressed?:number;provider:string;sentToday:number;dailyLimit:number;providerFailures:number}};
export type AdminDelivery={recipientName:string;phone:string;address:string;instructions:string;state:string;city:string;country:'NG';deliveryDate:string;proofId:string|null;trackingReference:string|null;attempts:number};
export type AdminRemedy={id:string;kind:'cancellation'|'return';status:'requested'|'approved'|'rejected'|'closed';reason:string;refund_limit_kobo:string|number;review_note:string|null;restock_quantity:number|null};
export type MailFailure={id:string;attempts:number;created_at:string;next_attempt_at:string;provider:string|null;provider_status:string|null;last_error_code:string|null;retryable:boolean};
export const listApplications=()=>request<{applications:AdminApplication[]}>('/api/admin/vendor-applications');
export const getVendorPickup=(userId:string)=>request<VendorPickup>(`/api/admin/vendor-profiles/${userId}`);
export const reviewApplication=(id:string,decision:'approved'|'rejected'|'changes_requested'|'suspended',note:string)=>request(`/api/admin/vendor-applications/${id}/review`,{decision,note});
export const listAdminProducts=()=>request<{products:VendorProduct[];nextCursor:string|null}>('/api/admin/products?limit=50');
export const reviewProduct=(id:string,version:number,decision:'approved'|'rejected'|'paused',note:string)=>request(`/api/admin/products/${id}/review`,{version,decision,note});
export const listAdminOrders=(archived=false)=>request<{orders:OrderRequest[];nextCursor:string|null}>(`/api/admin/orders?limit=50${archived?'&archived=1':''}`);
export const archiveAdminOrder=(id:string,action:'archive'|'unarchive',note:string)=>request<{order:OrderRequest}>(`/api/admin/orders/${id}/${action}`,{note});
export const getAdminCheckout=(id:string)=>request<Record<string,unknown>>(`/api/admin/orders/${id}/checkout`);
export const adminOrderAction=(id:string,action:string,body:Record<string,unknown>)=>request(`/api/admin/orders/${id}/${action}`,body);
export const listAdminSupport=()=>request<{cases:SupportCase[];nextCursor:string|null}>('/api/admin/support');
export const updateAdminSupport=(id:string,body:{version:number;message:string;internal:boolean;status:string;assignedTo?:string})=>request(`/api/admin/support/${id}`,body);
export const listPendingUploads=()=>request<{uploads:PendingUpload[]}>('/api/admin/uploads');
export const reviewUpload=(id:string,status:'approved'|'rejected',note:string)=>request(`/api/admin/uploads/${id}/review`,{status,note});
export const getOperations=()=>request<Operations>('/api/admin/operations');
export type ActivityEvent={id:string;kind:'order'|'product';action:string;from:string|null;to:string;at:string;subjectId:string;title:string|null;vendor:string|null};
export type DeliveryRow={id:string;state:string;quantity:number;financialHold:boolean;title:string|null;vendor:string|null;deliveryDate:string|null;zone:string|null;city:string|null;trackingReference:string|null;attempts:number;updatedAt:string|null};
export type Activity={summary:{liveProducts:number;publishedToday:number;awaitingPayment:number;paidToday:number;paidTodayKobo:string;financialHolds:number};deliveries:DeliveryRow[];events:ActivityEvent[]};
export const getActivity=()=>request<Activity>('/api/admin/activity');
export const getAudit=()=>request<{events:Record<string,unknown>[]}>('/api/admin/audit');
export const getAdminDelivery=(id:string)=>request<AdminDelivery|null>(`/api/admin/orders/${id}/delivery`);
export const getAdminRemedy=(id:string)=>request<AdminRemedy|null>(`/api/admin/orders/${id}/remedy`);
export const listMailFailures=()=>request<{failures:MailFailure[]}>('/api/admin/mail-failures');
export type OrderMessageStatus={provider:'termii'|'twilio'|null;channels:('sms'|'whatsapp')[];dailyLimit:number;pending?:number;failed?:number;sentToday?:number;subscribers?:number};
export const getOrderMessageStatus=()=>request<OrderMessageStatus>('/api/admin/order-messages');
export const retryMail=(id:string)=>request(`/api/admin/mail-failures/${id}/retry`,{});
export const saveDeliveryZone=(input:{id?:string;name:string;state:string;city:string;active:boolean;version:number})=>request('/api/admin/delivery-zones',input);
export async function uploadAdminProof(file:File){const response=await fetch('/api/uploads?purpose=proof',{method:'POST',credentials:'same-origin',headers:{'Content-Type':file.type},body:file});const value=await response.json().catch(()=>({})) as {id?:string;status?:string;error?:{message?:string}};if(!response.ok)throw new AdminApiError(response.status,'UPLOAD_FAILED',value.error?.message??'Fendor could not upload this proof.');return value as {id:string;status:'approved'};}
