'use client';

import Image from 'next/image';
import Link from 'next/link';
import { FormEvent, startTransition, useEffect, useRef, useState, ViewTransition } from 'react';
import { createOrderRequest, getProduct, MarketplaceApiError, saveOrderPersonalisation } from '../../lib/client/marketplace';
import { addCartItem, cartItemCount } from '../../lib/client/cart';
import { useCart } from '../../lib/client/use-cart';
import { flyToCart } from '../../lib/client/motion';
import { useWishlist } from '../../lib/client/use-wishlist';
import { CategoryNav, DisplayProduct, displayProductToCartItem, ProductArt, productMorphName } from './home-page';
import { Icon } from '../ui/icon';
import { VerifiedBadge } from '../ui/verified-badge';
import home from './home-page.module.css';
import styles from './product-detail-page.module.css';
import { storeHref } from '../../lib/store-slug';
import { RatingLine, ReviewsSection } from './reviews';
import { SiteFooter, UtilityBar } from './site-chrome';
import { GiftNote } from './gift-note';
import { NearbyVendorsCard } from './nearby-vendors';

/** What the server already knows when the page opens: lets the photo show (and morph in from its card) before the details load. */
export type ProductPreview = { title: string; imagePath: string };

export function ProductDetailPage({ slug, preview }: { slug: string; preview?: ProductPreview }) {
  const [product, setProduct] = useState<DisplayProduct | null>(null);
  const [burst, setBurst] = useState(0);
  const visualRef = useRef<HTMLDivElement>(null);
  const morphName = productMorphName(slug.toLowerCase());
  const [productError, setProductError] = useState('');
  const [flashSale, setFlashSale] = useState<{ title: string; percentOff: number; endsAt: string } | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [gallery, setGallery] = useState(0);
  // Cover first, then the vendor's extra images in their chosen order.
  const [photos, setPhotos] = useState<string[]>([]);
  const [touchX, setTouchX] = useState<number | null>(null);
  const [soldOut, setSoldOut] = useState(false);
  const [closed, setClosed] = useState(false);
  const [alerting, setAlerting] = useState(false);
  const wishlist = useWishlist();
  const saved = wishlist.isSaved(product?.id);
  const alertOn = wishlist.hasAlert(product?.id);
  const [gift, setGift] = useState('standard');
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [requesting, setRequesting] = useState(false);
  const { items: cartItems } = useCart();
  const cartCount = cartItemCount(cartItems);
  const unitPrice = product ? Number(product.price.replace(/\D/g, '')) : 0;
  const oldUnitPrice = product?.old ? Number(product.old.replace(/\D/g, '')) : null;

  useEffect(() => {
    const controller = new AbortController();
    setProduct(null);
    setProductError('');
    getProduct(slug, controller.signal).then(({ product: result }) => {
      const visual = result.category === 'fashion' ? { art: 'fashion', tint: '#d8ded8' } : result.category === 'home' ? { art: 'tea', tint: '#ead9cc' } : { art: 'bag', tint: '#ead8c6' };
      // A transition lets a photo morph that is still playing finish before the details swap in.
      startTransition(() => {
        setSoldOut(result.availability === 'out_of_stock');
        setClosed(result.vendorOpen === false);
        setPhotos(result.imagePath ? [result.imagePath, ...(result.galleryPaths ?? [])] : []);
        setGallery(0);
        setFlashSale(result.flashSale ?? null);
        setProduct({ id: result.id, variantId: result.variantId, name: result.title, description: result.description, category: result.category, vendor: result.vendor?.name ?? 'Approved Fendora vendor', storeSlug: result.vendor?.storeSlug, price: `₦${Math.round(result.priceKobo / 100).toLocaleString('en-NG')}`, old: result.compareAtKobo && result.compareAtKobo > result.priceKobo ? `₦${Math.round(result.compareAtKobo / 100).toLocaleString('en-NG')}` : undefined, imagePath: result.imagePath, ...visual });
      });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setProductError(error instanceof Error ? error.message : 'Fendora could not load this product.');
    });
    return () => controller.abort();
  }, [slug]);

  function showPhoto(index: number) {
    if (photos.length) setGallery((index + photos.length) % photos.length);
  }

  function runSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    window.location.href = '/shop';
  }

  async function requestOrder() {
    if (!product?.variantId) {
      setNotice('This product is not connected to an approved catalogue listing.');
      return;
    }
    setRequesting(true);
    const storageKey = `fendor-order-request:${product.variantId}`;
    const clientRequestId = window.sessionStorage.getItem(storageKey) ?? window.crypto.randomUUID();
    window.sessionStorage.setItem(storageKey, clientRequestId);
    try {
      const { order } = await createOrderRequest(product.variantId, quantity, clientRequestId);
      if (gift === 'gift') await saveOrderPersonalisation(order.id, order.version, { giftMessage: message.trim(), packagingPreference: 'Gift preparation requested' });
      window.sessionStorage.removeItem(storageKey);
      window.location.href = `/orders/${order.id}`;
    } catch (error) {
      if (error instanceof MarketplaceApiError && error.status === 401) {
        window.sessionStorage.setItem('fendor-intended-order', JSON.stringify({ productId: product.id, variantId: product.variantId, quantity, gift, message }));
        window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
        return;
      }
      setNotice(error instanceof Error ? error.message : 'Fendora could not send this request.');
    } finally {
      setRequesting(false);
    }
  }

  function addProductToCart(button?: Element) {
    if (!product) return;
    flyToCart(visualRef.current, button);
    addCartItem({ ...displayProductToCartItem(product), quantity, option: gift === 'gift' ? 'Gift preparation requested' : 'Standard order' });
    setNotice(`Added to your cart: ${product.name}`);
  }

  async function saveProduct() {
    if (!product?.id || !product.variantId) return;
    const item = { ...displayProductToCartItem(product), productId: product.id, variantId: product.variantId };
    try {
      const nowSaved = await wishlist.toggle(item);
      if (nowSaved) setBurst((count) => count + 1);
      setNotice(nowSaved ? `${product.name} added to your wishlist.` : `${product.name} removed from your wishlist.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Fendora could not update your wishlist.');
    }
  }

  async function toggleRestockAlert() {
    if (!product?.id) return;
    setAlerting(true);
    try {
      const result = await wishlist.toggleAlert(product.id);
      if (result === 'sign-in') { window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`; return; }
      setNotice(result ? `We will email you when ${product.name} is back in stock.` : `Back-in-stock alert turned off for ${product.name}.`);
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'IN_STOCK') setSoldOut(false);
      setNotice(error instanceof Error ? error.message : 'Fendora could not update this alert.');
    } finally {
      setAlerting(false);
    }
  }

  const header = <>
      <header className={home.header}>
        <UtilityBar />
        <div className={`${home.shell} ${home.mainHeader}`}>
          <Link href="/" className={home.logo} aria-label="Fendora home"><Image src="/icons/home/logo.svg" width={40} height={40} alt="" priority /><span><b>Fendora</b><small>MARKETPLACE</small></span></Link>
          <form className={home.search} onSubmit={runSearch} role="search"><input placeholder="Search products, brands or vendors" aria-label="Search products" /><button aria-label="Submit search"><Icon name="search" size={19}/></button></form>
          <nav className={home.actions} aria-label="Account actions"><Link href="/account"><Icon name="user" size={21}/><span>Account</span></Link><Link href="/help"><Icon name="circle-help" size={21}/><span>Help</span></Link><Link href="/cart" className={home.cart} data-cart-target=""><Icon name="shopping-cart" size={23}/><span>Cart</span>{cartCount > 0 && <b>{cartCount}</b>}</Link></nav>
        </div>
        <CategoryNav />
      </header>
    </>;

  // While the details load, show the photo the server already knows in its final place, so a tap
  // on a product card morphs straight into it (and the largest image paints sooner).
  if (!product && !productError && preview) return <div className={home.page}>
    {header}
    <main className={home.shell} aria-busy="true">
      <nav className={styles.breadcrumb} aria-label="Breadcrumb"><Link href="/">Home</Link><span>›</span><Link href="/shop">Marketplace</Link><span>›</span><b>{preview.title}</b></nav>
      <section className={styles.showcase}>
        <div className={styles.gallery}><div className={styles.mainVisual}>
          <ViewTransition name={morphName} share="morph" default="none"><div className={styles.frame}><Image className={styles.liveProductImage} src={preview.imagePath} fill priority sizes="(max-width: 720px) 100vw, 40vw" alt={preview.title} /></div></ViewTransition>
        </div></div>
        <div className={styles.details}><h1>{preview.title}</h1><p className={styles.previewNote} aria-live="polite">Loading price and availability…</p><i className={styles.previewLine} data-shimmer="" /><i className={styles.previewLine} data-shimmer="" /></div>
      </section>
    </main>
  </div>;

  if (!product) return <div className={home.page}><main className={`${home.shell} ${styles.remoteState}`} aria-live="polite"><span>{productError ? <Icon name="alert-triangle" size={30}/> : null}</span><h1>{productError ? 'Product unavailable' : 'Loading product details'}</h1>{productError && <><p>{productError}</p><Link href="/shop">Return to the marketplace</Link></>}</main></div>;

  return <div className={home.page}>
    {header}

    {notice && <button className={home.toast} onClick={() => setNotice('')} aria-live="polite">{notice}<span>×</span></button>}

    <main className={home.shell}>
      <nav className={styles.breadcrumb} aria-label="Breadcrumb"><Link href="/">Home</Link><span>›</span><Link href="/shop">Marketplace</Link><span>›</span><b>{product.name}</b></nav>

      <section className={styles.showcase}>
        <div className={styles.gallery}>
          <div className={styles.mainVisual}>
            {/* The frame owns the height: a "fill" image is absolutely positioned and can't size its box (desktop gallery collapsed to a strip). */}
            <ViewTransition name={morphName} share="morph" default="none"><div className={styles.frame} ref={visualRef}
              onTouchStart={photos.length > 1 ? event => setTouchX(event.touches[0].clientX) : undefined}
              onTouchEnd={photos.length > 1 ? event => { if (touchX === null) return; const moved = event.changedTouches[0].clientX - touchX; setTouchX(null); if (Math.abs(moved) > 40) showPhoto(gallery + (moved < 0 ? 1 : -1)); } : undefined}>
              {photos.length ? <Image key={photos[gallery]} className={styles.liveProductImage} src={photos[gallery] ?? photos[0]} fill sizes="(max-width: 720px) 100vw, 40vw" alt={photos.length > 1 ? `${product.name}, image ${gallery + 1} of ${photos.length}` : product.name} priority={gallery === 0 && Boolean(preview)} /> : <ProductArt type={product.art} tint={[product.tint, '#f2dfd6', '#dedfe4'][gallery]} />}
              {photos.length > 1 && <>
                <button type="button" className={`${styles.photoNav} ${styles.photoPrev}`} onClick={() => showPhoto(gallery - 1)} aria-label="Previous image"><Icon name="chevron-left" size={20} /></button>
                <button type="button" className={`${styles.photoNav} ${styles.photoNext}`} onClick={() => showPhoto(gallery + 1)} aria-label="Next image"><Icon name="chevron-right" size={20} /></button>
                <span className={styles.photoCount} aria-live="polite">{gallery + 1} / {photos.length}</span>
              </>}
            </div></ViewTransition>
            <div className={styles.badges}><span>APPROVED LISTING</span><small>Stock confirmation required</small></div>
            <button className={`${styles.save} ${saved ? styles.saved : ''}`} onClick={saveProduct} aria-label={saved ? 'Remove from wishlist' : 'Save to wishlist'} aria-pressed={saved}>{burst > 0 && <span key={`burst-${burst}`} className={styles.burst} aria-hidden="true" />}<Icon key={`heart-${burst}`} name="heart" size={20} fill={saved?'currentColor':'none'}/></button>
          </div>
          {photos.length > 1 && <div className={styles.photoThumbs}>{photos.map((path, index) => <button type="button" key={path} className={gallery === index ? styles.activeThumb : ''} onClick={() => setGallery(index)} aria-label={`View product image ${index + 1}`} aria-current={gallery === index}><Image src={path} width={88} height={88} sizes="88px" alt="" /></button>)}</div>}
          {!photos.length && <div className={styles.thumbnails}>{[product.tint, '#f2dfd6', '#dedfe4'].map((tint, index) => <button key={tint} className={gallery === index ? styles.activeThumb : ''} onClick={() => setGallery(index)} aria-label={`View product image ${index + 1}`}><ProductArt type={product.art} tint={tint} /></button>)}</div>}
          <div className={styles.microProof}><span>✓ Public catalogue approved</span><span>Communication stays on Fendora</span></div>
        </div>

        <div className={styles.details}>
          <div className={styles.brandRow}><b className={styles.soldBy}><Link href="#vendor">{product.storeSlug ? <>Sold by {product.vendor}</> : <>Sold by an {product.vendor.toLowerCase()}</>}</Link>{product.storeSlug && <VerifiedBadge size="sm" explain />}</b><span>Listing ID: {slug.slice(0, 8).toUpperCase()}</span></div>
          <h1>{product.name}</h1>
          {product.id && <RatingLine kind="product" id={product.id} />}
          {product.storeSlug && <div className={styles.askRow}><span>Have a question before you order?</span><Link className={styles.askButton} href={`/messages?store=${encodeURIComponent(product.storeSlug)}&product=${encodeURIComponent(product.id ?? slug)}`}><Icon name="message-circle" size={16} /> Ask the vendor</Link></div>}
          {closed ? <div className={`${styles.confirmation} ${styles.soldOut}`} role="note"><b><i /> Not taking orders right now</b><span>This vendor has closed their store for now. Use “Ask the vendor” to find out when they reopen.</span></div> : soldOut ? <div className={`${styles.confirmation} ${styles.soldOut}`}><b><i /> Sold out right now</b><span>Get an email and a Fendora notification as soon as the vendor restocks.</span><button type="button" className={styles.notifyButton} disabled={alerting || !wishlist.ready} aria-pressed={alertOn} onClick={toggleRestockAlert}><Icon name="bell" size={16}/>{alertOn ? 'Alert on · turn off' : wishlist.mode === 'account' ? 'Notify me when back in stock' : 'Sign in to get a restock alert'}</button></div> : <div className={styles.confirmation}><b><i /> Confirmation required</b><span>Vendor checks current stock after your request</span></div>}

          <div className={styles.benefits}><h2>PRODUCT HIGHLIGHTS</h2><ul><li><b>Verified listing:</b> reviewed before publication on Fendora.</li><li><b>Clear product details:</b> price and selected options are recorded with your request.</li><li><b>Protected communication:</b> order updates stay inside the Fendora process.</li><li><b>Flexible gifting:</b> choose packaging and add a recipient message.</li></ul></div>

          <fieldset className={styles.options}><legend>How should this be prepared?</legend><button type="button" className={gift === 'standard' ? styles.selectedOption : ''} onClick={() => setGift('standard')}><b>Standard order</b><small>Product only</small></button><button type="button" className={gift === 'gift' ? styles.selectedOption : ''} onClick={() => setGift('gift')}><b>Prepare as a gift</b><small>Packaging confirmed later</small></button></fieldset>
          {gift === 'gift' && <label className={styles.message}>Gift message <textarea value={message} maxLength={180} onChange={(event) => setMessage(event.target.value)} placeholder="Write a short message for the recipient" /><small>{message.length}/180 characters</small></label>}
          {gift === 'gift' && <GiftNote message={message} />}
          <div className={styles.quantity}><b>Quantity</b><div><button onClick={() => setQuantity(Math.max(1, quantity - 1))} aria-label="Decrease quantity">−</button><span>{quantity}</span><button onClick={() => setQuantity(Math.min(10, quantity + 1))} aria-label="Increase quantity">+</button></div><small>Maximum 10 per order</small></div>
          <div className={styles.processNote}><b>What happens after you request?</b><span>Fendora sends the request to the vendor, records the stock response, and opens checkout only after the complete order total is ready.</span></div>
        </div>

        <aside className={styles.sidebar}>
          <section className={styles.vendorCard} id="vendor"><div className={styles.vendorTitle}><span>{product.storeSlug ? product.vendor.trim().charAt(0).toUpperCase() : 'FV'}</span><div><small>{product.storeSlug ? 'FENDORA-VERIFIED VENDOR' : 'APPROVED MARKETPLACE VENDOR'}</small><h2>{product.storeSlug ? <>{product.vendor} <VerifiedBadge size="md" /></> : 'Fendora vendor'}</h2></div></div><div className={styles.vendorFacts}><span><b>Marketplace status</b>Approved</span><span><b>Exact stock</b>Confirmed after request</span></div>{product.storeSlug ? <><Link href={storeHref(product.storeSlug)}>Visit {product.vendor}’s store</Link><Link href={`/messages?store=${encodeURIComponent(product.storeSlug)}&product=${encodeURIComponent(product.id ?? slug)}`}>Ask {product.vendor} a question</Link></> : <Link href="/shop">Browse approved listings</Link>}</section>
          <section className={styles.orderCard}><small>PRODUCT PRICE</small><div className={styles.price}><strong data-price="">₦{(unitPrice * quantity).toLocaleString()}</strong>{oldUnitPrice !== null && <del>₦{(oldUnitPrice * quantity).toLocaleString()}</del>}</div>{flashSale && <p className={styles.flashSale} role="note"><b>{flashSale.title}: {flashSale.percentOff}% off</b> until {new Date(flashSale.endsAt).toLocaleString('en-NG', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}. Request it before then to keep this price.</p>}<p>Delivery and optional packaging are calculated after recipient details are confirmed.</p><button className={styles.secondaryAction} onClick={(event) => addProductToCart(event.currentTarget)}>Add to cart</button><button className={styles.primaryAction} disabled={requesting || closed} onClick={requestOrder}>{requesting ? 'Sending request…' : 'Request to order'}</button>{product.storeSlug && <Link className={styles.askAction} href={`/messages?store=${encodeURIComponent(product.storeSlug)}&product=${encodeURIComponent(product.id ?? slug)}`}><Icon name="message-circle" size={16} /> Ask the vendor about this gift</Link>}<ul className={styles.trustRow} aria-label="Your order is protected"><li><Icon name="shield-check" size={16} />Verified vendor</li><li><Icon name="check-circle" size={16} />Stock confirmed before you pay</li><li><Icon name="lock" size={16} />Secure checkout, verified by Fendora</li><li><Icon name="truck" size={16} />Delivered in Abuja by Fendora</li></ul><div className={styles.delivery}><h3>FULFILMENT</h3><p><b>Stock:</b> Confirmed by the vendor after request</p><p><b>Delivery:</b> Priced from the recipient’s location</p><p><b>Returns:</b> Reviewed under Fendora’s return policy</p></div></section>
          {product.id && <NearbyVendorsCard productId={product.id} />}
        </aside>
      </section>

      <section className={styles.information}><article><h2>Product details</h2><p>{product.description ?? 'This approved listing includes the product and quantity selected above. Final availability, packaging options, delivery fee, and delivery timeline are confirmed before payment.'}</p><dl><div><dt>Seller</dt><dd>{product.vendor}</dd></div><div><dt>Category</dt><dd>{product.category ?? 'Marketplace product'}</dd></div><div><dt>Order type</dt><dd>{gift === 'gift' ? 'Gift preparation requested' : 'Standard product order'}</dd></div></dl></article><article><h2>Availability and fulfilment</h2><p>The vendor must confirm and reserve the exact quantity. Fendora then records your recipient, packaging and delivery details before checkout becomes available.</p></article></section>
      {product.id && <ReviewsSection kind="product" id={product.id} />}
    </main>
    <SiteFooter id="support" />
  </div>;
}
