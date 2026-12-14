'use client';

import Link from 'next/link';
import { ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Icon, type IconName } from './icon';
import { badgeText, splitNav } from '../../lib/bottom-nav';
import styles from './bottom-nav.module.css';

export type BottomNavItem = { key: string; label: string; short?: string; href: string; icon: IconName; badge?: number; external?: boolean };

type Props = {
  label: string;
  items: BottomNavItem[];
  active: string | null;
  /** Up to four keys shown on the bar; the rest go in the More sheet. Leave out for a bar with no More button. */
  primary?: string[];
  /** Extra actions at the foot of the More sheet, such as Log out. */
  sheetFooter?: ReactNode;
  sheetTitle?: string;
  /** "shop" shows the bar on phones only (720px and below); "hub" shows it up to 900px, where the hub sidebar is hidden. */
  scope: 'shop' | 'hub';
};

function Tab({ item, active }: { item: BottomNavItem; active: boolean }) {
  const badge = badgeText(item.badge ?? 0);
  return <Link className={`${styles.tab} ${active ? styles.active : ''}`} href={item.href} aria-current={active ? 'page' : undefined}>
    <span className={styles.pill} data-cart-target={item.key === 'cart' ? '' : undefined}><Icon name={item.icon} size={21} />{badge && <b className={styles.badge} aria-label={`${badge} ${item.key === 'messages' ? 'unread' : 'items'}`}>{badge}</b>}</span>
    <small>{item.short ?? item.label}</small>
  </Link>;
}

export function BottomNav({ label, items, active, primary, sheetFooter, sheetTitle = 'More', scope }: Props) {
  const [open, setOpen] = useState(false);
  const sheetId = useId();
  const moreButton = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const { primary: shown, more } = primary ? splitNav(items, primary) : { primary: items, more: [] as BottomNavItem[] };
  const activeMore = more.find((item) => item.key === active);

  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); moreButton.current?.focus(); } };
    document.addEventListener('keydown', close);
    sheet.current?.querySelector<HTMLElement>('a,button')?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', close); document.body.style.overflow = overflow; };
  }, [open]);

  return <>
    <nav data-bottom-nav={scope} className={`${styles.bar} ${scope === 'shop' ? styles.shop : styles.hub}`} aria-label={label}>
      {shown.map((item) => <Tab key={item.key} item={item} active={item.key === active} />)}
      {more.length > 0 && <button ref={moreButton} type="button" className={`${styles.tab} ${activeMore || open ? styles.active : ''}`} aria-expanded={open} aria-controls={sheetId} aria-haspopup="dialog" onClick={() => setOpen((v) => !v)}>
        <span className={styles.pill}><Icon name={open ? 'x' : activeMore ? activeMore.icon : 'menu'} size={21} /></span>
        <small>{open ? 'Close' : activeMore ? (activeMore.short ?? activeMore.label) : 'More'}</small>
      </button>}
    </nav>
    {scope === 'shop' && <div className={`${styles.spacer} ${styles.shop}`} aria-hidden="true" />}
    {more.length > 0 && <div className={`${styles.layer} ${open ? styles.open : ''} ${scope === 'shop' ? styles.shop : styles.hub}`} hidden={!open}>
      <button type="button" className={styles.backdrop} aria-label="Close menu" tabIndex={-1} onClick={() => setOpen(false)} />
      <div ref={sheet} id={sheetId} className={styles.sheet} role="dialog" aria-modal="true" aria-label={sheetTitle}>
        <span className={styles.grabber} aria-hidden="true" />
        <p className={styles.sheetTitle}>{sheetTitle}</p>
        <div className={styles.grid}>
          {more.map((item) => <Link key={item.key} href={item.href} className={item.key === active ? styles.current : ''} aria-current={item.key === active ? 'page' : undefined} onClick={() => setOpen(false)} target={item.external ? '_blank' : undefined} rel={item.external ? 'noopener' : undefined}>
            <i><Icon name={item.icon} size={22} /></i><span>{item.label}</span>
          </Link>)}
        </div>
        {sheetFooter && <div className={styles.footer}>{sheetFooter}</div>}
      </div>
    </div>}
  </>;
}
