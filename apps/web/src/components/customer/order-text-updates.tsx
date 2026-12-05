'use client';

import { FormEvent, useEffect, useState } from 'react';
import { getOrderUpdateSettings, MarketplaceApiError, OrderUpdateChannel, OrderUpdateSettings, saveOrderUpdateSettings } from '../../lib/client/marketplace';
import styles from './customer-delivery.module.css';

const channelLabel: Record<OrderUpdateChannel, string> = { whatsapp: 'WhatsApp', sms: 'Text message (SMS)' };

/** Opt-in WhatsApp/SMS updates. Hidden entirely until Fendora turns a provider on. */
export function OrderTextUpdates() {
  const [settings, setSettings] = useState<OrderUpdateSettings | null>(null);
  const [channel, setChannel] = useState<OrderUpdateChannel>('whatsapp');
  const [phone, setPhone] = useState('');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  function load() {
    getOrderUpdateSettings().then((result) => {
      setSettings(result);
      setChannel(result.preference?.channel ?? (result.channels.includes('whatsapp') ? 'whatsapp' : result.channels[0] ?? 'sms'));
    }).catch(() => setSettings(null));
  }
  useEffect(load, []);

  if (!settings?.available) return null;
  const current = settings.preference;
  const on = !!current?.enabled;

  async function save(event: FormEvent | null, enabled: boolean) {
    event?.preventDefault(); setSaving(true); setMessage('');
    try {
      await saveOrderUpdateSettings({ enabled, ...(enabled ? { channel, phone } : {}), ...(current ? { version: current.version } : {}) });
      setMessage(enabled ? `You will get ${channelLabel[channel]} updates at each delivery step.` : 'Text updates are off. You will still see every update here and by email.');
      setPhone(''); setEditing(false); load();
    } catch (reason) {
      setMessage(reason instanceof MarketplaceApiError && reason.code === 'STALE_VERSION' ? 'Your settings changed in another window. Reload and try again.' : reason instanceof Error ? reason.message : 'Fendora could not save your update settings.');
    } finally { setSaving(false); }
  }

  return <section className={styles.textUpdates} aria-labelledby="text-updates-title">
    <h3 id="text-updates-title">Delivery updates on your phone</h3>
    {on && !editing ? <>
      <p>Fendora sends a {channelLabel[current!.channel]} to <b>{current!.phone}</b> when your order is confirmed, prepared, sent out and delivered.</p>
      <div className={styles.textActions}><button type="button" onClick={() => setEditing(true)}>Change</button><button type="button" disabled={saving} onClick={() => save(null, false)}>Turn off</button></div>
    </> : <form onSubmit={(event) => save(event, true)}>
      <p>Get a message when your order is confirmed, prepared, out for delivery and delivered. This applies to all your Fendora orders.</p>
      {settings.channels.length > 1 && <fieldset><legend>Send updates by</legend>{settings.channels.map((item) => <label key={item}><input type="radio" name="update-channel" value={item} checked={channel === item} onChange={() => setChannel(item)} />{channelLabel[item]}</label>)}</fieldset>}
      <label>Your mobile number<input type="tel" inputMode="tel" autoComplete="tel" placeholder={current ? `Keep ${current.phone}` : '+44 7700 900123 or 0803 123 4567'} required={!current} maxLength={25} value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
      <small>Include your country code if you are outside Nigeria. Messages carry no prices or recipient details.</small>
      <div className={styles.textActions}><button disabled={saving}>{saving ? 'Saving…' : on ? 'Save' : 'Turn on updates'}</button>{editing && <button type="button" onClick={() => { setEditing(false); setPhone(''); }}>Cancel</button>}</div>
    </form>}
    {message && <p role="status" className={styles.textStatus}>{message}</p>}
  </section>;
}
