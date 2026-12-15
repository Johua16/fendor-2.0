'use client';

import { useEffect, useRef } from 'react';

// Live updates: while any signed-in page is open and visible, ask the server for a
// cheap fingerprint of what this user can see (orders, notifications, reviews...).
// When it changes, every subscribed page refetches its data in place — no reload.

const POLL_MS = 10000; // Every check costs Worker CPU (Workers Free: ~10 ms per request).
const HIDDEN_POLL_MS = 60000;
type Listener = () => void;

const listeners = new Set<Listener>();
let version: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let inFlight = false;
let stopped = false;
let started = false;

function schedule(delay = document.hidden ? HIDDEN_POLL_MS : POLL_MS) {
  clearTimeout(timer);
  if (!stopped && listeners.size) timer = setTimeout(check, delay);
}

async function check() {
  if (inFlight || stopped || !listeners.size) return;
  inFlight = true;
  try {
    // Admins also shop and sell: outside /admin they only need their own orders/messages, not every
    // change on the site (that made customer pages refresh constantly for the founder).
    const scope = location.pathname.startsWith('/admin') ? '' : '?scope=self';
    const response = await fetch(`/api/live${scope}`, { credentials: 'same-origin', cache: 'no-store' });
    if (response.status === 401 || response.status === 403) { stopped = true; return; }
    if (!response.ok) return;
    const next = ((await response.json()) as { version?: string }).version ?? '';
    if (version !== null && next !== version) { version = next; announce(); }
    else version = next;
  } catch { /* offline: try again next tick */ }
  finally { inFlight = false; schedule(); }
}

function announce() {
  for (const listener of [...listeners]) { try { listener(); } catch { /* one page's refresh must not stop the others */ } }
  toast();
}

function toast() {
  const existing = document.getElementById('fendora-live-toast');
  existing?.remove();
  const el = document.createElement('div');
  el.id = 'fendora-live-toast';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.textContent = 'Updated just now';
  Object.assign(el.style, {
    position: 'fixed', left: '50%', bottom: '24px', transform: 'translate(-50%, 12px)', zIndex: '9999',
    padding: '10px 16px 10px 34px', borderRadius: '999px', background: 'rgba(25,25,25,.92)', color: '#fff',
    font: '600 13px/1.2 system-ui, sans-serif', boxShadow: '0 10px 30px rgba(0,0,0,.22)', opacity: '0',
    transition: 'opacity .25s ease, transform .25s ease', pointerEvents: 'none',
  } satisfies Partial<CSSStyleDeclaration>);
  const dot = document.createElement('span');
  Object.assign(dot.style, { position: 'absolute', left: '14px', top: '50%', width: '9px', height: '9px', marginTop: '-4.5px', borderRadius: '50%', background: '#3ccf7a', boxShadow: '0 0 0 4px rgba(60,207,122,.25)' });
  el.prepend(dot);
  document.body.appendChild(el);
  requestAnimationFrame(() => { el.style.opacity = '1'; el.style.transform = 'translate(-50%, 0)'; });
  setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translate(-50%, 12px)'; setTimeout(() => el.remove(), 300); }, 2200);
}

function wake() { if (!document.hidden) { stopped = false; void check(); } else schedule(); }

function start() {
  if (started) return;
  started = true;
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('focus', wake);
  window.addEventListener('online', wake);
}

/** Re-run `refresh` whenever something this user can see changes on the server. */
export function useLiveRefresh(refresh: () => unknown, enabled = true) {
  const latest = useRef(refresh);
  useEffect(() => { latest.current = refresh; });
  useEffect(() => {
    if (!enabled) return;
    const listener = () => { void latest.current(); };
    listeners.add(listener);
    start();
    stopped = false;
    if (listeners.size === 1) void check(); else schedule();
    return () => { listeners.delete(listener); if (!listeners.size) clearTimeout(timer); };
  }, [enabled]);
}

/** Tell other subscribed pages to refresh right away (e.g. after this tab changed something). */
export function nudgeLive() { void check(); }
