import {randomUUID} from 'node:crypto';
import type {Database} from './database.ts';
import {orders} from './orders.ts';
import {produceNotifications} from './notifications.ts';
import {produceRestockAlerts} from './wishlist.ts';
import {deliverOne} from './mail.ts';
import type {OutgoingMail} from './mail.ts';
import {processPendingPaymentWebhooks} from './online-payments.ts';
import {sweepEarnings} from './payout-ledger.ts';
import {processPendingPayoutWork} from './payouts.ts';
import {syncCouriers} from './logistics-api.ts';
import {autoDispatch} from './logistics-auto.ts';
import type {MailReplyContacts} from './mail.ts';
import type {EmailDeliveryPolicy} from './email-provider.ts';
import {createOrderMessageSender,drainOrderMessages,orderMessagesConfig,type OrderMessagesConfig,type OutgoingOrderMessage,type MessageSendResult} from './order-messages.ts';
export async function runWorker(db:Database,key:string,origin:string,send:(mail:OutgoingMail)=>Promise<unknown>,deliveryLimit=20,blockTestRecipients=true,replyContacts:MailReplyContacts={},policy:EmailDeliveryPolicy={provider:'smtp',dailyLimit:0,dailyReserve:0},messages:{settings:OrderMessagesConfig;send:(message:OutgoingOrderMessage)=>Promise<MessageSendResult>}={settings:orderMessagesConfig(),send:createOrderMessageSender()}) {
 const lease=randomUUID();
 const acquired=(await db.query("INSERT INTO worker_health(name,last_started,lease_until,lease_token) VALUES('operations',now(),now()+interval '5 minutes',$1) ON CONFLICT(name) DO UPDATE SET last_started=now(),lease_until=now()+interval '5 minutes',lease_token=$1 WHERE worker_health.lease_until IS NULL OR worker_health.lease_until<now() RETURNING name",[lease])).rows.length;
 if(!acquired)return {busy:true};
 let failures=0,sent=0,suppressed=0,deferred=0;
 try {
  const expired=await orders(db).expireBatch();const paymentWebhooks=await processPendingPaymentWebhooks(db,origin);const earnings=await sweepEarnings(db).catch(()=>null);const payoutWork=await processPendingPayoutWork(db,key).catch(()=>null);const couriers=await syncCouriers(db,key).catch(()=>null);const autoDeliveries=await autoDispatch(db,key,origin).catch(()=>null);const notifications=await produceNotifications(db,key,origin);const restockAlerts=await produceRestockAlerts(db,key,origin);
  for(let i=0;i<deliveryLimit;i++) {const renewed=(await db.query("UPDATE worker_health SET lease_until=now()+interval '5 minutes' WHERE name='operations' AND lease_token=$1 RETURNING name",[lease])).rows.length;if(!renewed)throw Error('Worker lease lost');const outcome=await deliverOne(db,key,send,blockTestRecipients,replyContacts,policy);if(outcome==='empty')break;if(outcome==='failed')failures++;else if(outcome==='suppressed')suppressed++;else if(outcome==='deferred')deferred++;else sent++;}
  const texts=await drainOrderMessages(db,key,messages.send,messages.settings,20);
  await db.query('DELETE FROM sessions WHERE expires_at<now()');await db.query('DELETE FROM identity_tokens WHERE expires_at<now()');await db.query('DELETE FROM auth_limits WHERE expires_at<now()');
  await db.query(`UPDATE worker_health SET ${failures?'last_failed':'last_succeeded'}=now(),lease_until=NULL WHERE name='operations' AND lease_token=$1`,[lease]);
  return {busy:false,expired,paymentWebhooks,earnings,payoutWork,couriers,autoDeliveries,notifications,restockAlerts,sent,failures,suppressed,deferred,texts};
 }catch(error){await db.query("UPDATE worker_health SET last_failed=now(),lease_until=NULL WHERE name='operations' AND lease_token=$1",[lease]);throw error;}
}
