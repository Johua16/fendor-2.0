'use client';

import { usePathname } from 'next/navigation';
import { BottomNav, type BottomNavItem } from './bottom-nav';
import { shopperTab, showShopperNav } from '../../lib/bottom-nav';
import { cartItemCount } from '../../lib/client/cart';
import { useCart } from '../../lib/client/use-cart';
import { useSaved } from '../../lib/client/use-saved';

export function ShopperBottomNav() {
  const pathname = usePathname();
  const { items: cart } = useCart();
  const { items: saved } = useSaved();
  if (!showShopperNav(pathname)) return null;
  const items: BottomNavItem[] = [
    { key: 'home', label: 'Home', href: '/', icon: 'home' },
    { key: 'shop', label: 'Shop', href: '/shop', icon: 'store' },
    { key: 'saved', label: 'Saved', href: '/saved', icon: 'heart', badge: saved.length },
    { key: 'cart', label: 'Cart', href: '/cart', icon: 'shopping-cart', badge: cartItemCount(cart) },
    { key: 'account', label: 'Account', href: '/account', icon: 'user' },
  ];
  return <BottomNav scope="shop" label="Shop menu" items={items} active={shopperTab(pathname)} />;
}
