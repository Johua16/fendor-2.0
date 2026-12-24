'use client';

import { useCallback, useEffect, useRef } from 'react';
import { Snow } from './snow';
import festive from './festive.module.css';
import styles from './christmas-greeting.module.css';

// Gold stars thrown out of the box: x/y travel in px, size, delay in seconds.
const stars: [x: number, y: number, size: number, delay: number][] = [
  [-118, -78, 16, .75], [-74, -128, 22, .85], [-26, -98, 13, .7], [22, -146, 18, .9], [66, -104, 24, .78], [122, -84, 15, .88], [-140, -22, 12, .95], [142, -30, 13, 1],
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
    <div className={`${festive.lights} ${styles.string}`} aria-hidden="true"><i /><i /><i /><i /></div>
    <div className={styles.snow} aria-hidden="true"><Snow count={24} /></div>
    <div className={styles.card}>
      <div className={styles.gift} aria-hidden="true">
        {stars.map(([x, y, size, delay]) => <svg key={x} className={styles.star} viewBox="0 0 24 24" style={{ '--x': `${x}px`, '--y': `${y}px`, width: size, height: size, animationDelay: `${delay}s` } as React.CSSProperties}><path d="M12 0l3 9 9 3-9 3-3 9-3-9-9-3 9-3Z" /></svg>)}
        <svg className={styles.box} viewBox="0 0 160 150">
          <path className={styles.side} d="M22 66h116v70a8 8 0 0 1-8 8H30a8 8 0 0 1-8-8Z" /><path className={styles.ribbon} d="M68 66h24v78H68Z" />
          <g className={styles.lid}><rect className={styles.top} x="14" y="42" width="132" height="28" rx="6" /><path className={styles.ribbon} d="M68 42h24v28H68Z" /><path className={styles.bow} d="M80 40C66 8 34 8 38 26c2 11 24 14 42 14ZM80 40c14-32 46-32 42-14-2 11-24 14-42 14Z" /><circle className={styles.knot} cx="80" cy="38" r="8" /></g>
        </svg>
      </div>
      <p className={styles.title} id="christmas-greeting"><b>Merry Christmas</b> <span>from Fendora</span></p>
      <button ref={button} type="button" className={styles.enter} onClick={close}>Continue to Fendora</button>
    </div>
  </div>;
}
