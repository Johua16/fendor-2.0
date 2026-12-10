'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, ReactNode, useEffect, useMemo, useState, ViewTransition } from 'react';
import { CSSProperties } from 'react';
import { CatalogueProduct, getStore, listStores, MarketplaceApiError, PublicStore, StoreProduct } from '../../lib/client/marketplace';
import { addCartItem, cartItemCount } from '../../lib/client/cart';
import { useCart } from '../../lib/client/use-cart';
import { flyToCart } from '../../lib/client/motion';
import { storeHref } from '../../lib/store-slug';
import { DisplayProduct, displayProductToCartItem, ProductArt, productMorphName } from './home-page';
import { StoreShare, storeUrl } from './store-share';
import { Icon } from '../ui/icon';
import { ProductPhoto } from '../ui/product-photo';
import home from './home-page.module.css';
import shop from './storefront-page.module.css';
import styles from './store-pages.module.css';
import { RatingLine, ReviewsSection } from './reviews';
import { signaturePicks } from '../../lib/client/signature-picks';

const categoryArt: Record<string, Pick<DisplayProduct, 'art' | 'tint'>> = {
  flowers: { art: 'tea', tint: '#ead9cc' }, cakes: { art: 'tea', tint: '#f1dfd8' }, hampers: { art: 'bag', tint: '#ead8c6' },
  'personalised-gifts': { art: 'tamper', tint: '#ddd1c4' }, fashion: { art: 'fashion', tint: '#d8ded8' }, home: { art: 'tea', tint: '#ead9cc' }, other: { art: 'bag', tint: '#dedfe4' },
};

const initials = (name: string) => name.split(/\s+/).filter((w) => /[a-z0-9]/i.test(w)).slice(0, 2).map((w) => w.replace(/[^a-z0-9]/gi, '').charAt(0).toUpperCase()).join('') || 'F';
const since = (store: PublicStore) => store.verifiedSince ? new Date(store.verifiedSince).toLocaleDateString('en-NG', { month: 'long', year: 'numeric' }) : null;

function Chrome({ children, notice, clearNotice }: { children: ReactNode; notice?: string; clearNotice?: () => void }) {
  const router = useRouter();
  const { items } = useCart();
  const cartCount = cartItemCount(items);
  const [query, setQuery] = useState('');
  function search(event: FormEvent) { event.preventDefault(); router.push(query.trim() ? `/shop?q=${encodeURIComponent(query.trim())}` : '/shop'); }
  return <div className={home.page}>
    <header className={home.header}>
      <div className={home.utility}><div className={home.shell}><span className={home.betaBadge}>PUBLIC BETA</span><Link className={home.utilityLink} href="/help">Help & Support</Link><Link className={home.utilityLink} href="/welcome">Sell on Fendora</Link></div></div>
      <div className={`${home.shell} ${home.mainHeader}`}>
        <Link href="/" className={home.logo} aria-label="Fendora home"><Image src="/icons/home/logo.svg" width={40} height={40} alt="" priority /><span><b>Fendora</b><small>MARKETPLACE</small></span></Link>
        <form className={home.search} onSubmit={search} role="search"><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search products across Fendora" aria-label="Search products" /><button aria-label="Submit search"><Icon name="search" size={19}/></button></form>
        <nav className={home.actions} aria-label="Account actions">
          <Link href="/account"><Icon name="user" size={21}/><span>Account</span></Link>
          <Link href="/help"><Icon name="circle-help" size={21}/><span>Help</span></Link>
          <Link href="/cart" className={home.cart} data-cart-target=""><Icon name="shopping-cart" size={23}/><span>Cart</span>{cartCount > 0 && <b>{cartCount}</b>}</Link>
        </nav>
      </div>
      <nav className={`${home.shell} ${home.categoryNav}`} aria-label="Marketplace">
        <Link href="/shop" className={home.allCategories}><Icon name="menu" size={18}/> All products</Link>
        <Link href="/stores">Vendor stores</Link>
      </nav>
    </header>
    {notice && <button className={home.toast} onClick={clearNotice} aria-live="polite">{notice}<span>×</span></button>}
    <main>{children}</main>
    <footer className={home.footer}><div className={`${home.shell} ${home.footerGrid}`}><div><Link href="/" className={home.logo}><Image src="/icons/home/logo.svg" width={40} height={40} alt="" /><span><b>Fendora</b><small>MARKETPLACE</small></span></Link><p>Thoughtful products from approved vendors, coordinated through one dependable marketplace.</p><a href="mailto:officialfendora@gmail.com">officialfendora@gmail.com</a></div><div><h3>Shopping</h3><Link href="/shop">Browse products</Link><Link href="/stores">Vendor stores</Link><Link href="/saved">Saved products</Link><Link href="/cart">Cart</Link></div><div><h3>Selling</h3><Link href="/welcome">Sell on Fendora</Link><Link href="/vendor">Vendor hub</Link><Link href="/policies/vendor-agreement">Vendor standards</Link></div><div><h3>Customer care</h3><Link href="/help">Help centre</Link><Link href="/orders">Order tracking</Link><Link href="/support">Contact Fendora</Link></div><div><h3>Trust & policies</h3><Link href="/policies/refunds">Refunds & cancellations</Link><Link href="/policies/returns">Returns</Link><Link href="/policies/privacy">Privacy notice</Link><Link href="/policies/terms">Terms</Link></div></div><div className={`${home.shell} ${home.copyright}`}>Fendora is operated by Fendora Innovations Limited · RC 9980315 · Nigeria · © 2026</div></footer>
  </div>;
}

