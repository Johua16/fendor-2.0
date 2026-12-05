// Shared rules for the phone bottom menu used by the shop, the vendor hub and the admin hub.

export type ShopperTab = 'home' | 'shop' | 'saved' | 'cart' | 'account';

// Pages where the shopper menu would get in the way: the hubs have their own menu,
// and sign-in / onboarding flows should stay focused on the form.
const SHOPPER_HIDDEN = ['/vendor', '/admin', '/login', '/signup', '/forgot-password', '/reset-password', '/verify-email', '/password-created', '/welcome', '/review-access', '/api'];

function under(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(prefix + '/');
}

export function showShopperNav(pathname: string | null | undefined) {
  if (!pathname) return false;
  return !SHOPPER_HIDDEN.some((prefix) => under(pathname, prefix));
}

export function shopperTab(pathname: string | null | undefined): ShopperTab | null {
  if (!pathname) return null;
  if (pathname === '/') return 'home';
  if (['/shop', '/product', '/store', '/stores'].some((p) => under(pathname, p))) return 'shop';
  if (under(pathname, '/saved')) return 'saved';
  if (under(pathname, '/cart')) return 'cart';
  if (['/account', '/orders', '/notifications', '/messages'].some((p) => under(pathname, p))) return 'account';
  return null;
}

// Badges stay short so they never push the label off the tab.
export function badgeText(count: number) {
  if (!Number.isFinite(count) || count <= 0) return null;
  return count > 9 ? '9+' : String(Math.floor(count));
}

// A bar holds at most four sections plus "More"; everything else goes in the More sheet.
export function splitNav<T extends { key: string }>(items: T[], primaryKeys: string[]) {
  const primary = primaryKeys.map((key) => items.find((item) => item.key === key)).filter((item): item is T => !!item).slice(0, 4);
  const more = items.filter((item) => !primary.includes(item));
  return { primary, more };
}
