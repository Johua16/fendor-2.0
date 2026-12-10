'use client';

import Image from 'next/image';
import Link from 'next/link';
import { FormEvent, useEffect, useState, ViewTransition } from 'react';
import { addCartItem, cartItemCount } from '../../lib/client/cart';
import { useCart } from '../../lib/client/use-cart';
import { flyToCart } from '../../lib/client/motion';
import { CatalogueProduct, listProducts, MarketplaceApiError } from '../../lib/client/marketplace';
import { Icon, type IconName } from '../ui/icon';
import { ProductPhoto } from '../ui/product-photo';
import styles from './home-page.module.css';
import { HeroShowcase } from './hero-showcase';
import { storeHref } from '../../lib/store-slug';

// The categories vendors can list under (server/catalogue `categories`). Menus and the category grid link to filtered /shop.
export const marketplaceCategories: [label: string, value: string, icon: IconName][] = [
  ['Flowers', 'flowers', 'sparkles'], ['Cakes', 'cakes', 'cooking-pot'], ['Hampers', 'hampers', 'shopping-basket'],
  ['Personalised gifts', 'personalised-gifts', 'gift'], ['Fashion', 'fashion', 'shirt'], ['Home', 'home', 'home'], ['Other gifts', 'other', 'package'],
];
export const categoryHref = (value: string) => `/shop?category=${encodeURIComponent(value)}`;

/** Header category bar shared by the homepage, product and cart pages. */
export function CategoryNav() {
  return <nav className={`${styles.shell} ${styles.categoryNav}`} aria-label="Marketplace categories">
    <Link href="/shop" className={styles.allCategories}><Icon name="menu" size={18} /> All Categories</Link>
    {marketplaceCategories.slice(0, 6).map(([label, value]) => <Link key={value} href={categoryHref(value)}>{label}</Link>)}
    <Link href="/stores">Vendor stores</Link>
  </nav>;
}

export type DisplayProduct = {
  id?: string;
  variantId?: string;
  name: string;
  vendor: string;
  storeSlug?: string;
  price: string;
  old?: string;
  tint: string;
  art: string;
  imagePath?: string | null;
  /** First extra gallery photo, shown on hover on desktop. */
  hoverImagePath?: string | null;
  description?: string;
  category?: string;
};

const categoryArt: Record<string, Pick<DisplayProduct, 'art' | 'tint'>> = {
  flowers: { art: 'tea', tint: '#ead9cc' }, cakes: { art: 'tea', tint: '#f1dfd8' }, hampers: { art: 'bag', tint: '#ead8c6' },
  'personalised-gifts': { art: 'tamper', tint: '#ddd1c4' }, fashion: { art: 'fashion', tint: '#d8ded8' }, home: { art: 'tea', tint: '#ead9cc' }, other: { art: 'bag', tint: '#dedfe4' },
};

function catalogueProduct(product: CatalogueProduct): DisplayProduct {
  return { id: product.id, variantId: product.variantId, name: product.title, vendor: product.vendor?.name ?? 'Approved Fendora vendor', storeSlug: product.vendor?.storeSlug, price: `₦${Math.round(product.priceKobo / 100).toLocaleString('en-NG')}`, old: product.compareAtKobo && product.compareAtKobo > product.priceKobo ? `₦${Math.round(product.compareAtKobo / 100).toLocaleString('en-NG')}` : undefined, imagePath: product.imagePath, hoverImagePath: product.galleryPaths?.[0], description: product.description, category: product.category, ...(categoryArt[product.category] ?? categoryArt.other) };
}

