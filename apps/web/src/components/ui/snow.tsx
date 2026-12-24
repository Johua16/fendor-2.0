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

/** Falling flakes for a `.sky`-like box; `count` is at most 24. `soft` drops the crystals for plain soft snow. */
export function Snow({ count, soft = false }: { count: number; soft?: boolean }) {
  return <>{flakes.slice(0, count).map(([left, size, fall, offset, sway, crystal]) => <span key={left} className={styles.flake} style={{ left: `${left}%`, width: size, height: size, animationDuration: `${fall}s`, animationDelay: `-${offset}s` }}>
    <span className={crystal && !soft ? styles.crystal : styles.dot} style={{ '--sway': `${sway}px`, animationDuration: `${fall / 4}s` } as React.CSSProperties}>{crystal && !soft && <Crystal />}</span>
  </span>)}</>;
}
