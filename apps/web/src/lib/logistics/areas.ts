// Approximate centres of Abuja delivery areas, for planning only: ranking vendors by distance and
// showing an indicative courier price before an admin has checked the real pickup and drop-off points.
// Never used to book, and never used for a price a customer pays. Rounded to about 1 km.
const AREAS: Record<string, [number, number]> = {
  'kubwa': [9.15, 7.33], 'dutse': [9.16, 7.38], 'dutse alhaji': [9.16, 7.38], 'byazhin': [9.17, 7.36], 'arab road': [9.15, 7.31], 'gado nasko': [9.15, 7.34],
  'ushafa': [9.21, 7.39], 'bwari': [9.28, 7.38], 'bwari main': [9.28, 7.38], 'dawaki': [9.12, 7.39], 'gwarinpa': [9.11, 7.40], 'kagini': [9.14, 7.39],
  'wuse': [9.07, 7.46], 'wuse 2': [9.08, 7.47], 'maitama': [9.09, 7.49], 'jabi': [9.07, 7.42], 'utako': [9.07, 7.44], 'garki': [9.03, 7.49], 'central area': [9.05, 7.49],
  'life camp': [9.08, 7.39], 'katampe': [9.11, 7.46], 'jahi': [9.10, 7.43], 'wuye': [9.05, 7.44], 'asokoro': [9.04, 7.52], 'guzape': [9.01, 7.51], 'gudu': [9.00, 7.47],
  'apo': [8.97, 7.49], 'lugbe': [8.98, 7.37], 'karu': [9.01, 7.57], 'nyanya': [9.02, 7.58], 'mararaba': [9.03, 7.60], 'kurudu': [8.96, 7.57], 'dei-dei': [9.11, 7.29],
  'airport road': [8.99, 7.34], 'kuje': [8.88, 7.23], 'gwagwalada': [8.94, 7.08], 'suleja': [9.18, 7.18],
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
