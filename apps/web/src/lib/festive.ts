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

/** The welcome greeting shows on Christmas Day in Lagos only (founder request, 24 Dec 2026). */
export const GREETING_STARTS_AT = Date.parse('2026-12-25T00:00:00+01:00');
export const GREETING_ENDS_AT = Date.parse('2026-12-26T00:00:00+01:00');
/** Once per visit (browser tab), so it greets people when they open the site and not on every page. */
export const GREETING_STORAGE_KEY = 'fendora-greeting-seen';
/** Opening any page with ?greeting=preview shows it on another day, for checking. */
export const GREETING_PREVIEW = 'greeting=preview';
// People land on these from an email in the middle of a task, so nothing covers the page.
// Coming back from a payment (?payment=...) is left alone too.
const GREETING_SKIP = /^\/(verify-email|reset-password|password-created|review-access)(\/|$)/;

// Runs before first paint (see layout), so the lights never pop in late and push the page down,
// and the greeting is there before the page behind it.
export const festiveInitScript = `try{var n=Date.now(),r=document.documentElement;if(n<${FESTIVE_ENDS_AT}){var f=null;try{f=localStorage.getItem('${FESTIVE_STORAGE_KEY}')}catch(e){}r.dataset.festive=f==='off'?'paused':'on';if(location.search.indexOf('${GREETING_PREVIEW}')>0)r.dataset.greeting='open';else if(n>=${GREETING_STARTS_AT}&&n<${GREETING_ENDS_AT}&&!${GREETING_SKIP}.test(location.pathname)&&location.search.indexOf('payment=')<0&&!sessionStorage.getItem('${GREETING_STORAGE_KEY}')){sessionStorage.setItem('${GREETING_STORAGE_KEY}','1');r.dataset.greeting='open';}}}catch(e){}`;
