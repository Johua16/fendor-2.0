// Small, dependency-free motion helpers for shopper pages (Phase 1 of the motion plan).
// Every helper is decorative: it never blocks the action it accompanies, does nothing
// when the device asks for reduced motion, and quietly skips browsers without the
// Web Animations API.

export function prefersReducedMotion() {
  return typeof window === 'undefined' || typeof window.matchMedia !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function canAnimate() {
  return !prefersReducedMotion() && typeof Element !== 'undefined' && typeof Element.prototype.animate === 'function';
}

function onScreen(rect: DOMRect) {
  return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth;
}

/** The cart icon the shopper can see right now: the phone bottom menu first (it is fixed), then the header cart. */
export function visibleCartTarget(): HTMLElement | null {
  const targets = Array.from(document.querySelectorAll<HTMLElement>('[data-cart-target]')).reverse();
  return targets.find((target) => onScreen(target.getBoundingClientRect())) ?? null;
}

/** A quick springy bump on the cart icon so the shopper sees the count change. */
export function bumpCart(target: HTMLElement | null = typeof document === 'undefined' ? null : visibleCartTarget()) {
  if (!target || !canAnimate()) return;
  target.animate([{ scale: '1' }, { scale: '1.22' }, { scale: '1' }], { duration: 420, easing: 'cubic-bezier(.34,1.56,.64,1)' });
}

/**
 * Sends a small copy of the product photo along an arc into the visible cart icon, then bumps it.
 * `image` is the product's photo box; `from` is the button that was tapped, used as the start
 * point when the photo has scrolled off screen (the product page on phones).
 */
export function flyToCart(image: Element | null | undefined, from?: Element | null) {
  if (typeof document === 'undefined' || !canAnimate()) return;
  const target = visibleCartTarget();
  if (!target) return;
  const imageRect = image?.getBoundingClientRect();
  const startRect = imageRect && onScreen(imageRect) ? imageRect : from?.getBoundingClientRect();
  if (!startRect || !onScreen(startRect)) { bumpCart(target); return; }

  const size = Math.max(44, Math.min(startRect.width, startRect.height, 110));
  const ghost = document.createElement('div');
  ghost.setAttribute('aria-hidden', 'true');
  const photo = image?.querySelector('img');
  if (photo?.currentSrc || photo?.src) {
    const copy = document.createElement('img');
    copy.src = photo.currentSrc || photo.src;
    copy.alt = '';
    copy.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block';
    ghost.append(copy);
  } else if (image) {
    // Illustrated placeholder (no photo): copy its artwork.
    const art = image.cloneNode(true) as HTMLElement;
    art.style.cssText = 'width:100%;height:100%;margin:0';
    ghost.append(art);
  } else {
    ghost.style.background = 'var(--color-accent)';
  }
  const startX = startRect.left + startRect.width / 2;
  const startY = startRect.top + startRect.height / 2;
  ghost.style.cssText += `;position:fixed;left:${startX - size / 2}px;top:${startY - size / 2}px;width:${size}px;height:${size}px;border-radius:16px;overflow:hidden;z-index:2147483000;pointer-events:none;box-shadow:0 12px 32px rgb(0 0 0 / .22);will-change:transform,opacity`;
  document.body.append(ghost);

  const end = target.getBoundingClientRect();
  const dx = end.left + end.width / 2 - startX;
  const dy = end.top + end.height / 2 - startY;
  const lift = Math.min(120, Math.abs(dx) * .25 + 60);
  const flight = ghost.animate([
    { transform: 'translate(0, 0) scale(1)', opacity: 1 },
    { transform: `translate(${dx * .45}px, ${Math.min(0, dy) * .45 - lift}px) scale(.62)`, opacity: 1, offset: .45 },
    { transform: `translate(${dx}px, ${dy}px) scale(.16)`, opacity: .5 },
  ], { duration: 680, easing: 'cubic-bezier(.45,.05,.35,1)' });
  const done = () => { ghost.remove(); bumpCart(target); };
  flight.onfinish = done;
  flight.oncancel = () => ghost.remove();
}
