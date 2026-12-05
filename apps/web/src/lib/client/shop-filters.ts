import type { ProductSort } from './marketplace';

// Shop filter helpers kept free of React so they can be unit tested.
export const shopCategories = ['flowers', 'cakes', 'hampers', 'personalised-gifts', 'fashion', 'home', 'other'] as const;
export const sortOptions: [string, ProductSort][] = [['Popular', 'popular'], ['Newest', 'newest'], ['Price: low to high', 'price_asc'], ['Price: high to low', 'price_desc'], ['Top rated', 'rating']];
export const pricePresets: [string, number | null, number | null][] = [['Under ₦10,000', null, 10000], ['₦10,000 – ₦25,000', 10000, 25000], ['₦25,000 – ₦50,000', 25000, 50000], ['Over ₦50,000', 50000, null]];
export const shopRatings = [4, 3] as const;
export type PriceRange = { min: number | null; max: number | null };
export type ShopFilters = { q: string; category: string; sort: ProductSort; price: PriceRange; minRating: number };

/** Whole naira from a text box; empty or unusable means "no limit". */
export function parseNaira(value: string): number | null {
  const digits = value.replace(/[^\d]/g, '');
  if (!digits || digits.length > 13) return null;
  return Number(digits);
}

/** Normalises a price range so min never exceeds max. */
export function normalisePrice(min: number | null, max: number | null): PriceRange {
  return min !== null && max !== null && min > max ? { min: max, max: min } : { min, max };
}

/** Reads shop filters from a query string; anything unrecognised falls back to the default. */
export function readShopParams(search: string): ShopFilters {
  const params = new URLSearchParams(search);
  const category = params.get('category') ?? '';
  const sort = params.get('sort') ?? '';
  const rating = Number(params.get('rating'));
  return {
    q: params.get('q')?.trim().slice(0, 100) ?? '',
    category: (shopCategories as readonly string[]).includes(category) ? category : '',
    sort: sortOptions.some(([, value]) => value === sort) ? sort as ProductSort : 'popular',
    price: normalisePrice(parseNaira(params.get('min') ?? ''), parseNaira(params.get('max') ?? '')),
    minRating: (shopRatings as readonly number[]).includes(rating) ? rating : 0,
  };
}

/** Writes only the filters that differ from the defaults, so shared links stay short. */
export function writeShopParams(filters: ShopFilters) {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.category) params.set('category', filters.category);
  if (filters.sort !== 'popular') params.set('sort', filters.sort);
  if (filters.price.min !== null) params.set('min', String(filters.price.min));
  if (filters.price.max !== null) params.set('max', String(filters.price.max));
  if (filters.minRating) params.set('rating', String(filters.minRating));
  const text = params.toString();
  return text ? `?${text}` : '';
}
