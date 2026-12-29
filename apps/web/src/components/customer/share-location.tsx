'use client';

import { useEffect, useState } from 'react';
import { shareRecipientLocation, type RecipientLocationStatus } from '../../lib/client/marketplace';
import styles from './share-location.module.css';

/** Opened by the recipient from WhatsApp. The token sits after the # so it never reaches server logs. */
export function ShareLocationPage() {
  const [token, setToken] = useState('');
  const [status, setStatus] = useState<RecipientLocationStatus | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(true);
  const [again, setAgain] = useState(false);

  useEffect(() => {
    const value = window.location.hash.slice(1);
    // A chat app or a second visit can change only the part after the #.
    const reload = () => window.location.reload();
    window.addEventListener('hashchange', reload);
    setToken(value);
    shareRecipientLocation(value).then(setStatus).catch((e: unknown) => setMessage(e instanceof Error ? e.message : 'This page could not load. Try again.')).finally(() => setBusy(false));
    return () => window.removeEventListener('hashchange', reload);
  }, []);

  function share() {
    if (!('geolocation' in navigator)) { setMessage('This browser cannot share a location. Open the link in Chrome or Safari.'); return; }
    setBusy(true); setMessage('Finding where you are…');
    navigator.geolocation.getCurrentPosition(p => {
      shareRecipientLocation(token, { latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy })
        .then(result => { setStatus(result); setAgain(false); setMessage(''); })
        .catch((e: unknown) => setMessage(e instanceof Error ? e.message : 'Your location was not sent. Try again.'))
        .finally(() => setBusy(false));
    }, e => {
      setBusy(false);
      setMessage(e.code === e.PERMISSION_DENIED ? 'Your phone blocked the location. Allow location for this page in your browser settings, then try again.' : 'Your phone could not find your location. Turn on location, step outside if you can, and try again.');
    }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  }

  const done = !!status?.shared && !again;
  return <main className={styles.page}><section className={styles.card}>
    <p className={styles.brand}>Fendora</p>
    {!status ? <><h1>{busy ? 'Opening your link' : 'This link did not open'}</h1>{message && <p role="alert">{message}</p>}</>
      : !status.open ? <><h1>{status.shared ? 'We have your location' : 'The rider is already arranged'}</h1><p>There is nothing more to do. The rider will use the details already on the order.</p></>
        : done ? <><h1>Thank you, we have your location</h1><p>The rider will use it to find you in {status.area}. You can close this page.</p><button type="button" className={styles.link} onClick={() => setAgain(true)}>I was not at the delivery place</button></>
          : <><h1>Help the rider find you</h1><p>You have a delivery coming in <b>{status.area}</b>. Press the button while you are at the place where you want to receive it.</p>
            <button type="button" className={styles.share} disabled={busy} onClick={share}>{busy ? 'Please wait…' : 'Share my location'}</button>
            <p className={styles.note}>Your phone will ask for permission. Your location is taken once, and only Fendora and the rider see it.</p></>}
    {status && message && <p role="status" className={styles.message}>{message}</p>}
  </section></main>;
}
