'use client';

import Image from 'next/image';
import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { CatalogueProduct, listProducts, MarketplaceApiError, ProductSort } from '../../lib/client/marketplace';
import { normalisePrice, parseNaira, pricePresets, PriceRange, readShopParams, shopRatings, sortOptions, writeShopParams } from '../../lib/client/shop-filters';
import { addCartItem, cartItemCount } from '../../lib/client/cart';
import { useCart } from '../../lib/client/use-cart';
import { DisplayProduct, displayProductToCartItem, ProductCard } from './home-page';
import { Icon } from '../ui/icon';
import home from './home-page.module.css';
import styles from './storefront-page.module.css';

const categoryOptions = [
  ['All products', ''], ['Flowers', 'flowers'], ['Cakes', 'cakes'], ['Hampers', 'hampers'],
  ['Personalised gifts', 'personalised-gifts'], ['Fashion', 'fashion'], ['Home', 'home'], ['Other', 'other'],
] as const;

const categoryArt: Record<string, Pick<DisplayProduct, 'art' | 'tint'>> = {
  flowers: { art: 'tea', tint: '#ead9cc' }, cakes: { art: 'tea', tint: '#f1dfd8' }, hampers: { art: 'bag', tint: '#ead8c6' },
  'personalised-gifts': { art: 'tamper', tint: '#ddd1c4' }, fashion: { art: 'fashion', tint: '#d8ded8' }, home: { art: 'tea', tint: '#ead9cc' }, other: { art: 'bag', tint: '#dedfe4' },
};

const ratingOptions: [string, number][] = [['Any rating', 0], ...shopRatings.map((value): [string, number] => [`${value}★ & up`, value])];

function formatNaira(value: number) { return `₦${value.toLocaleString('en-NG')}`; }

function toDisplayProduct(product: CatalogueProduct): DisplayProduct {
  const visual = categoryArt[product.category] ?? categoryArt.other;
  return { id: product.id, variantId: product.variantId, name: product.title, vendor: product.vendor?.name ?? 'Approved Fendora vendor', storeSlug: product.vendor?.storeSlug, price: `₦${Math.round(product.priceKobo / 100).toLocaleString('en-NG')}`, old: product.compareAtKobo && product.compareAtKobo > product.priceKobo ? `₦${Math.round(product.compareAtKobo / 100).toLocaleString('en-NG')}` : undefined, imagePath: product.imagePath, hoverImagePath: product.galleryPaths?.[0], description: product.description, category: product.category, ...visual };
}

