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
export function mapUrl(loc: string, lat: number | null, lng: number | null): string {
  const q = encodeURIComponent(loc), apple = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
  if (apple) return `https://maps.apple.com/?q=${q}` + (lat !== null ? `&ll=${lat},${lng}` : '');
  return `https://www.google.com/maps/search/?api=1&query=${q}`;
}
