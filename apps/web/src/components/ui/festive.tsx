'use client';

import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ChristmasGreeting } from './christmas-greeting';
import { FESTIVE_STORAGE_KEY, SLEIGH_STORAGE_KEY, festiveIsLively } from '../../lib/festive';
import { prefersReducedMotion } from '../../lib/client/motion';
import { Snow } from './snow';
import styles from './festive.module.css';

/** One galloping reindeer in its own 60x60 box; `red` is Rudolph's nose. */
function Reindeer({ x, red = false }: { x: number; red?: boolean }) {
  return <g transform={`translate(${x} 0)`}>
    <path d="M10 33c5-4 17-3 24-4 4-1 6-5 8-10 1-3 4-4 7-3l6 3c2 1 1 4-1 4l-6 1c-2 6-4 12-9 14-7 3-20 3-26 1-4-1-6-3-3-6Z" />
    <path className={styles.limb} d="M37 36l9 4 5-4M34 38l9 7 6-2M14 37l-7 6-6-1M17 38l-4 9-7 2M10 33l-4-3M46 17c-2-4-6-5-7-10M42 12l-6-1M48 16c0-4-2-6 0-11M48 10l5-4" />
    {red && <circle className={styles.nose} cx="56" cy="20" r="2.4" />}
  </g>;
}

function Sleigh({ onDone }: { onDone: () => void }) {
  return <div className={styles.sleigh} onAnimationEnd={(event) => { if (event.target === event.currentTarget) onDone(); }}>
    <svg className={styles.sleighArt} viewBox="0 0 330 70">
      {[[6, 40, 3], [22, 28, 2], [30, 52, 2.5], [46, 38, 2], [58, 54, 1.6]].map(([x, y, r], i) => <path key={x} className={styles.spark} style={{ animationDelay: `${i * -0.3}s` }} d={`M${x} ${y - r * 2}l${r * .6} ${r * 1.4} ${r * 1.4} ${r * .6}-${r * 1.4} ${r * .6}-${r * .6} ${r * 1.4}-${r * .6}-${r * 1.4}-${r * 1.4}-${r * .6} ${r * 1.4}-${r * .6}Z`} />)}
      <path className={styles.rein} d="M131 34C160 26 172 34 190 33M131 34C190 22 230 32 252 33" />
      <g>
        <path className={styles.sack} d="M76 36c-4-12 0-20 8-22l-2-5 9 1-2 5c8 3 11 12 7 21Z" />
        <rect className={styles.gift} x="92" y="22" width="11" height="13" rx="1" /><path className={styles.ribbon} d="M97.5 22v13M92 28h11" />
        <path className={styles.santa} d="M106 38c-1-10 2-16 8-16s9 6 9 16Z" /><path className={styles.santa} d="M118 26l12 6-2 4-12-4Z" />
        <circle className={styles.face} cx="116" cy="17" r="5" /><path className={styles.trim} d="M112 18c1 7 9 8 10 0-3 2-7 2-10 0Z" />
        <path className={styles.santa} d="M110 14c1-7 7-9 12-1Z" /><path className={styles.santa} d="M112 9c-5-2-8 1-9 5l4 0c1-3 3-3 6-2Z" /><circle className={styles.trim} cx="104" cy="15" r="2.2" /><path className={styles.trim} d="M109 13h13v3h-13Z" />
        <path className={styles.sled} d="M66 25c4 0 6 3 8 9h50c5 0 8-3 9-8 5 2 4 12-2 18-4 4-9 5-16 5H88c-12 0-17-8-18-16-1-3-2-4-5-4Z" />
        <path className={styles.runner} d="M72 59h58c8 0 12-4 11-9M90 49v10M118 49v10" />
      </g>
      <g className={styles.deer}><Reindeer x={176} /><Reindeer x={246} red /></g>
    </svg>
  </div>;
}

/** String of lights above every page, falling snow, and Santa passing once per visit. All decorative. */
export function Festive() {
  const lively = festiveIsLively(usePathname());
  const [mode, setMode] = useState<'on' | 'paused' | null>(null);
  const [sleigh, setSleigh] = useState(false);
  // Rendered by the server so it can cover the first paint; dropped at once when there is nothing to greet.
  const [greeting, setGreeting] = useState(true);
  const endGreeting = useCallback(() => { delete document.documentElement.dataset.greeting; setGreeting(false); }, []);

  useEffect(() => {
    const current = document.documentElement.dataset.festive;
    setMode(current === 'on' || current === 'paused' ? current : null);
    if (!document.documentElement.dataset.greeting) setGreeting(false);
  }, []);

  useEffect(() => {
    if (mode !== 'on' || greeting || !lively || prefersReducedMotion()) { setSleigh(false); return; }
    try { if (sessionStorage.getItem(SLEIGH_STORAGE_KEY)) return; } catch { return; }
    const timer = setTimeout(() => {
      try { sessionStorage.setItem(SLEIGH_STORAGE_KEY, '1'); } catch { /* it may fly again on the next page */ }
      setSleigh(true);
    }, 1800);
    return () => clearTimeout(timer);
  }, [mode, lively, greeting]);

  function toggle() {
    const next = mode === 'on' ? 'paused' : 'on';
    document.documentElement.dataset.festive = next;
    try { localStorage.setItem(FESTIVE_STORAGE_KEY, next === 'on' ? 'on' : 'off'); } catch { /* private mode: lasts for this page only */ }
    setMode(next);
  }

  return <>
    {greeting && <ChristmasGreeting onDone={endGreeting} />}
    <div className={styles.lights}>
      <i aria-hidden="true" /><i aria-hidden="true" /><i aria-hidden="true" /><i aria-hidden="true" />
      {mode && <button type="button" className={styles.pause} onClick={toggle} aria-label={mode === 'on' ? 'Pause Christmas animations' : 'Play Christmas animations'} title={mode === 'on' ? 'Pause Christmas animations' : 'Play Christmas animations'}>
        <svg viewBox="0 0 24 24" aria-hidden="true">{mode === 'on' ? <path d="M9 6v12M15 6v12" /> : <path d="M8 5.5v13l10-6.5Z" />}</svg>
      </button>}
    </div>
    <div className={styles.sky} aria-hidden="true">
      <Snow count={lively ? 24 : 8} />
      {sleigh && <Sleigh onDone={() => setSleigh(false)} />}
    </div>
  </>;
}
