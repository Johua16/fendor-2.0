'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, ReactNode, useEffect, useState } from 'react';
import { CatalogueProduct, getStore, listStores, MarketplaceApiError, PublicStore } from '../../lib/client/marketplace';
import { addCartItem, cartItemCount } from '../../lib/client/cart';
import { useCart } from '../../lib/client/use-cart';
import { storeHref } from '../../lib/store-slug';
import { DisplayProduct, displayProductToCartItem, ProductCard } from './home-page';
import { StoreShare } from './store-share';
import { Icon } from '../ui/icon';
import home from './home-page.module.css';
import shop from './storefront-page.module.css';
import styles from './store-pages.module.css';

const categoryArt: Record<string, Pick<DisplayProduct, 'art' | 'tint'>> = {
  flowers: { art: 'tea', tint: '#ead9cc' }, cakes: { art: 'tea', tint: '#f1dfd8' }, hampers: { art: 'bag', tint: '#ead8c6' },
  'personalised-gifts': { art: 'tamper', tint: '#ddd1c4' }, fashion: { art: 'fashion', tint: '#d8ded8' }, home: { art: 'tea', tint: '#ead9cc' }, other: { art: 'bag', tint: '#dedfe4' },
};

function toDisplayProduct(product: CatalogueProduct): DisplayProduct {
  return { id: product.id, variantId: product.variantId, name: product.title, vendor: product.vendor.name, storeSlug: product.vendor.storeSlug, price: `₦${Math.round(product.priceKobo / 100).toLocaleString('en-NG')}`, imagePath: product.imagePath, description: product.description, category: product.category, ...(categoryArt[product.category] ?? categoryArt.other) };
}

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
      <div className={home.utility}><div className={home.shell}><span className={home.betaBadge}>PUBLIC BETA</span><Link className={styles.plainLink} href="/help">Help & Support</Link><Link className={styles.plainLink} href="/welcome">Sell on Fendora</Link></div></div>
      <div className={`${home.shell} ${home.mainHeader}`}>
        <Link href="/" className={home.logo} aria-label="Fendora home"><Image src="/icons/home/logo.svg" width={40} height={40} alt="" priority /><span><b>Fendora</b><small>MARKETPLACE</small></span></Link>
        <form className={home.search} onSubmit={search} role="search"><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search products across Fendora" aria-label="Search products" /><button aria-label="Submit search"><Icon name="search" size={19}/></button></form>
        <nav className={home.actions} aria-label="Account actions">
          <Link href="/account"><Icon name="user" size={21}/><span>Account</span></Link>
          <Link href="/help"><Icon name="circle-help" size={21}/><span>Help</span></Link>
          <Link href="/cart" className={home.cart}><Icon name="shopping-cart" size={23}/><span>Cart</span>{cartCount > 0 && <b>{cartCount}</b>}</Link>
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