export function ProductArt({ type, tint }: { type: string; tint: string }) {
  return <div className={`${styles.productArt} ${styles[type]}`} style={{ backgroundColor: /^#[0-9a-f]{6}$/i.test(tint) ? `var(--c-${tint.slice(1).toLowerCase()}, ${tint})` : tint }} aria-hidden="true"><span /></div>;
}

export function productHref(product: DisplayProduct) {
  return `/product/${product.id ?? product.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}`;
}

export function displayProductToCartItem(product: DisplayProduct) {
  return {
    id: product.variantId ?? product.id ?? productHref(product),
    productId: product.id,
    variantId: product.variantId,
    name: product.name,
    vendor: product.vendor,
    priceKobo: Number(product.price.replace(/\D/g, '')) * 100,
    oldPriceKobo: product.old ? Number(product.old.replace(/\D/g, '')) * 100 : undefined,
    art: product.art,
    tint: product.tint,
    imagePath: product.imagePath,
    option: 'Standard finish',
  };
}

/** The photo name shared by a product card and its product page, so the photo morphs between them. */
export const productMorphName = (id: string) => `product-${id}`;

/**
 * `grid` marks a card in a grid where each product appears once (the shop): only there does the
 * photo morph into the product page and the card rise in on scroll. Home rails repeat products,
 * and a shared photo name must be unique on the page.
 */
export function ProductCard({ product, compact = false, grid = false, onAdd }: { product: DisplayProduct; compact?: boolean; grid?: boolean; onAdd?: () => void }) {
  const visual = product.imagePath ? <ProductPhoto className={styles.productImage} src={product.imagePath} hoverSrc={product.hoverImagePath} sizes="(max-width: 720px) 55vw, 25vw" alt={product.name} /> : <ProductArt type={product.art} tint={product.tint} />;
  return <article className={`${styles.productCard} ${compact ? styles.compactCard : ''}`} data-reveal={grid ? '' : undefined}>
    {grid && product.id ? <ViewTransition name={productMorphName(product.id)} share="morph" default="none">{visual}</ViewTransition> : visual}
    <div className={styles.vendorLine}><span className={styles.verifiedDot}><Icon name="check" size={12} /></span>{product.storeSlug ? <Link href={storeHref(product.storeSlug)}>{product.vendor}</Link> : product.vendor}</div>
    {/* The name link stretches over the whole card, so a tap anywhere opens the product. */}
    <h3><Link className={styles.productLink} href={productHref(product)}>{product.name}</Link></h3>
    <div className={styles.priceRow}><strong data-price="">{product.price}</strong>{product.old && <del>{product.old}</del>}</div>
    {!compact && <small>Exact stock is confirmed by the vendor before checkout.</small>}
    {onAdd && <button className={styles.addButton} onClick={(event) => { flyToCart(event.currentTarget.closest('article')?.firstElementChild, event.currentTarget); onAdd(); }}>Add to cart</button>}
  </article>;
}

export function HomePage() {
  const { items: cartItems } = useCart();
  const cartCount = cartItemCount(cartItems);
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  const [catalogue, setCatalogue] = useState<DisplayProduct[]>([]);
  const [catalogueState, setCatalogueState] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const controller = new AbortController();
    listProducts({ limit: 12 }, controller.signal).then(({ products: result }) => {
      setCatalogue(result.map(catalogueProduct));
      setCatalogueState('ready');
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      setCatalogue([]);
      setCatalogueState('error');
      setNotice(error instanceof MarketplaceApiError && error.status === 503 ? 'The live marketplace is temporarily unavailable.' : 'Fendora could not load the live catalogue.');
    });
    return () => controller.abort();
  }, []);

  function handleSearch(event: FormEvent) {
    event.preventDefault();
    const query = search.trim();
    if (query) window.location.href = `/shop?q=${encodeURIComponent(query)}`;
    else setNotice('Type what you are looking for first.');
  }

  function addToCart(product: DisplayProduct) {
    addCartItem(displayProductToCartItem(product));
    setNotice(`${product.name} has been added to your cart.`);
  }

  return <div className={styles.page}>
    <header className={styles.header}>
      <div className={styles.utility}><div className={styles.shell}><span className={styles.betaBadge}>PUBLIC BETA</span><Link className={styles.utilityLink} href="/help">Help & Support</Link><Link className={styles.utilityLink} href="/welcome">Sell on Fendora</Link></div></div>
      <div className={`${styles.shell} ${styles.mainHeader}`}>
        <Link href="/" className={styles.logo} aria-label="Fendora home"><Image src="/icons/home/logo.svg" width={40} height={40} alt="" priority /><span><b>Fendora</b><small>MARKETPLACE</small></span></Link>
        <form className={styles.search} onSubmit={handleSearch} role="search">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products, brands and categories" aria-label="Search Fendora" />
          <button aria-label="Submit search"><Icon name="search" size={19} /></button>
        </form>
        <nav className={styles.actions} aria-label="Account actions">
          <Link href="/account" aria-label="My Account"><Icon name="user" size={21} /><span>My Account</span></Link>
          <Link href="/help"><Icon name="circle-help" size={21} /><span>Help</span></Link>
          <Link href="/cart" className={styles.cart} data-cart-target=""><Icon name="shopping-cart" size={23} /><span>Cart</span>{cartCount > 0 && <b>{cartCount}</b>}</Link>
        </nav>
      </div>
      <CategoryNav />
    </header>

    {notice && <button className={styles.toast} onClick={() => setNotice('')} aria-live="polite">{notice}<span>×</span></button>}

    <main>
      <HeroShowcase />

      <section className={`${styles.shell} ${styles.section}`} id="categories">
        <div className={styles.sectionHead}><div><p className={styles.kicker}>SHOP YOUR WAY</p><h2>Browse popular categories</h2></div><Link href="/shop">View all <span>→</span></Link></div>
        <div className={styles.categoryGrid}>{marketplaceCategories.map(([name, value, icon]) => <Link href={categoryHref(value)} className={styles.category} key={value}><span><Icon name={icon} size={25}/></span><b>{name}</b></Link>)}</div>
      </section>

      <section className={`${styles.shell} ${styles.section} ${styles.panel}`}>
        <div className={styles.sectionHead}><div className={styles.titleWithBadge}><span className={styles.pill}>FLASH WINDOW</span><div><h2>Deals worth discovering</h2><p>Limited offers from verified vendors. Stock is confirmed before payment.</p></div></div><Link href="/shop">View all deals <span>→</span></Link></div>
        {catalogueState === 'loading' ? <div className={styles.catalogueState}>Loading approved products…</div> : catalogueState === 'error' ? <div className={styles.catalogueState}>Live products are unavailable right now. <Link href="/shop">Try the marketplace again</Link>.</div> : catalogue.length ? <div className={styles.productScroller}>{catalogue.slice(0, 6).map((product) => <ProductCard key={product.id} product={product} onAdd={() => addToCart(product)} />)}</div> : <div className={styles.catalogueState}><strong>Our approved catalogue is being prepared.</strong><br />No product is available to request until its vendor and listing pass Fendora review.</div>}
      </section>

      {catalogueState === 'ready' && catalogue.length > 0 && <section className={`${styles.shell} ${styles.section}`} id="popular">
        <div className={styles.sectionHead}><div><p className={styles.kicker}>CUSTOMER FAVOURITES</p><h2>Popular right now</h2></div><Link href="/shop">Shop all products <span>→</span></Link></div>
        <div className={styles.popularGrid}>{catalogue.slice(0, 5).map((product) => <ProductCard key={product.id} product={product} compact onAdd={() => addToCart(product)} />)}</div>
      </section>}

      {catalogue.length > 0 && <section className={`${styles.shell} ${styles.section} ${styles.discovery}`}>
        <div><p className={styles.kicker}>NEW TO THE MARKETPLACE</p><h2>Fresh approved products</h2><div className={styles.recentList}>{catalogue.slice(0, 3).map((p) => <ProductCard key={p.id} product={p} compact />)}</div></div>
        <div><p className={styles.kicker}>MORE TO EXPLORE</p><h2>Made for thoughtful gifting</h2><div className={styles.recentList}>{catalogue.slice(3, 6).map((p) => <ProductCard key={p.id} product={p} compact />)}</div></div>
      </section>}

      <section className={`${styles.shell} ${styles.section} ${styles.trust}`} id="how-it-works">
        <div className={styles.centeredHead}><p className={styles.kicker}>PERSONALISED GIFTING, STEP BY STEP</p><h2>From a thoughtful idea to a coordinated delivery</h2><p>Fendora keeps the customer journey clear while approved vendors focus on supplying the product.</p></div>
        <div className={styles.trustGrid}>{[
          ['shopping-basket', '1. Choose an approved product', 'Browse only listings approved for the public catalogue. Availability is still confirmed for your exact quantity.'],
          ['message-circle', '2. Personalise the request', 'Tell us about the recipient, occasion and relationship, then add a message and packaging preference.'],
          ['package', '3. Vendor confirms exact stock', 'The approved vendor reserves the requested quantity. A listing is never treated as in stock before this step.'],
          ['truck', '4. Review, pay and follow delivery', 'Review product, packaging and delivery costs before checkout. Fendora then coordinates preparation and delivery updates.'],
        ].map(([icon, title, copy]) => <article key={title}><span aria-hidden="true"><Icon name={icon as IconName} size={26}/></span><h3>{title}</h3><p>{copy}</p></article>)}</div>
      </section>

      <section className={`${styles.shell} ${styles.section} ${styles.trust}`}>
        <div className={styles.centeredHead}><h2>Why shop on Fendora</h2><p>Built to make discovery, confirmation, and fulfilment feel clear from the start.</p></div>
        <div className={styles.trustGrid}>{[
          ['shield-check', 'Approved vendors', 'Vendors submit identity and business information before their products can be approved.'],
          ['package', 'Stock confirmation', 'The vendor confirms and reserves the exact quantity before checkout can open.'],
          ['truck', 'Clear order updates', 'Follow each order through stock confirmation, payment, preparation, and fulfilment.'],
          ['message-circle', 'Fendora support', 'Questions and order issues stay inside Fendora so every request has a visible record.'],
        ].map(([icon, title, copy]) => <article key={title}><span aria-hidden="true"><Icon name={icon as IconName} size={26}/></span><h3>{title}</h3><p>{copy}</p></article>)}</div>
      </section>

      <section className={`${styles.shell} ${styles.vendorCta}`}>
        <div><span className={styles.lightPill}>VENDOR APPLICATIONS OPEN</span><h2>Have products to sell? Meet Fendora.</h2><p>Join a marketplace built around verified products, responsive stock confirmation, and a clear order process.</p><div className={styles.heroButtons}><Link href="/signup" className={styles.primaryButton}>Open your storefront</Link><a href="#support" className={styles.secondaryButton}>Learn how it works</a></div></div>
        <div className={styles.protocol}><h3>WHAT WE LOOK FOR</h3><ul><li>Verified identity and business details</li><li>Accurate product and stock information</li><li>Fast responses to order requests</li><li>Reliable preparation and handover</li></ul></div>
      </section>

      <section className={`${styles.shell} ${styles.newsletter}`}><div><span className={styles.pill}>CURATED UPDATES</span><h2>Stay in the loop</h2><p>Receive new collections, vendor stories, and thoughtful gift ideas.</p></div><form onSubmit={(e) => { e.preventDefault(); setNotice('You’re on the Fendora updates list.'); }}><div><input required type="email" placeholder="Enter your email address" aria-label="Email address" /><button>Subscribe</button></div><small>No spam. Unsubscribe at any time.</small></form></section>
    </main>

    <footer className={styles.footer} id="support"><div className={`${styles.shell} ${styles.footerGrid}`}><div><Link href="/" className={styles.logo}><Image src="/icons/home/logo.svg" width={40} height={40} alt="" /><span><b>Fendora</b><small>MARKETPLACE</small></span></Link><p>Thoughtful products from approved vendors, coordinated through one dependable marketplace.</p><a href="mailto:officialfendora@gmail.com">officialfendora@gmail.com</a></div><div><h3>Shopping</h3><Link href="/shop">Browse products</Link><Link href="/saved">Saved products</Link><Link href="/cart">Cart</Link></div><div><h3>Customer care</h3><Link href="/help">Help centre</Link><Link href="/orders">Order tracking</Link><Link href="/support">Contact Fendora</Link></div><div><h3>Trust & policies</h3><Link href="/policies/refunds">Refunds & cancellations</Link><Link href="/policies/returns">Returns</Link><Link href="/policies/privacy">Privacy notice</Link><Link href="/policies/terms">Marketplace terms</Link><Link href="/policies/vendor-agreement">Vendor agreement</Link></div></div><div className={`${styles.shell} ${styles.copyright}`}>Fendora is operated by Fendora Innovations Limited · RC 9980315 · Nigeria · © 2026</div></footer>
  </div>;
}
