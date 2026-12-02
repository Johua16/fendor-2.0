'use client';
import {useEffect,useState} from 'react';
import {getOrderMessageStatus,OrderMessageStatus} from '../../lib/client/admin';
import styles from './admin-dashboard.module.css';

/** Read-only status of customer WhatsApp/SMS delivery updates. */
export function AdminTextUpdates(){
 const [status,setStatus]=useState<OrderMessageStatus|null>(null),[error,setError]=useState('');
 useEffect(()=>{getOrderMessageStatus().then(setStatus).catch((reason:unknown)=>setError(reason instanceof Error?reason.message:'Could not load text update status.'));},[]);
 const on=!!status?.channels.length;
 return <section className={styles.panel}><h2>Customer text updates</h2>
  {error?<p className={styles.worker}><b>Unavailable</b><span>{error}</span></p>:!status?null:!on?<p className={styles.worker}><b>Off</b><span>{status.provider?`${status.provider} is selected but its keys are incomplete.`:'No SMS or WhatsApp provider is configured. Customers see tracking in Fendora and by email only.'}</span></p>:<>
   <p className={styles.worker}><b>{status.provider} · {status.channels.join(' and ')}</b><span>{status.subscribers??0} customers opted in · {status.sentToday??0} of {status.dailyLimit} sent today</span></p>
   <p className={styles.worker}><b>{status.failed?'Attention required':'Queue'}</b><span>{status.pending??0} waiting · {status.failed??0} gave up after 5 attempts</span></p>
  </>}
 </section>;
}
