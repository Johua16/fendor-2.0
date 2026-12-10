import Image from 'next/image';
import Link from 'next/link';
import { Icon } from '../ui/icon';
import home from './home-page.module.css';

// Shared shop chrome (premium pass, 2026-12-10): one announcement bar and one footer for every
// shopper page, instead of six hand-copied versions that had drifted apart.

/** Thin dark bar above the header: beta label, a short promise, help and selling links. */
export function UtilityBar() {
  return <div className={home.utility}><div className={home.shell}>
    <span className={home.betaBadge}>PUBLIC BETA</span>
    <p className={home.announce}><Icon name="gift" size={13} /> Gifts delivered across Abuja <span aria-hidden="true">·</span> Stock confirmed before you pay</p>
    <Link className={home.utilityLink} href="/help">Help & Support</Link>
    <Link className={home.utilityLink} href="/welcome">Sell on Fendora</Link>
  </div></div>;
}

const promises = [
  ['shield-check', 'Verified vendors', 'Every store is checked by Fendora before it opens.'],
  ['check-circle', 'Stock confirmed first', 'Nothing to pay until your exact item is reserved.'],
  ['lock', 'Secure checkout', 'Fendora verifies every payment with the provider.'],
  ['truck', 'Delivered in Abuja', 'Fendora coordinates delivery and keeps you updated.'],
] as const;

export function SiteFooter({ id }: { id?: string }) {
  return <footer className={home.footer} id={id}>
    <ul className={`${home.shell} ${home.footerPromise}`} aria-label="The Fendora promise">
      {promises.map(([icon, title, text]) => <li key={title}><Icon name={icon} size={22} /><b>{title}</b><span>{text}</span></li>)}
    </ul>
    <div className={`${home.shell} ${home.footerGrid}`}>
      <div><Link href="/" className={home.logo}><Image src="/icons/home/logo.svg" width={40} height={40} alt="" /><span><b>Fendora</b><small>MARKETPLACE</small></span></Link><p>Thoughtful gifts from vendors Fendora has checked, confirmed before you pay and delivered with care across Abuja.</p><a href="mailto:officialfendora@gmail.com">officialfendora@gmail.com</a></div>
      <div><h3>Shopping</h3><Link href="/shop">Browse products</Link><Link href="/stores">Vendor stores</Link><Link href="/saved">Saved products</Link><Link href="/cart">Cart</Link></div>
      <div><h3>Selling</h3><Link href="/welcome">Sell on Fendora</Link><Link href="/vendor">Vendor hub</Link><Link href="/policies/vendor-agreement">Vendor standards</Link></div>
      <div><h3>Customer care</h3><Link href="/help">Help centre</Link><Link href="/orders">Order tracking</Link><Link href="/support">Contact Fendora</Link></div>
      <div><h3>Trust & policies</h3><Link href="/policies/refunds">Refunds & cancellations</Link><Link href="/policies/returns">Returns</Link><Link href="/policies/privacy">Privacy notice</Link><Link href="/policies/terms">Marketplace terms</Link></div>
    </div>
    <div className={`${home.shell} ${home.copyright}`}>Fendora is operated by Fendora Innovations Limited · RC 9980315 · Nigeria · © 2026</div>
  </footer>;
}
