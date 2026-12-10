import type { StoreProduct } from './marketplace.ts';

// Signature picks (premium pass, 2026-12-10): an editorial row of up to three photo tiles above the
// full collection, for stores with at least five live products. Chosen from real data only:
// bestsellers first, then items on sale, then the store's own order; photo-less items are skipped.
export function signaturePicks(products: StoreProduct[]) {
  if (products.length < 5) return [];
  const score = (p: StoreProduct) => (p.badge === 'bestseller' ? 4 : 0) + (p.flashSale || (p.compareAtKobo && p.compareAtKobo > p.priceKobo) ? 2 : 0);
  const picks = products.map((p, i) => ({ p, i })).filter(({ p }) => p.imagePath).sort((a, b) => score(b.p) - score(a.p) || a.i - b.i).slice(0, 3).map(({ p }) => p);
  return picks.length === 3 ? picks : [];
}
