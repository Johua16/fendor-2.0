'use client';

import Link from 'next/link';
import { useId } from 'react';
import styles from './verified-badge.module.css';

// Fendora's verified-vendor tick (founder decision 9 Dec 2026: every approved vendor in good standing
// carries it; suspending a vendor removes it with their store). It is never sold or tied to Premium.
// Shown only where the caller already knows the vendor is approved (a public store or its listings).
const SEAL = 'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z';

export function VerifiedSeal({ size = 16, className }: { size?: number; className?: string }) {
  return <svg className={`${styles.seal} ${className ?? ''}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path d={SEAL} className={styles.sealFill} />
    <path d="m8.6 12.2 2.3 2.3 4.6-4.8" className={styles.sealTick} />
  </svg>;
}

type Props = { size?: 'xs' | 'sm' | 'md' | 'lg'; since?: string | null; explain?: boolean; label?: string };
const px = { xs: 13, sm: 16, md: 19, lg: 24 };

/** The tick beside a vendor's name. With `explain`, tapping it opens a short note on what it means. */
export function VerifiedBadge({ size = 'sm', since, explain = false, label = 'Fendora-verified vendor' }: Props) {
  const id = useId().replace(/:/g, '');
  const seal = <VerifiedSeal size={px[size]} />;
  if (!explain) return <span className={styles.badge} role="img" aria-label={label} title={label}>{seal}</span>;
  return <>
    <button type="button" className={`${styles.badge} ${styles.button}`} popoverTarget={`vb-${id}`} aria-label={`${label}: what this means`}>{seal}</button>
    <div id={`vb-${id}`} popover="auto" className={styles.card} role="dialog" aria-label="What verified means">
      <p className={styles.cardTitle}><VerifiedSeal size={20} /> Fendora-verified vendor</p>
      <p>Fendora reviewed this business before its store opened{since ? ` (${since})` : ''}, and it is in good standing.</p>
      <ul>
        <li>Exact stock is confirmed before you pay.</li>
        <li>Your payment goes to Fendora, not straight to the vendor.</li>
        <li>Fendora coordinates delivery and handles problems with your order.</li>
      </ul>
      <Link href="/help">How Fendora protects your gift</Link>
    </div>
  </>;
}
