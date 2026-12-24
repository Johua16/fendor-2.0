// Christmas decorations (founder request, 24 Dec 2026): when they show and how lively each page is.

/** The decorations switch themselves off after this moment: the end of New Year's Day in Lagos. */
export const FESTIVE_ENDS_AT = Date.parse('2027-01-02T00:00:00+01:00');
/** 'off' when the visitor has paused the decorations on this device. */
export const FESTIVE_STORAGE_KEY = 'fendora-festive';
/** Santa flies past once per browser session, not on every page. */
export const SLEIGH_STORAGE_KEY = 'fendora-sleigh-seen';

// Browsing pages get the full show. Everywhere else (cart, orders, sign-in, messages, the vendor and
// admin hubs) people are filling forms or handling money, so those pages get lights and light snow only.
const LIVELY = ['/shop', '/product', '/store', '/stores', '/saved', '/help', '/welcome'];

export function festiveIsLively(pathname: string | null | undefined) {
  if (!pathname) return false;
  return pathname === '/' || LIVELY.some((prefix) => pathname === prefix || pathname.startsWith(prefix + '/'));
}

// Runs before first paint (see layout), so the lights never pop in late and push the page down.
export const festiveInitScript = `try{if(Date.now()<${FESTIVE_ENDS_AT}){var f=null;try{f=localStorage.getItem('${FESTIVE_STORAGE_KEY}')}catch(e){}document.documentElement.dataset.festive=f==='off'?'paused':'on';}}catch(e){}`;
