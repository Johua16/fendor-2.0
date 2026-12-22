'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { listDeliveryZones } from '../../lib/client/marketplace';
import { nearbyVendors, nearbyVendorsEnabled, type NearbyVendors } from '../../lib/client/logistics';
import styles from './nearby-vendors.module.css';

/** Where is the gift going, and is there something similar closer to the recipient? Off unless LOGISTICS_NEARBY_VENDORS=true. */
export function NearbyVendorsCard({ productId }: { productId: string }) {
  const [zones, setZones] = useState<{ id: string; name: string }[]>([]), [zone, setZone] = useState(''), [result, setResult] = useState<NearbyVendors | null>(null);
  useEffect(() => {
    const c = new AbortController();
    void nearbyVendorsEnabled().then(on => on ? listDeliveryZones(c.signal).then(r => setZones(r.zones)) : undefined).catch(() => undefined);
    return () => c.abort();
  }, []);
  useEffect(() => {
    setResult(null);
    if (!zone) return;
    let live = true;
    nearbyVendors(productId, zone).then(r => { if (live) setResult(r); }).catch(() => { if (live) setResult({ distanceKm: null, closer: [] }); });
    return () => { live = false; };
  }, [productId, zone]);
  if (!zones.length) return null;
  return <section className={styles.card} aria-live="polite">
    <label>Where is this going?<select value={zone} onChange={e => setZone(e.target.value)}><option value="">Choose an area</option>{zones.map(z => <option key={z.id} value={z.id}>{z.name}</option>)}</select></label>
    {result && (result.distanceKm === null ? <p>Fendora confirms the delivery price before you pay.</p>
      : result.closer.length === 0 ? <p>This vendor is about {result.distanceKm} km away. We found nothing similar closer.</p>
        : <><p>This vendor is about {result.distanceKm} km away. These are closer, so delivery may cost less:</p>
          <ul>{result.closer.map(p => <li key={p.id}><Link href={`/product/${p.id}`}>{p.title}</Link><span>₦{Math.round(p.priceKobo / 100).toLocaleString('en-NG')} · {p.vendor.name} · about {p.distanceKm} km</span></li>)}</ul></>)}
  </section>;
}
