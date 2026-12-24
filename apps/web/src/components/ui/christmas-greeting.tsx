'use client';

import Image from 'next/image';
import { useCallback, useEffect, useRef } from 'react';
import { Snow } from './snow';
import styles from './christmas-greeting.module.css';

// Points of light over the artwork: left %, top %, size px, delay in seconds.
const glints: [left: number, top: number, size: number, delay: number][] = [
  [14, 30, 18, 1.2], [84, 27, 24, 1.9], [24, 58, 14, 2.6], [78, 55, 18, 3.3], [50, 24, 12, 2.2], [90, 70, 14, 4], [9, 74, 16, 3.6],
];

/**
 * Christmas Day welcome. The page's first-paint script decides whether it shows (lib/festive.ts).
 * It closes by itself, by a CSS animation, so it can never trap anyone even if scripts fail to load.
 */
export function ChristmasGreeting({ onDone }: { onDone: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => { document.documentElement.dataset.greeting = 'closing'; }, []);

  useEffect(() => {
    if (!document.documentElement.dataset.greeting) return;
    const before = document.activeElement;
    button.current?.focus({ preventScroll: true });
    // The button is the only control, so Tab stays on it while the greeting covers the page.
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); else if (event.key === 'Tab') { event.preventDefault(); button.current?.focus(); } };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (before instanceof HTMLElement && before !== document.body) before.focus({ preventScroll: true });
    };
  }, [close]);

  return <div className={styles.greeting} role="dialog" aria-modal="true" aria-labelledby="christmas-greeting" data-nosnippet="" onClick={close} onAnimationEnd={(event) => { if (event.target === event.currentTarget) onDone(); }}>
    <div className={styles.bokeh} aria-hidden="true"><i /><i /></div>
    <div className={styles.snow} aria-hidden="true"><Snow count={24} soft /></div>
    <div className={styles.garland} aria-hidden="true"><i /><i /></div>
    <div className={styles.card}>
      <p className={styles.title} id="christmas-greeting">
        <span className={styles.lettering}><span className={styles.spoken}>Merry Christmas</span></span>
        <span className={styles.from}>from <Image src="/icons/home/logo.svg" width={30} height={30} alt="" unoptimized loading="lazy" /><b>Fendora</b></span>
      </p>
      <div className={styles.gift} aria-hidden="true" />
      <button ref={button} type="button" className={styles.enter} onClick={close}>Continue to Fendora</button>
    </div>
    <div className={styles.glints} aria-hidden="true">
      {glints.map(([left, top, size, delay]) => <svg key={left} viewBox="0 0 24 24" style={{ left: `${left}%`, top: `${top}%`, width: size, height: size, animationDelay: `${delay}s` }}><path d="M12 0c.6 8 4 11.4 12 12-8 .6-11.4 4-12 12-.6-8-4-11.4-12-12 8-.6 11.4-4 12-12Z" /></svg>)}
    </div>
  </div>;
}
