import { GEOAPIFY_KEY } from './config.ts';
import { getLang } from './i18n.ts';
import { store } from './store.ts';
import { fold } from './util.ts';

export interface Place { name: string; detail: string; lat: number | null; lng: number | null; known?: boolean }
export const placeText = (p: Place) => (p.detail ? `${p.name}, ${p.detail}` : p.name);

export function knownPlaces(q: string): Place[] {
  const n = fold(q.trim()), seen = new Map<string, Place>();
  if (!n) return [];
  for (const e of store.events.values()) if (!e.deleted && e.location && fold(e.location).includes(n)) seen.set(e.location, { name: e.location, detail: '', lat: e.lat, lng: e.lng, known: true });
  return [...seen.values()].slice(0, 3);
}

const cache = new Map<string, Place[]>();
export async function searchPlaces(q: string, signal: AbortSignal): Promise<Place[]> {
  const lang = getLang(), k = lang + fold(q.trim());
  const hit = cache.get(k);
  if (hit) return hit;
  const enc = encodeURIComponent(q.trim());
  // deno-lint-ignore no-explicit-any
  const get = async (u: string): Promise<any[]> => { const r = await fetch(u, { signal }); if (!r.ok) throw new Error(String(r.status)); return (await r.json()).features ?? []; };
  const out: Place[] = GEOAPIFY_KEY
    ? (await get(`https://api.geoapify.com/v1/geocode/autocomplete?text=${enc}&lang=${lang}&limit=5&bias=countrycode:de&apiKey=${GEOAPIFY_KEY}`)).map(({ properties: p }) => ({ name: p.name || p.address_line1, detail: p.name ? [p.street && [p.street, p.housenumber].filter(Boolean).join(' '), [p.postcode, p.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') : p.address_line2, lat: p.lat, lng: p.lon }))
    : (await get(`https://photon.komoot.io/api/?q=${enc}&lang=${lang}&limit=5&lat=51.2&lon=10.4&zoom=5&location_bias_scale=0.4`)).map(({ properties: p, geometry: g }) => {
      const street = [p.street, p.housenumber].filter(Boolean).join(' '), city = [p.postcode, p.city ?? (p.type === 'city' ? '' : p.county)].filter(Boolean).join(' ');
      return { name: p.name || street, detail: [p.name ? street : '', city, p.countrycode === 'DE' ? '' : p.country].filter((x) => x && x !== p.name).join(', '), lat: g.coordinates[1], lng: g.coordinates[0] };
    });
  const uniq = [...new Map(out.filter((p) => p.name).map((p) => [placeText(p), p])).values()];
  cache.set(k, uniq);
  return uniq;
}
/** For a place typed by hand: its position, if the search finds exactly that street or name. */
const street = (x: string) => fold(x).replace(/str(\.|\b)/g, 'strasse').replace(/[^a-z0-9]+/g, ' ').trim();
export const looksLikeAddress = (s: string) => /[a-zäöüß]{3}/i.test(s) && /[\d,]/.test(s) && !/^https?:/i.test(s.trim());
export async function locate(loc: string, signal: AbortSignal): Promise<{ lat: number; lng: number } | null> {
  if (!looksLikeAddress(loc)) return null;
  const q = street(loc), hit = (await searchPlaces(loc, signal)).find((p) => q.includes(street(p.name)) || (/\d/.test(p.detail) && q.includes(street(p.detail.split(',')[0]))));
  return hit && hit.lat !== null && hit.lng !== null ? { lat: hit.lat, lng: hit.lng } : null;
}

/** Position of a coordinate on the world map, in pixels at a zoom level. */
export function worldPx(lat: number, lng: number, z: number): [number, number] {
  const n = 256 * 2 ** z, r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return [((lng + 180) / 360) * n, ((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * n];
}

/** A link that opens the maps app of the device. */
export function mapUrl(loc: string, lat: number | null, lng: number | null, ua = navigator.userAgent): string {
  const q = encodeURIComponent(loc), at = lat !== null && lng !== null ? `${lat},${lng}` : '';
  // Android hands geo: links to the default maps app.
  if (/Android/.test(ua)) return `geo:${at || '0,0'}?q=${at ? `${at}(${encodeURIComponent(loc.replace(/[()]/g, ' ').trim())})` : q}`;
  const ios = ua.match(/(?:iPhone|iPad).*? OS (\d+)_(\d+)/);
  // iOS 18.4 and later: the current Apple Maps address, which the system passes to the maps app set as default.
  if (ios && +ios[1] * 100 + +ios[2] >= 1804) return `https://maps.apple.com/place?${at ? `coordinate=${at}&name=${q}` : `address=${q}`}`;
  if (/iPhone|iPad|Macintosh/.test(ua)) return `https://maps.apple.com/?q=${q}` + (at ? `&ll=${at}` : '');
  return `https://www.google.com/maps/search/?api=1&query=${q}`;
}
/** geo: must stay in the same window, web addresses open a new one. */
export const mapTarget = /Android/.test(globalThis.navigator?.userAgent ?? '') ? {} : { target: '_blank', rel: 'noopener' };
