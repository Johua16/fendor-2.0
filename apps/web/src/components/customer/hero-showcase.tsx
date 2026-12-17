'use client';

import Image from 'next/image';
import Link from 'next/link';
import { CSSProperties, KeyboardEvent, PointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '../ui/icon';
import styles from './hero-showcase.module.css';
import { heroRotation, msUntilNextRotation, pickHeroProducts, type HeroProduct } from '../../lib/hero-products';


type Slide = {
  label: string;
  eyebrow: string;
  title: string;
  copy: string;
  image: string;
  alt: string;
  position: string;
  accent: string;
  glow: string;
  badge: string;
  chips: [IconName, string][];
};

const slides: Slide[] = [
  {
    label: 'Curated', eyebrow: 'Curated for meaningful moments', title: 'Find Your Next Favourite Thing',
    copy: 'Discover thoughtful products from approved Nigerian vendors, brought together in one coordinated marketplace.',
    image: '/images/home/hero-curated.webp', alt: 'Colourful handmade African souvenirs on a rustic table',
    position: '50% 50%', accent: '#fd7a49', glow: '#ffb38f', badge: 'Made with care',
    chips: [['shield-check', 'Verified vendor'], ['package', 'Stock confirmed first']],
  },
  {
    label: 'Gifting', eyebrow: 'Gifts with more meaning', title: 'Make Every Gift Feel Personal',
    copy: 'Choose a product, add the recipient details, and let Fendora guide the order from confirmation to fulfilment.',
    image: '/images/home/hero-gifting.webp', alt: 'A brown gift box tied with a pink ribbon',
    position: '50% 50%', accent: '#ef5b7f', glow: '#ffa3bb', badge: 'Gift beautifully',
    chips: [['message-circle', 'Gift note added'], ['sparkles', 'Premium packaging']],
  },
  {
    label: 'Vendors', eyebrow: 'Local makers, closer to you', title: 'Discover Trusted Nigerian Vendors',
    copy: 'Explore independent stores and distinctive products, with Fendora coordinating every confirmed order.',
    image: '/images/home/hero-vendors.webp', alt: 'A smiling woman in a green dress at a busy outdoor market',
    position: '50% 30%', accent: '#f0a92e', glow: '#ffd98a', badge: 'Shop local',
    chips: [['truck', 'Coordinated delivery'], ['shield-check', 'Trusted makers']],
  },
];

const DURATION_MS = 7000;
const pad = (n: number) => String(n + 1).padStart(2, '0');

export function HeroShowcase({ products = [] }: { products?: HeroProduct[] }) {
  const [active, setActive] = useState(0);
  // Slides keep changing on phones, laptops and desktops (Joshua, 2026-12-14). They pause only
  // while the keyboard is inside the hero or the tab is hidden. Mouse hover and touch taps no
  // longer pause them: a resting cursor or a tap (phones fire mouseenter/focus with no matching
  // leave) used to stop the slides until the visitor clicked elsewhere.
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const [hidden, setHidden] = useState(false);
  const paused = keyboardFocus || hidden;
  const [reducedMotion, setReducedMotion] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const swipeStart = useRef<number | null>(null);
  const count = slides.length;
  // A different set of vendor photos every 5 hours (Joshua, 2026-12-17). The window is read on
  // the client after mount, and an open page switches when the next window starts.
  const [rotation, setRotation] = useState(0);
  useEffect(() => {
    let timer = 0;
    const schedule = () => {
      const now = Date.now();
      setRotation(heroRotation(now));
      timer = window.setTimeout(schedule, msUntilNextRotation(now) + 1000);
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, []);
  const featured = pickHeroProducts(products, count, rotation);
  const [shown, setShown] = useState<Record<string, boolean>>({});

  const go = useCallback((index: number) => setActive(((index % count) + count) % count), [count]);
  const next = useCallback(() => setActive((current) => (current + 1) % count), [count]);
  const previous = useCallback(() => setActive((current) => (current - 1 + count) % count), [count]);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener('change', update);
    const visibility = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', visibility);
    return () => { query.removeEventListener('change', update); document.removeEventListener('visibilitychange', visibility); };
  }, []);

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const stage = stageRef.current;
    if (!stage || reducedMotion || event.pointerType !== 'mouse') return;
    const box = stage.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width - 0.5;
    const y = (event.clientY - box.top) / box.height - 0.5;
    stage.style.setProperty('--tilt-x', `${(-y * 8).toFixed(2)}deg`);
    stage.style.setProperty('--tilt-y', `${(x * 10).toFixed(2)}deg`);
    stage.style.setProperty('--glare-x', `${((x + 0.5) * 100).toFixed(1)}%`);
    stage.style.setProperty('--glare-y', `${((y + 0.5) * 100).toFixed(1)}%`);
  }

  function resetTilt() {
    stageRef.current?.style.setProperty('--tilt-x', '0deg');
    stageRef.current?.style.setProperty('--tilt-y', '0deg');
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) { swipeStart.current = event.clientX; }
  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (swipeStart.current === null) return;
    const delta = event.clientX - swipeStart.current;
    swipeStart.current = null;
    if (Math.abs(delta) > 45) { if (delta < 0) next(); else previous(); }
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'ArrowRight') { event.preventDefault(); next(); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); previous(); }
  }

  const slide = slides[active];
  // Slides always change by themselves. With reduced motion there is no progress animation to
  // end, so a plain timer moves them on, without the moving effects.
  useEffect(() => {
    if (!reducedMotion || paused) return;
    const timer = window.setTimeout(next, DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [reducedMotion, paused, active, next]);
  const theme = { '--accent': slide.accent, '--glow': slide.glow, '--duration': `${DURATION_MS}ms` } as CSSProperties;

  return <section
    className={`${styles.showcase} ${paused ? styles.isPaused : ''}`}
    style={theme}
    aria-roledescription="carousel"
    aria-label="Fendora highlights"
    onPointerLeave={resetTilt}
    onFocus={(event) => { if (event.target.matches(':focus-visible')) setKeyboardFocus(true); }}
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setKeyboardFocus(false); }}
    onKeyDown={onKeyDown}
  >
    <div className={styles.aurora} aria-hidden="true"><span /><span /><span /></div>
    <div className={styles.grain} aria-hidden="true" />

    <div className={styles.copy} aria-live={paused ? 'polite' : 'off'}>
      <p className={styles.eyebrow} key={`e${active}`}><span className={styles.pulse} />{slide.eyebrow}</p>
      <h1 key={`t${active}`} className={styles.title} aria-label={slide.title}>
        {slide.title.split(' ').map((word, index) => <span key={index} className={styles.word} style={{ '--i': index } as CSSProperties} aria-hidden="true">{word}&nbsp;</span>)}
      </h1>
      <p key={`c${active}`} className={styles.body}>{slide.copy}</p>
      <div className={styles.actions}>
        <Link href="/shop" className={styles.cta}><span>Browse approved products</span><Icon name="arrow-right" size={18} /></Link>
        <a href="#how-it-works" className={styles.ghost}>How gifting works</a>
      </div>
    </div>

    <div
      className={styles.stage}
      ref={stageRef}
      onPointerMove={onPointerMove}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { swipeStart.current = null; }}
    >
      <div className={styles.deck}>
        {slides.map((item, index) => {
          const offset = (index - active + count) % count;
          const position = offset === 0 ? 'active' : offset === 1 ? 'next' : 'previous';
          const product = featured[index];
          return <figure
            key={item.label}
            className={`${styles.card} ${styles[position]}`}
            aria-roledescription="slide"
            aria-label={`${index + 1} of ${count}: ${item.title}`}
            aria-hidden={offset !== 0}
            style={{ '--card-accent': item.accent } as CSSProperties}
            onClick={() => offset !== 0 && go(index)}
          >
            <div className={styles.media}>
              {/* The stock photo paints first; the product photo fades in over it once loaded. */}
              <Image src={item.image} fill sizes="(max-width: 720px) 90vw, 40vw" alt={offset === 0 && !product ? item.alt : ''} priority={index === 0} style={{ objectPosition: item.position }} draggable={false} />
              {product?.imagePath && <Image
                src={product.imagePath}
                fill
                sizes="(max-width: 720px) 90vw, 40vw"
                alt={offset === 0 ? `${product.name} from ${product.vendor}` : ''}
                className={styles.productPhoto}
                data-loaded={shown[product.imagePath] ? '' : undefined}
                onLoad={() => setShown((current) => ({ ...current, [product.imagePath as string]: true }))}
                draggable={false}
              />}
            </div>
            <div className={styles.tint} />
            <div className={styles.glare} />
            {offset === 0 && <>
              <ul className={styles.chips}>{item.chips.map(([icon, text], chip) => <li key={text} style={{ '--i': chip } as CSSProperties}><span><Icon name={icon} size={15} /></span>{text}</li>)}</ul>
              {product?.id
                ? <figcaption className={styles.badge}><Link href={`/product/${product.id}`} className={styles.badgeLink}><small>{product.vendor}</small><strong>{product.name}</strong><span>View gift <Icon name="arrow-right" size={14} /></span></Link></figcaption>
                : <figcaption className={styles.badge}><small>THIS WEEK’S EDIT</small><strong>{item.badge}</strong></figcaption>}
            </>}
          </figure>;
        })}
      </div>
      <button type="button" className={`${styles.arrow} ${styles.arrowPrev}`} aria-label="Previous slide" onClick={previous}><Icon name="chevron-left" size={22} /></button>
      <button type="button" className={`${styles.arrow} ${styles.arrowNext}`} aria-label="Next slide" onClick={next}><Icon name="chevron-right" size={22} /></button>
    </div>

    <div className={styles.rail}>
      <div className={styles.counter} aria-hidden="true"><b key={active}>{pad(active)}</b><span>/ {pad(count - 1)}</span></div>
      <div className={styles.progress} role="tablist" aria-label="Choose a highlight">
        {slides.map((item, index) => <button
          type="button"
          role="tab"
          key={item.label}
          aria-selected={index === active}
          aria-label={`Show slide ${index + 1}: ${item.label}`}
          className={`${styles.segment} ${index < active ? styles.done : ''} ${index === active ? styles.current : ''}`}
          onClick={() => go(index)}
        >
          <span className={styles.track}><i key={index === active ? `run${active}` : 'idle'} onAnimationEnd={index === active ? next : undefined} /></span>
          <em>{item.label}</em>
        </button>)}
      </div>
    </div>
  </section>;
}
