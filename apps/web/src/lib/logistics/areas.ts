// Approximate centres of Abuja delivery areas: ranking vendors by distance, an indicative courier price
// before an admin has checked the real points, and (with LOGISTICS_LIVE_PRICES) the area-to-area price a
// customer pays. Used to book only when the customer gave no exact place, and the rider is told so. Rounded to about 1 km. The second block was looked up on 29 Dec 2026
// in OpenStreetMap (ODbL) and GeoNames (CC BY). An area whose place could not be found with confidence
// (Dape, Gishiri, Aleita, Dobi) is left out on purpose: it keeps its fixed area price.
const AREAS: Record<string, [number, number]> = {
  'kubwa': [9.15, 7.33], 'dutse': [9.16, 7.38], 'dutse alhaji': [9.16, 7.38], 'byazhin': [9.17, 7.36], 'arab road': [9.15, 7.31], 'gado nasko': [9.15, 7.34],
  'ushafa': [9.21, 7.39], 'bwari': [9.28, 7.38], 'bwari main': [9.28, 7.38], 'dawaki': [9.12, 7.39], 'gwarinpa': [9.11, 7.40], 'kagini': [9.13, 7.30],
  'wuse': [9.07, 7.46], 'wuse 2': [9.08, 7.47], 'maitama': [9.09, 7.49], 'jabi': [9.07, 7.42], 'utako': [9.07, 7.44], 'garki': [9.03, 7.49], 'central area': [9.05, 7.49],
  'life camp': [9.08, 7.39], 'katampe': [9.11, 7.46], 'jahi': [9.10, 7.43], 'wuye': [9.05, 7.44], 'asokoro': [9.04, 7.52], 'guzape': [9.01, 7.51], 'gudu': [9.00, 7.47],
  'apo': [8.97, 7.49], 'lugbe': [8.98, 7.37], 'karu': [9.01, 7.57], 'nyanya': [9.02, 7.58], 'mararaba': [9.03, 7.60], 'kurudu': [8.96, 7.57], 'dei-dei': [9.11, 7.29],
  'airport road': [8.99, 7.34], 'kuje': [8.88, 7.23], 'gwagwalada': [8.94, 7.08], 'suleja': [9.18, 7.18],
  'mpape': [9.14, 7.50], 'karsana': [9.12, 7.34], 'mabushi': [9.08, 7.45], 'kado': [9.09, 7.43], 'kaura': [9.00, 7.45], 'durumi': [9.02, 7.46], 'games village': [9.01, 7.44],
  'area 1': [9.03, 7.47], 'area 3': [9.03, 7.48], 'area 8': [9.04, 7.49], 'area 10': [9.04, 7.49], 'area 11': [9.04, 7.50], 'dakibiyu': [9.04, 7.42], 'idu': [9.05, 7.34], 'karmo': [9.06, 7.38], 'gwagwa': [9.09, 7.32],
  'jikwoyi': [8.98, 7.56], 'kugbo': [9.03, 7.55], 'kpegyi': [8.95, 7.56], 'orozo': [8.90, 7.57], 'karshi': [8.83, 7.55], 'lokogoma': [8.97, 7.47], 'galadimawa': [8.99, 7.43], 'gaduwa': [9.00, 7.47], 'dakwo': [8.98, 7.44], 'kabusa': [8.95, 7.44], 'wumba': [8.96, 7.48],
  'chika': [8.99, 7.40], 'pyakasa': [8.96, 7.40], 'trademore': [8.95, 7.38], 'sauka': [8.96, 7.25], 'gosa': [8.94, 7.30], 'zuba': [9.10, 7.21], 'tunga maje': [9.06, 7.20], 'anagada': [9.04, 7.17], 'giri': [8.99, 7.15], 'iddo': [8.98, 7.21], 'gwako': [8.97, 7.13], 'paiko': [9.00, 7.03],
  'kwali': [8.88, 7.02], 'yangoji': [8.78, 6.99], 'abaji': [8.48, 6.94], 'rubochi': [8.53, 7.03],
};
export type LatLng = { lat: number; lng: number };
export function areaCentre(name: string | null | undefined): LatLng | null {
  const key = (name ?? '').toLowerCase().replace(/,.*$/, '').replace(/\s+/g, ' ').trim();
  // "Kubwa Phase 2" and similar fall back to the area they start with, longest name first.
  const hit = AREAS[key] ?? Object.entries(AREAS).sort((a, b) => b[0].length - a[0].length).find(([k]) => key.startsWith(`${k} `))?.[1];
  return hit ? { lat: hit[0], lng: hit[1] } : null;
}
export function distanceKm(a: LatLng, b: LatLng) {
  const rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
/** Best order to visit the pickups before the drop-off, by straight-line distance. Up to 5 pickups (120 orders). */
export function pickupOrder(pickups: LatLng[], dropOff: LatLng): number[] {
  let best: number[] = [], bestKm = Infinity;
  const walk = (path: number[], km: number) => {
    if (km >= bestKm) return;
    if (path.length === pickups.length) { const total = km + distanceKm(pickups[path[path.length - 1]], dropOff); if (total < bestKm) { bestKm = total; best = path; } return; }
    for (let i = 0; i < pickups.length; i++) if (!path.includes(i)) walk([...path, i], km + (path.length ? distanceKm(pickups[path[path.length - 1]], pickups[i]) : 0));
  };
  walk([], 0);
  return best;
}
/** Identifies the exact route a price was given for. */
export const routeKey = (a: LatLng, b: LatLng) => `${a.lat},${a.lng}>${b.lat},${b.lng}`;
