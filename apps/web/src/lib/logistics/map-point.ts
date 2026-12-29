// Reads an exact place from what people actually paste: "9.0765, 7.3986", a WhatsApp shared location, or
// a Google Maps link that carries its coordinates. Short links (maps.app.goo.gl) hide them and are refused.
import { areaCentre, distanceKm, type LatLng } from './areas.ts';
/** A pin further than this from the chosen area's centre is probably a mistake. */
export const MAX_KM_FROM_AREA = 15;
const N = '(-?\\d{1,3}\\.\\d{2,})', SEP = '(?:,|%2C)(?:\\s|\\+|%20)*';
// The place itself (!3d..!4d..) wins over the map's centre (@..).
const PATTERNS = [new RegExp(`!3d${N}!4d${N}`), new RegExp(`[?&](?:q|query|ll|destination|daddr)=(?:loc:)?${N}${SEP}${N}`, 'i'), new RegExp(`@${N},${N}`), new RegExp(`/(?:search|place)/${N}${SEP}${N}`), new RegExp(`^\\s*${N}\\s*,\\s*${N}\\s*$`)];
export function parseMapPoint(value: string): LatLng | null {
  for (const p of PATTERNS) {
    const m = p.exec(value);
    if (!m) continue;
    const lat = Math.round(Number(m[1]) * 1e6) / 1e6, lng = Math.round(Number(m[2]) * 1e6) / 1e6;
    // Abuja and its surroundings: also catches swapped numbers.
    return lat > 8.2 && lat < 9.6 && lng > 6.6 && lng < 7.9 ? { lat, lng } : null;
  }
  return null;
}
/** True when the pin fits the named area, or the area has no known centre to compare with. */
export function fitsArea(point: LatLng, area: string | null | undefined) {
  const centre = areaCentre(area);
  return !centre || distanceKm(point, centre) <= MAX_KM_FROM_AREA;
}
