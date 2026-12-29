'use client';

import { useState } from 'react';
import { createLocationLink } from '../../lib/client/marketplace';
import styles from './customer-delivery.module.css';

/** The customer sends this to the recipient, who shares their exact place with one tap. */
export function LocationLink({ orderId, shared }: { orderId: string; shared: boolean }) {
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function make() {
    setBusy(true); setMessage('');
    try { setLink(`${window.location.origin}/share-location#${(await createLocationLink(orderId)).token}`); }
    catch (reason) { setMessage(reason instanceof Error ? reason.message : 'The link could not be made. Try again.'); }
    finally { setBusy(false); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(link); setMessage('Link copied.'); } catch { setMessage('Press and hold the link to copy it.'); }
  }
  const text = `Hello! You have a delivery coming from Fendora. Please open this link when you are at the delivery place and press "Share my location", so the rider can find you: ${link}`;
  return <section className={styles.locationLink}>
    <h2>{shared ? 'The recipient shared their location' : 'Get the recipient’s exact location'}</h2>
    <p>{shared ? 'The rider will use it. Only Fendora and the rider can see where it is.' : 'Send them a private link. They press one button and the rider knows where to go. This is optional.'}</p>
    {!link ? <button type="button" disabled={busy} onClick={make}>{busy ? 'Please wait…' : shared ? 'Send the link again' : 'Get the link'}</button>
      : <><a className={styles.whatsapp} href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">Send on WhatsApp</a><button type="button" onClick={copy}>Copy link</button><code>{link}</code></>}
    {message && <small role="status">{message}</small>}
  </section>;
}