export function StorefrontPage() {
  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState<ProductSort>('popular');
  const [price, setPrice] = useState<PriceRange>({ min: null, max: null });
  const [minDraft, setMinDraft] = useState('');
  const [maxDraft, setMaxDraft] = useState('');
  const [minRating, setMinRating] = useState(0);
  const [ratingsAvailable, setRatingsAvailable] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [ready, setReady] = useState(false);
  const { items: cartItems } = useCart();
  const cartCount = cartItemCount(cartItems);
  const [notice, setNotice] = useState('');
  const [catalogue, setCatalogue] = useState<DisplayProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const initial = readShopParams(window.location.search);
    setQuery(initial.q); setSubmittedQuery(initial.q); setCategory(initial.category); setSort(initial.sort);
    setPrice(initial.price); setMinDraft(initial.price.min === null ? '' : String(initial.price.min)); setMaxDraft(initial.price.max === null ? '' : String(initial.price.max));
    setMinRating(initial.minRating);
    setReady(true);
  }, []);

  const filters = useMemo(() => ({
    q: submittedQuery || undefined, category: category || undefined, sort, limit: 48,
    minPriceKobo: price.min === null ? undefined : price.min * 100, maxPriceKobo: price.max === null ? undefined : price.max * 100,
    minRating: minRating || undefined,
  }), [submittedQuery, category, sort, price, minRating]);

  useEffect(() => {
    if (!ready) return;
    // Keep the address bar in step so a filtered search can be shared or bookmarked.
    const search = writeShopParams({ q: submittedQuery, category, sort, price, minRating });
    if (search !== window.location.search) window.history.replaceState(null, '', `${window.location.pathname}${search}`);
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    listProducts(filters, controller.signal)
      .then(({ products: result, nextCursor: cursor, ratingsAvailable: rated }) => { setCatalogue(result.map(toDisplayProduct)); setNextCursor(cursor); setRatingsAvailable(Boolean(rated)); })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setCatalogue([]); setNextCursor(null);
        setLoadError(error instanceof MarketplaceApiError && error.status === 503 ? 'The marketplace catalogue is temporarily unavailable. Please try again shortly.' : error instanceof Error ? error.message : 'Fendora could not load the catalogue.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [ready, filters, reloadKey, submittedQuery, category, sort, price, minRating]);

  function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    listProducts({ ...filters, after: nextCursor })
      .then(({ products: result, nextCursor: cursor }) => { setCatalogue((current) => [...current, ...result.map(toDisplayProduct)]); setNextCursor(cursor); })
      .catch(() => setNotice('Fendora could not load more products. Please try again.'))
      .finally(() => setLoadingMore(false));
  }

  function applyPrice(event?: FormEvent) {
    event?.preventDefault();
    const range = normalisePrice(parseNaira(minDraft), parseNaira(maxDraft));
    setMinDraft(range.min === null ? '' : String(range.min)); setMaxDraft(range.max === null ? '' : String(range.max));
    setPrice(range);
  }

  function choosePreset(min: number | null, max: number | null) {
    const same = price.min === min && price.max === max;
    const range = same ? { min: null, max: null } : { min, max };
    setPrice(range); setMinDraft(range.min === null ? '' : String(range.min)); setMaxDraft(range.max === null ? '' : String(range.max));
  }

  function clearFilters() {
    setCategory(''); setQuery(''); setSubmittedQuery(''); setPrice({ min: null, max: null }); setMinDraft(''); setMaxDraft(''); setMinRating(0); setSort('popular');
  }

  const visibleProducts = catalogue;
  const filtered = Boolean(submittedQuery || category || price.min !== null || price.max !== null || minRating);
  const priceLabel = price.min !== null && price.max !== null ? `${formatNaira(price.min)} – ${formatNaira(price.max)}` : price.min !== null ? `From ${formatNaira(price.min)}` : price.max !== null ? `Up to ${formatNaira(price.max)}` : '';

  function runSearch(event: FormEvent) {
    event.preventDefault();
    setSubmittedQuery(query.trim());
    if (!query.trim()) setNotice('Showing all products');
  }

  function addToCart(product: DisplayProduct) {
    addCartItem(displayProductToCartItem(product));
    setNotice(`${product.name} added to cart`);
  }

  return <div className={home.page}>
    <header className={home.header}>
      <div className={home.utility}><div className={home.shell}><span className={home.betaBadge}>PUBLIC BETA</span><Link className={home.utilityLink} href="/help">Help & Support</Link><Link className={home.utilityLink} href="/welcome">Sell on Fendora</Link></div></div>
      <div className={`${home.shell} ${home.mainHeader}`}>
        <Link href="/" className={home.logo} aria-label="Fendora home"><Image src="/icons/home/logo.svg" width={40} height={40} alt="" priority /><span><b>Fendora</b><small>MARKETPLACE</small></span></Link>
        <form className={home.search} onSubmit={runSearch} role="search">
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search products, brands or vendors" aria-label="Search products" />
          <button aria-label="Submit search"><Icon name="search" size={19}/></button>
        </form>
        <nav className={home.actions} aria-label="Account actions">
          <Link href="/account"><Icon name="user" size={21}/><span>Account</span></Link>
          <Link href="/help"><Icon name="circle-help" size={21}/><span>Help</span></Link>
          <Link href="/cart" className={home.cart} data-cart-target=""><Icon name="shopping-cart" size={23}/><span>Cart</span>{cartCount > 0 && <b>{cartCount}</b>}</Link>
        </nav>
      </div>
      <nav className={`${home.shell} ${home.categoryNav}`} aria-label="Marketplace categories">
        <Link href="/shop" className={home.allCategories}><Icon name="menu" size={18}/> All Categories</Link>
        {categoryOptions.slice(1, 6).map(([label, value]) => <button className={styles.categoryButton} key={value} onClick={() => setCategory(value)}>{label}</button>)}
        <Link href="/stores">Vendor stores</Link>
      </nav>
    </header>

    {notice && <button className={home.toast} onClick={() => setNotice('')} aria-live="polite">{notice}<span>×</span></button>}

    <main>
      <section className={`${home.shell} ${styles.intro}`}>
        <div><p className={home.kicker}>FENDORA MARKETPLACE</p><h1>Shop products from approved vendors</h1><p>Browse approved public listings. Fendora confirms and reserves your exact quantity before checkout can open.</p></div>
        <div className={styles.promise}><b>✓</b><span><strong>Confirmation before payment</strong><small>No payment request until stock and order details are approved.</small></span></div>
      </section>

      <section className={`${home.shell} ${styles.catalogue}`}>
        <div className={styles.catalogueHead}><div><p className={home.kicker}>BROWSE THE MARKETPLACE</p><h2>{submittedQuery ? `Results for “${submittedQuery}”` : 'Shop the marketplace'}</h2><p>{loading ? 'Searching approved listings…' : `${visibleProducts.length}${nextCursor ? '+' : ''} product${visibleProducts.length === 1 ? '' : 's'} available to request`}</p></div><label>Sort by<select value={sort} onChange={(event) => setSort(event.target.value as ProductSort)}>{sortOptions.map(([label, value]) => <option key={value} value={value} disabled={value === 'rating' && !ratingsAvailable}>{value === 'rating' && !ratingsAvailable ? 'Top rated (coming soon)' : label}</option>)}</select></label></div>
        <div className={styles.filters} aria-label="Filter by category">{categoryOptions.map(([label, value]) => <button key={value || 'all'} aria-pressed={category === value} className={category === value ? styles.activeFilter : ''} onClick={() => setCategory(value)}>{label}</button>)}</div>
        <div className={styles.refine}>
          <form className={styles.priceForm} onSubmit={applyPrice} aria-label="Filter by price">
            <span className={styles.refineLabel}>Price (₦)</span>
            <input inputMode="numeric" value={minDraft} onChange={(event) => setMinDraft(event.target.value)} placeholder="Min" aria-label="Minimum price in naira" />
            <span aria-hidden="true">–</span>
            <input inputMode="numeric" value={maxDraft} onChange={(event) => setMaxDraft(event.target.value)} placeholder="Max" aria-label="Maximum price in naira" />
            <button>Apply</button>
          </form>
          <div className={styles.presets} aria-label="Price ranges">{pricePresets.map(([label, min, max]) => <button key={label} aria-pressed={price.min === min && price.max === max} className={price.min === min && price.max === max ? styles.activeFilter : ''} onClick={() => choosePreset(min, max)}>{label}</button>)}</div>
          <label className={styles.ratingSelect}><span className={styles.refineLabel}>Rating</span><select value={minRating} disabled={!ratingsAvailable && !minRating} onChange={(event) => setMinRating(Number(event.target.value))}>{ratingOptions.map(([label, value]) => <option key={value} value={value}>{label}</option>)}</select>{!ratingsAvailable && <small>Ratings coming soon</small>}</label>
        </div>
        {filtered && <div className={styles.activeChips} aria-label="Active filters">
          {submittedQuery && <button onClick={() => { setQuery(''); setSubmittedQuery(''); }}>“{submittedQuery}” <span aria-hidden="true">×</span><span className={styles.srOnly}>Remove search</span></button>}
          {category && <button onClick={() => setCategory('')}>{categoryOptions.find(([, value]) => value === category)?.[0]} <span aria-hidden="true">×</span><span className={styles.srOnly}>Remove category</span></button>}
          {priceLabel && <button onClick={() => choosePreset(price.min, price.max)}>{priceLabel} <span aria-hidden="true">×</span><span className={styles.srOnly}>Remove price filter</span></button>}
          {minRating > 0 && <button onClick={() => setMinRating(0)}>{minRating}★ & up <span aria-hidden="true">×</span><span className={styles.srOnly}>Remove rating filter</span></button>}
          <button className={styles.clearAll} onClick={clearFilters}>Clear all</button>
        </div>}
        {loading ? <div className={styles.grid} aria-live="polite" aria-busy="true"><span className={styles.srOnly}>Loading approved products</span>{Array.from({ length: 8 }, (_, index) => <article key={index} className={styles.skeletonCard} aria-hidden="true"><div data-shimmer="" /><i data-shimmer="" /><i data-shimmer="" /><b data-shimmer="" /></article>)}</div> : loadError ? <div className={styles.statePanel} role="alert"><span><Icon name="alert-triangle" size={28}/></span><h3>We couldn’t load the marketplace</h3><p>{loadError}</p><button onClick={() => setReloadKey((key) => key + 1)}>Try again</button></div> : visibleProducts.length ? <><div className={styles.grid}>{visibleProducts.map((product) => <ProductCard key={product.id ?? product.name} product={product} grid onAdd={() => addToCart(product)} />)}</div>{nextCursor && <div className={styles.more}><button onClick={loadMore} disabled={loadingMore}>{loadingMore ? 'Loading…' : 'Show more products'}</button></div>}</> : <div className={styles.empty}><span><Icon name="search" size={28}/></span><h3>{filtered ? 'No approved products match these filters' : 'Our approved catalogue is being prepared'}</h3><p>{minRating && !ratingsAvailable ? 'Product ratings are coming soon. Clear the rating filter to see every product.' : filtered ? 'Try another keyword, widen the price range or clear the filters.' : 'No product is available to request until its vendor and listing pass Fendora review.'}</p>{filtered && <button onClick={clearFilters}>Clear filters</button>}</div>}
      </section>

      <section className={`${home.shell} ${home.newsletter}`}><div><span className={home.pill}>CURATED UPDATES</span><h2>Stay in the loop</h2><p>Receive new collections, vendor stories, and thoughtful gift ideas.</p></div><form onSubmit={(event) => { event.preventDefault(); setNotice('You’re on the Fendora updates list.'); }}><div><input required type="email" placeholder="Enter your email address" aria-label="Email address" /><button>Subscribe</button></div><small>No spam. Unsubscribe at any time.</small></form></section>
    </main>

    <footer className={home.footer} id="support"><div className={`${home.shell} ${home.footerGrid}`}><div><Link href="/" className={home.logo}><Image src="/icons/home/logo.svg" width={40} height={40} alt="" /><span><b>Fendora</b><small>MARKETPLACE</small></span></Link><p>Thoughtful products from approved vendors, coordinated through one dependable marketplace.</p><a href="mailto:officialfendora@gmail.com">officialfendora@gmail.com</a></div><div><h3>Shopping</h3><Link href="/shop">Browse products</Link><Link href="/stores">Vendor stores</Link><Link href="/saved">Saved products</Link><Link href="/cart">Cart</Link></div><div><h3>Selling</h3><Link href="/welcome">Sell on Fendora</Link><Link href="/vendor">Vendor hub</Link><Link href="/policies/vendor-agreement">Vendor standards</Link></div><div><h3>Customer care</h3><Link href="/help">Help centre</Link><Link href="/orders">Order tracking</Link><Link href="/support">Contact Fendora</Link></div><div><h3>Trust & policies</h3><Link href="/policies/refunds">Refunds & cancellations</Link><Link href="/policies/returns">Returns</Link><Link href="/policies/privacy">Privacy notice</Link><Link href="/policies/terms">Terms</Link></div></div><div className={`${home.shell} ${home.copyright}`}>Fendora is operated by Fendora Innovations Limited · RC 9980315 · Nigeria · © 2026</div></footer>
  </div>;
}
