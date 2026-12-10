'use client';

import Image from 'next/image';
import { useState } from 'react';
import styles from './product-photo.module.css';

/**
 * Product photo for cards (premium pass, 2026-12-10): a warm shimmer until the photo arrives,
 * then a gentle fade in. On devices with a mouse, the first extra gallery photo shows on hover;
 * touch phones never render it, so they download nothing extra.
 */
export function ProductPhoto({ src, hoverSrc, alt, sizes, className }: { src: string; hoverSrc?: string | null; alt: string; sizes: string; className?: string }) {
  const [loaded, setLoaded] = useState(false);
  return <div className={`${styles.photo} ${className ?? ''}`} data-loaded={loaded ? '' : undefined} data-shimmer={loaded ? undefined : ''}>
    <Image src={src} fill sizes={sizes} alt={alt} className={styles.main} onLoad={() => setLoaded(true)} />
    {hoverSrc && hoverSrc !== src && <Image src={hoverSrc} fill sizes={sizes} alt="" aria-hidden="true" loading="lazy" className={styles.alt} />}
  </div>;
}
