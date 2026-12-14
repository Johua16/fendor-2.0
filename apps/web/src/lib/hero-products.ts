/** A real product from the live catalogue, shown as a hero photo (Joshua, 2026-12-14). */
export type HeroProduct = { id?: string; name: string; vendor: string; imagePath?: string | null };

/**
 * Up to one product per slide, preferring different vendors, so the hero shows real
 * listings from the marketplace instead of stock photos. Products without a photo are skipped.
 */
export function pickHeroProducts(products: HeroProduct[], count: number): HeroProduct[] {
  const withPhoto = products.filter((product) => product.id && product.imagePath);
  const picked: HeroProduct[] = [];
  const vendors = new Set<string>();
  for (const product of withPhoto) {
    if (picked.length === count) break;
    if (!vendors.has(product.vendor)) { picked.push(product); vendors.add(product.vendor); }
  }
  for (const product of withPhoto) {
    if (picked.length === count) break;
    if (!picked.includes(product)) picked.push(product);
  }
  return picked;
}