function StatePanel({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return <div className={shop.statePanel} role="status"><span><Icon name="search" size={24}/></span><h3>{title}</h3><p>{text}</p>{action}</div>;
}

// Each store gets a stable banner from a curated set of warm palettes that sit well with the Fendora brand.
const banners = [
  ['#3b1d12', '#a63b0c', '#fd7a49'], ['#1f2a24', '#2f5d4a', '#c9a46b'], ['#2a1b2e', '#7a2e4f', '#f08a6b'],
  ['#14232e', '#1f5d6e', '#f2b880'], ['#2b2116', '#7a5a2e', '#f5c46b'], ['#26161b', '#8a2f3a', '#ffb38f'],
];
function bannerFor(slug: string) {
  let h = 0; for (const c of slug) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const [a, b, c] = banners[h % banners.length];
  return { background: `radial-gradient(circle at 85% 20%, ${c}66 0, transparent 38%), radial-gradient(circle at 10% 110%, ${c}40 0, transparent 45%), linear-gradient(120deg, ${a}, ${b})` };
}
// Vendor-picked store colour (any #rrggbb). Text on it is black or white, whichever reads better.
// No colour set keeps Fendora's palette from the CSS defaults.
export function accentStyle(accent?: string | null): CSSProperties | undefined {
  if (!accent || !/^#[0-9a-f]{6}$/i.test(accent)) return undefined;
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(accent.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return { '--accent': accent, '--accent-ink': (l + 0.05) / 0.05 >= 1.05 / (l + 0.05) ? '#19120f' : '#ffffff' } as CSSProperties;
}
const label = (category: string) => category === 'other' ? 'Other gifts' : category.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
const naira = (kobo: number) => `₦${Math.round(kobo / 100).toLocaleString('en-NG')}`;

export function SalePrice({ priceKobo, compareAtKobo, className }: { priceKobo: number; compareAtKobo?: number | null; className?: string }) {
  const off = compareAtKobo && compareAtKobo > priceKobo ? Math.round((1 - priceKobo / compareAtKobo) * 100) : 0;
  return <p className={className ?? styles.cardPrice}><span data-price="">{naira(priceKobo)}</span>{off > 0 && <><s aria-label={`was ${naira(compareAtKobo!)}`}>{naira(compareAtKobo!)}</s><span className={styles.saving}>-{off}%</span></>}</p>;
}

function StoreProductCard({ product, onAdd }: { product: StoreProduct; onAdd: () => void }) {
  const visual = categoryArt[product.category] ?? categoryArt.other;
  return <article className={styles.card} data-reveal="">
    <div className={styles.cardMedia}>
      <ViewTransition name={productMorphName(product.id)} share="morph" default="none">{product.imagePath ? <ProductPhoto className={styles.cardPhoto} src={product.imagePath} hoverSrc={product.galleryPaths?.[0]} sizes="(max-width: 640px) 50vw, (max-width: 1100px) 33vw, 280px" alt="" /> : <ProductArt type={visual.art} tint={visual.tint} />}</ViewTransition>
      <span className={styles.cardTag}>{label(product.category)}</span>
      {product.flashSale ? <span className={styles.badge}><Icon name="tag" size={12} /> {product.flashSale.percentOff}% off · flash sale</span> : product.badge && <span className={styles.badge}>{product.badge === 'bestseller' ? <><Icon name="sparkles" size={12} /> Bestseller</> : 'New'}</span>}
    </div>
    <div className={styles.cardBody}>
      {/* The title link stretches over the whole card, so a tap anywhere opens the product. */}
      <h3><Link href={`/product/${product.id}`} className={styles.cardLink}>{product.title}</Link></h3>
      <SalePrice priceKobo={product.priceKobo} compareAtKobo={product.compareAtKobo} />
      <p className={styles.cardNote}><Icon name="check-circle" size={13} /> Stock confirmed before you pay</p>
      <div className={styles.cardActions}>
        <button type="button" onClick={(event) => { flyToCart(event.currentTarget.closest('article')?.firstElementChild, event.currentTarget); onAdd(); }}><Icon name="shopping-cart" size={15} /> Add to cart</button>
        <Link href={`/product/${product.id}`} tabIndex={-1} aria-hidden="true">View</Link>
      </div>
    </div>
  </article>;
}

// No morph names in Signature picks: the same products also appear in the grid below.
function SignaturePicks({ store, products }: { store: PublicStore; products: StoreProduct[] }) {
  return <section className={styles.picks} style={accentStyle(store.accent)} aria-labelledby="store-picks">
    <div className={styles.picksHead}><div><p className={home.kicker}>FROM THE COLLECTION</p><h2 id="store-picks">Signature picks</h2></div><p>A first look at what {store.name} does best.</p></div>
    <div className={styles.picksRow}>{products.map((product, index) => <Link key={product.id} href={`/product/${product.id}`} className={styles.pick} data-reveal="">
      <ProductPhoto className={styles.pickPhoto} src={product.imagePath!} alt="" sizes={index === 0 ? '(max-width: 760px) 74vw, 480px' : '(max-width: 760px) 74vw, 360px'} />
      <span className={styles.pickText}><small>{label(product.category)}</small><b>{product.title}</b><span data-price="">{naira(product.priceKobo)}</span></span>
    </Link>)}</div>
  </section>;
}

export function VendorStorePage({ slug }: { slug: string }) {
  const router = useRouter();
  const [store, setStore] = useState<PublicStore | null>(null);
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [error, setError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [notice, setNotice] = useState('');
  const [category, setCategory] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('featured');
  // Share tools are for the store's own vendor only; customers don't get a share button.
  const [ownStore, setOwnStore] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setState('loading');
    getStore(slug, undefined, controller.signal).then((result) => {
      if (result.store.slug !== slug) { router.replace(storeHref(result.store.slug)); return; }
      setStore(result.store); setProducts(result.products); setCursor(result.nextCursor); setOwnStore(result.viewerOwnsStore === true); setState('ready');
      document.title = `${result.store.name} — Fendora store`;
    }).catch((e: unknown) => {
      if (controller.signal.aborted) return;
      if (e instanceof MarketplaceApiError && e.status === 404) setState('missing');
      else { setError(e instanceof Error ? e.message : 'Fendora could not load this store.'); setState('error'); }
    });
    return () => controller.abort();
  }, [slug, router]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [products]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = products.filter((p) => (!category || p.category === category) && (!q || p.title.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)));
    if (sort === 'price-low') return [...list].sort((a, b) => a.priceKobo - b.priceKobo);
    if (sort === 'price-high') return [...list].sort((a, b) => b.priceKobo - a.priceKobo);
    return list;
  }, [products, category, query, sort]);
  const picks = useMemo(() => signaturePicks(products), [products]);
  const priceRange = products.length ? [Math.min(...products.map((p) => p.priceKobo)), Math.max(...products.map((p) => p.priceKobo))] : null;

  async function loadMore() {
    if (!cursor) return;
    setLoadingMore(true);
    try { const next = await getStore(slug, cursor); setProducts((p) => [...p, ...next.products]); setCursor(next.nextCursor); }
    catch (e) { setNotice(e instanceof Error ? e.message : 'Could not load more products.'); }
    finally { setLoadingMore(false); }
  }
  function addToCart(product: CatalogueProduct) {
    const visual = categoryArt[product.category] ?? categoryArt.other;
    addCartItem(displayProductToCartItem({ id: product.id, variantId: product.variantId, name: product.title, vendor: product.vendor.name, storeSlug: product.vendor.storeSlug, price: naira(product.priceKobo), imagePath: product.imagePath, description: product.description, category: product.category, ...visual }));
    setNotice(`${product.title} added to cart`);
  }
  async function share() {
    if (!store) return;
    const url = storeUrl(store.slug);
    if (typeof navigator.share === 'function') { try { await navigator.share({ title: `${store.name} on Fendora`, url }); return; } catch { return; } }
    document.getElementById('share-store')?.scrollIntoView({ behavior: 'smooth' });
  }

  return <Chrome notice={notice} clearNotice={() => setNotice('')}>
    <div className={`${home.shell} ${styles.body}`}>
      {state === 'loading' ? <div className={styles.skeleton} aria-live="polite" aria-label="Opening store"><div data-shimmer="" /><span data-shimmer="" /><i data-shimmer="" /><i data-shimmer="" /><i data-shimmer="" /></div>
        : state === 'missing' ? <StatePanel title="This store isn’t available" text="The link may be mistyped, or the vendor is not currently approved on Fendora." action={<Link className={styles.button} href="/stores">See all vendor stores</Link>} />
        : state === 'error' ? <StatePanel title="We couldn’t load this store" text={error} action={<button className={styles.button} onClick={() => window.location.reload()}>Try again</button>} />
        : store && <>
          <nav className={styles.crumbs} aria-label="Breadcrumb"><Link href="/">Home</Link><span>/</span><Link href="/stores">Vendor stores</Link><span>/</span><b>{store.name}</b></nav>

          <header className={styles.profile} style={accentStyle(store.accent)}>
            <div className={`${styles.banner} ${store.headline || store.bannerPath ? styles.hero : ''}`} style={store.bannerPath ? undefined : bannerFor(store.slug)}>
              {store.bannerPath && <Image src={store.bannerPath} fill priority sizes="(max-width: 1240px) 100vw, 1200px" alt="" className={styles.bannerImage} unoptimized />}
              {(store.headline || store.tagline) && <div className={styles.heroText}>
                {store.headline && <h2>{store.headline}</h2>}
                {store.tagline && <p>{store.tagline}</p>}
                <a className={styles.heroButton} href="#products">Shop now <Icon name="arrow-right" size={15} /></a>
              </div>}
            </div>
            <div className={styles.identity}>
              <span className={styles.logo} aria-hidden="true">{store.logoPath ? <Image src={store.logoPath} fill sizes="112px" alt="" unoptimized /> : initials(store.name)}</span>
              <div className={styles.titleBlock}>
                <h1>{store.name} <Icon name="shield-check" size={22} /></h1>
                <p className={styles.verified}>Verified by Fendora{since(store) && <span> · since {since(store)}</span>}</p>
                <RatingLine kind="store" id={store.slug} />
              </div>
              <div className={styles.profileActions}>
                {ownStore
                  ? <button type="button" className={styles.primaryAction} onClick={share}><Icon name="arrow-right" size={15} /> Share your store</button>
                  : <Link className={styles.primaryAction} href={`/messages?store=${encodeURIComponent(store.slug)}`}><Icon name="message-circle" size={15} /> Message store</Link>}
                {!(store.headline || store.tagline) && <a className={styles.secondaryAction} href="#products">Shop now</a>}
              </div>
            </div>
            <dl className={styles.stats}>
              <div><dt>Live products</dt><dd>{products.length}{cursor ? '+' : ''}</dd></div>
              <div><dt>Categories</dt><dd>{categories.length || '—'}</dd></div>
              <div><dt>Price range</dt><dd>{priceRange ? (priceRange[0] === priceRange[1] ? naira(priceRange[0]) : `${naira(priceRange[0])} – ${naira(priceRange[1])}`) : '—'}</dd></div>
              <div><dt>Delivery</dt><dd>Abuja, by Fendora</dd></div>
            </dl>
          </header>

          <ul className={styles.trust} aria-label="Why shop here">
            <li><Icon name="shield-check" size={20} /><b>Checked business</b><span>Fendora reviewed this vendor before approving the store.</span></li>
            <li><Icon name="check-circle" size={20} /><b>Stock confirmed first</b><span>The vendor confirms your exact item before you pay.</span></li>
            <li><Icon name="gift" size={20} /><b>Gift-ready</b><span>Add packaging and a personal message at checkout.</span></li>
            <li><Icon name="truck" size={20} /><b>Delivered by Fendora</b><span>We collect, deliver and keep you updated.</span></li>
          </ul>

          {picks.length > 0 && <SignaturePicks store={store} products={picks} />}

          <section id="products" className={styles.products} style={accentStyle(store.accent)} aria-labelledby="store-products">
            <div className={styles.productsHead}>
              <div><p className={home.kicker}>THE COLLECTION</p><h2 id="store-products">Shop {store.name}</h2></div>
              <div className={styles.tools}>
                <label className={styles.search}><Icon name="search" size={16} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search this store" aria-label="Search this store" /></label>
                <label className={styles.sort}><span>Sort</span><select value={sort} onChange={(e) => setSort(e.target.value)}><option value="featured">Featured</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option></select></label>
              </div>
            </div>
            {categories.length > 1 && <div className={styles.chips} role="group" aria-label="Filter by category">
              <button type="button" aria-pressed={!category} onClick={() => setCategory('')}>All <small>{products.length}</small></button>
              {categories.map(([value, count]) => <button type="button" key={value} aria-pressed={category === value} onClick={() => setCategory(value)}>{label(value)} <small>{count}</small></button>)}
            </div>}
            {visible.length ? <div className={styles.grid}>{visible.map((product) => <StoreProductCard key={product.id} product={product} onAdd={() => addToCart(product)} />)}</div>
              : products.length ? <StatePanel title="Nothing matches that search" text="Try another word or category." action={<button className={styles.button} onClick={() => { setQuery(''); setCategory(''); }}>Show everything</button>} />
              : <StatePanel title={`${store.name} is stocking up`} text="New listings appear here as soon as the vendor publishes them. Browse the marketplace in the meantime." action={<Link className={styles.button} href="/shop">Browse all products</Link>} />}
            {cursor && <button className={styles.more} disabled={loadingMore} onClick={loadMore}>{loadingMore ? 'Loading…' : 'Show more products'}</button>}
          </section>

          <ReviewsSection kind="store" id={store.slug} title={`What customers say about ${store.name}`} />

          <section className={styles.steps} aria-labelledby="how-it-works">
            <h2 id="how-it-works">How ordering from {store.name} works</h2>
            <ol>
              <li><b>1</b><h3>Choose and request</h3><p>Pick a product, the quantity and whether it’s a gift. No payment yet.</p></li>
              <li><b>2</b><h3>{store.name} confirms</h3><p>The vendor checks and reserves your exact item, and Fendora prices delivery.</p></li>
              <li><b>3</b><h3>Pay and relax</h3><p>Pay securely online. Fendora collects, delivers and keeps you updated.</p></li>
            </ol>
          </section>

          {ownStore && <div id="share-store" className={styles.shareBlock}><StoreShare slug={store.slug} name={store.name} audience="vendor" /></div>}
        </>}
    </div>
  </Chrome>;
}