export function VendorStorePage({ slug }: { slug: string }) {
  const router = useRouter();
  const [store, setStore] = useState<PublicStore | null>(null);
  const [products, setProducts] = useState<DisplayProduct[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [error, setError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [notice, setNotice] = useState('');
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setState('loading');
    getStore(slug, undefined, controller.signal).then((result) => {
      if (result.store.slug !== slug) { router.replace(storeHref(result.store.slug)); return; }
      setStore(result.store); setProducts(result.products.map(toDisplayProduct)); setCursor(result.nextCursor); setState('ready');
      document.title = `${result.store.name} — Fendora store`;
    }).catch((e: unknown) => {
      if (controller.signal.aborted) return;
      if (e instanceof MarketplaceApiError && e.status === 404) setState('missing');
      else { setError(e instanceof Error ? e.message : 'Fendora could not load this store.'); setState('error'); }
    });
    return () => controller.abort();
  }, [slug, router]);

  async function loadMore() {
    if (!cursor) return;
    setLoadingMore(true);
    try { const next = await getStore(slug, cursor); setProducts((p) => [...p, ...next.products.map(toDisplayProduct)]); setCursor(next.nextCursor); }
    catch (e) { setNotice(e instanceof Error ? e.message : 'Could not load more products.'); }
    finally { setLoadingMore(false); }
  }

  function addToCart(product: DisplayProduct) { addCartItem(displayProductToCartItem(product)); setNotice(`${product.name} added to cart`); }

  return <Chrome notice={notice} clearNotice={() => setNotice('')}>
    <div className={`${home.shell} ${styles.body}`}>
      {state === 'loading' ? <div className={shop.statePanel} aria-live="polite"><span className={shop.loader} /><h3>Opening store</h3><p>Fendora is loading this vendor’s approved products.</p></div>
        : state === 'missing' ? <StatePanel title="This store isn’t available" text="The link may be mistyped, or the vendor is not currently approved on Fendora." action={<Link className={styles.button} href="/stores">See all vendor stores</Link>} />
        : state === 'error' ? <StatePanel title="We couldn’t load this store" text={error} action={<button className={styles.button} onClick={() => window.location.reload()}>Try again</button>} />
        : store && <>
          <nav className={styles.crumbs} aria-label="Breadcrumb"><Link href="/">Home</Link><span>/</span><Link href="/stores">Vendor stores</Link><span>/</span><b>{store.name}</b></nav>
          <section className={styles.hero}>
            <span className={styles.avatar} aria-hidden="true">{initials(store.name)}</span>
            <div>
              <p className={home.kicker}>VERIFIED FENDORA VENDOR</p>
              <h1>{store.name}</h1>
              <p className={styles.meta}><span><Icon name="check" size={14}/> Business checked by Fendora</span>{since(store) && <span>Approved since {since(store)}</span>}<span>{products.length}{cursor ? '+' : ''} live product{products.length === 1 ? '' : 's'}</span></p>
              <button type="button" className={styles.shareButton} aria-expanded={sharing} onClick={() => setSharing((v) => !v)}><Icon name="arrow-right" size={15}/> {sharing ? 'Hide sharing' : 'Share this store'}</button>
            </div>
            <div className={styles.promise}><strong>Ordered and delivered through Fendora</strong><small>The vendor confirms your exact stock first. Fendora handles packaging, payment and delivery, and keeps your details private.</small></div>
          </section>
          {sharing && <div className={styles.shareBlock}><StoreShare slug={store.slug} name={store.name} audience="customer" /></div>}
          <section className={styles.products}>
            <h2>Products from {store.name}</h2>
            {products.length ? <div className={shop.grid}>{products.map((product) => <ProductCard key={product.id} product={product} onAdd={() => addToCart(product)} />)}</div>
              : <StatePanel title="No live products yet" text="This vendor’s listings are being prepared or reviewed. Check back soon, or browse the rest of the marketplace." action={<Link className={styles.button} href="/shop">Browse all products</Link>} />}
            {cursor && <button className={styles.more} disabled={loadingMore} onClick={loadMore}>{loadingMore ? 'Loading…' : 'Show more products'}</button>}
          </section>
        </>}
    </div>
  </Chrome>;
}

export function StoreDirectoryPage() {
  const [stores, setStores] = useState<(PublicStore & { productCount: number })[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    listStores(controller.signal).then((r) => setStores(r.stores)).catch((e: unknown) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Fendora could not load vendor stores.'); });
    return () => controller.abort();
  }, []);
  return <Chrome>
    <div className={`${home.shell} ${styles.body}`}>
      <section className={shop.intro}><div><p className={home.kicker}>FENDORA VENDORS</p><h1>Shop by vendor</h1><p>Every store here belongs to a business Fendora has checked and approved. Orders still go through Fendora, so stock is confirmed before you pay.</p></div></section>
      {error ? <StatePanel title="We couldn’t load vendor stores" text={error} />
        : !stores ? <div className={shop.statePanel} aria-live="polite"><span className={shop.loader} /><h3>Loading vendor stores</h3><p>Fendora is checking approved vendors.</p></div>
        : !stores.length ? <StatePanel title="Vendor stores are being prepared" text="Approved vendors appear here once they have a live product." action={<Link className={styles.button} href="/shop">Browse all products</Link>} />
        : <div className={styles.directory}>{stores.map((store) => <Link key={store.slug} href={storeHref(store.slug)} className={styles.storeCard}>
            <span className={styles.avatar} aria-hidden="true">{initials(store.name)}</span>
            <div><h2>{store.name}</h2><p>{store.productCount} live product{store.productCount === 1 ? '' : 's'}{since(store) ? ` · Approved since ${since(store)}` : ''}</p></div>
            <b>Visit store <Icon name="arrow-right" size={14}/></b>
          </Link>)}</div>}
    </div>
  </Chrome>;
}
