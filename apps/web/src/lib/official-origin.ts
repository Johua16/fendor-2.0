export const OFFICIAL_ORIGIN = 'https://fendoraworld.com';
const OFFICIAL_HOST = new URL(OFFICIAL_ORIGIN).hostname;
// Hosts that must permanently redirect to the single canonical apex origin.
// The protected *.workers.dev pilot hostname is deliberately absent so the
// pilot keeps working on its own origin until an approved cutover.
const REDIRECT_HOSTS = new Set(['fendor-beta.netlify.app', `www.${OFFICIAL_HOST}`]);

export function officialRedirectUrl(requestUrl: string) {
  const source = new URL(requestUrl);
  const host = source.hostname.toLowerCase();
  // An apex request that arrives over plain HTTP is upgraded; Cloudflare's
  // "Always Use HTTPS" normally does this first, this is defence in depth.
  const insecureApex = host === OFFICIAL_HOST && source.protocol === 'http:';
  if (!REDIRECT_HOSTS.has(host) && !insecureApex) return null;
  return new URL(`${source.pathname}${source.search}`, OFFICIAL_ORIGIN);
}