export function StoreDirectoryPage() {
  const [stores, setStores] = useState<(PublicStore & { productCount: number })[] | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    listStores(controller.signal).then((r) => setStores(r.stores)).catch((e: unknown) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Fendora could not load vendor stores.'); });
    return () => controller.abort();
  }, []);
  const shown = (stores ?? []).filter((s) => s.name.toLowerCase().includes(query.trim().toLowerCase()));
  return <Chrome>
    <div className={`${home.shell} ${styles.body}`}>
      <section className={styles.directoryHero}>
        <div><p className={home.kicker}>FENDORA VENDORS</p><h1>Shop by vendor</h1><p>Every store here belongs to a business Fendora has checked and approved. Orders still go through Fendora, so stock is confirmed before you pay.</p></div>
        {!!stores?.length && <label className={styles.search}><Icon name="search" size={16} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a vendor" aria-label="Find a vendor" /></label>}
      </section>
      {error ? <StatePanel title="We couldn’t load vendor stores" text={error} />
        : !stores ? <div className={styles.skeleton} aria-live="polite" aria-label="Loading vendor stores"><i data-shimmer="" /><i data-shimmer="" /><i data-shimmer="" /></div>
        : !stores.length ? <StatePanel title="Vendor stores are being prepared" text="Approved vendors appear here once they have a live product." action={<Link className={styles.button} href="/shop">Browse all products</Link>} />
        : !shown.length ? <StatePanel title="No vendor by that name" text="Check the spelling or browse all stores." action={<button className={styles.button} onClick={() => setQuery('')}>Show all stores</button>} />
        : <div className={styles.directory}>{shown.map((store) => <Link key={store.slug} href={storeHref(store.slug)} className={styles.storeCard} style={accentStyle(store.accent)} data-reveal="">
            <span className={styles.storeBanner} style={store.bannerPath ? undefined : bannerFor(store.slug)} aria-hidden="true">{store.bannerPath && <Image src={store.bannerPath} fill sizes="(max-width: 760px) 100vw, 400px" alt="" unoptimized />}</span>
            <span className={styles.storeLogo} aria-hidden="true">{store.logoPath ? <Image src={store.logoPath} fill sizes="64px" alt="" unoptimized /> : initials(store.name)}</span>
            <div><h2>{store.name}</h2>{store.tagline && <p className={styles.storeTagline}>{store.tagline}</p>}<p><Icon name="shield-check" size={13} /> Verified{since(store) ? ` since ${since(store)}` : ''}</p></div>
            <footer><span>{store.productCount} live product{store.productCount === 1 ? '' : 's'}</span><b>Visit store <Icon name="arrow-right" size={14}/></b></footer>
          </Link>)}</div>}
    </div>
  </Chrome>;
}
