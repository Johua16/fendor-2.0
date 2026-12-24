'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { FESTIVE_STORAGE_KEY, SLEIGH_STORAGE_KEY, festiveIsLively } from '../../lib/festive';
import { prefersReducedMotion } from '../../lib/client/motion';
import styles from './festive.module.css';

// Fixed values (not Math.random) so the server and browser render the same flakes.
// left %, size px, fall seconds, start offset seconds, sway px, crystal or soft dot.
// The first eight are the light snowfall used on calm pages.
const flakes: [left: number, size: number, fall: number, offset: number, sway: number, crystal: boolean][] = [
  [6, 14, 17, 3, 26, true], [19, 7, 13, 9, 18, false], [33, 16, 20, 14, 30, true], [47, 6, 12, 5, 16, false],
  [60, 13, 18, 1, 24, true], [73, 8, 14, 11, 20, false], [85, 17, 21, 7, 28, true], [95, 7, 13, 2, 14, false],
  [12, 8, 15, 6, 20, false], [26, 12, 18, 16, 26, true], [40, 7, 13, 1, 18, false], [54, 18, 22, 10, 32, true],
  [67, 7, 14, 8, 16, false], [79, 13, 17, 15, 24, true], [90, 8, 15, 12, 18, false], [2, 7, 14, 10, 16, false],
  [16, 15, 20, 18, 28, true], [30, 6, 12, 7, 14, false], [44, 12, 17, 12, 22, true], [57, 7, 13, 4, 18, false],
  [70, 15, 19, 17, 28, true], [82, 6, 12, 6, 14, false], [98, 12, 18, 9, 20, true], [37, 7, 15, 11, 18, false],
];

function Crystal() {
  return <svg viewBox="0 0 24 24"><path d="M12 1v22M2.5 6.5l19 11M21.5 6.5l-19 11M9 3l3 3 3-3M9 21l3-3 3 3M2.6 10.4l4-1.2-1-4M21.4 13.6l-4 1.2 1 4M21.4 10.4l-4-1.2 1-4M2.6 13.6l4 1.2-1 4" /></svg>;
}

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

  useEffect(() => {
    const current = document.documentElement.dataset.festive;
    setMode(current === 'on' || current === 'paused' ? current : null);
  }, []);

  useEffect(() => {
    if (mode !== 'on' || !lively || prefersReducedMotion()) { setSleigh(false); return; }
    try { if (sessionStorage.getItem(SLEIGH_STORAGE_KEY)) return; } catch { return; }
    const timer = setTimeout(() => {
      try { sessionStorage.setItem(SLEIGH_STORAGE_KEY, '1'); } catch { /* it may fly again on the next page */ }
      setSleigh(true);
    }, 1800);
    return () => clearTimeout(timer);
  }, [mode, lively]);

  function toggle() {
    const next = mode === 'on' ? 'paused' : 'on';
    document.documentElement.dataset.festive = next;
    try { localStorage.setItem(FESTIVE_STORAGE_KEY, next === 'on' ? 'on' : 'off'); } catch { /* private mode: lasts for this page only */ }
    setMode(next);
  }

  return <>
    <div className={styles.lights}>
      <i aria-hidden="true" /><i aria-hidden="true" /><i aria-hidden="true" /><i aria-hidden="true" />
      {mode && <button type="button" className={styles.pause} onClick={toggle} aria-label={mode === 'on' ? 'Pause Christmas animations' : 'Play Christmas animations'} title={mode === 'on' ? 'Pause Christmas animations' : 'Play Christmas animations'}>
        <svg viewBox="0 0 24 24" aria-hidden="true">{mode === 'on' ? <path d="M9 6v12M15 6v12" /> : <path d="M8 5.5v13l10-6.5Z" />}</svg>
      </button>}
    </div>
    <div className={styles.sky} aria-hidden="true">
      {(lively ? flakes : flakes.slice(0, 8)).map(([left, size, fall, offset, sway, crystal]) => <span key={left} className={styles.flake} style={{ left: `${left}%`, width: size, height: size, animationDuration: `${fall}s`, animationDelay: `-${offset}s` }}>
        <span className={crystal ? styles.crystal : styles.dot} style={{ '--sway': `${sway}px`, animationDuration: `${fall / 4}s` } as React.CSSProperties}>{crystal && <Crystal />}</span>
      </span>)}
      {sleigh && <Sleigh onDone={() => setSleigh(false)} />}
    </div>
  </>;
}
