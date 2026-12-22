/** A real product from the live catalogue, shown as a hero photo (Joshua, 2026-12-14). */
export type HeroProduct = { id?: string; name: string; vendor: string; imagePath?: string | null };

/** The hero moves on to a fresh set of vendor photos every 5 hours (Joshua, 2026-12-17). */
export const HERO_ROTATION_MS = 5 * 60 * 60 * 1000;

/** Which 5-hour window a moment falls in. Every visitor in the same window sees the same photos. */
export function heroRotation(now: number): number {
  return Math.floor(now / HERO_ROTATION_MS);
}

/** Milliseconds until the next 5-hour window starts, so an open page can switch on time. */
export function msUntilNextRotation(now: number): number {
  return HERO_ROTATION_MS - (now % HERO_ROTATION_MS);
}

/**
 * Up to one product per slide, so the hero shows real listings from the marketplace instead of
 * stock photos. Products without a photo are skipped. Products are lined up vendor by vendor
 * (each vendor's 1st photo, then each vendor's 2nd, ...) so a set mixes different vendors, and
 * each rotation window takes the next `count` photos in that line, wrapping round at the end.
 */
export function pickHeroProducts(products: HeroProduct[], count: number, rotation = 0): HeroProduct[] {
  const byVendor = new Map<string, HeroProduct[]>();
  for (const product of products) {
    if (!product.id || !product.imagePath) continue;
    const list = byVendor.get(product.vendor) ?? [];
    list.push(product);
    byVendor.set(product.vendor, list);
  }
  const lineup: HeroProduct[] = [];
  const queues = [...byVendor.values()];
  for (let round = 0; queues.some((queue) => queue.length > round); round += 1) {
    for (const queue of queues) if (queue[round]) lineup.push(queue[round]);
  }
  if (lineup.length <= count) {
    const shift = lineup.length ? ((rotation % lineup.length) + lineup.length) % lineup.length : 0;
    return [...lineup.slice(shift), ...lineup.slice(0, shift)];
  }
  const start = (((rotation * count) % lineup.length) + lineup.length) % lineup.length;
  return Array.from({ length: count }, (_, index) => lineup[(start + index) % lineup.length]);
}
