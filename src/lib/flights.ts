// Flights: airports, local times, the event made from a flight, and the lookup on the server.
import type { Flight, Found, Port, Query, Trip } from '../../supabase/functions/_shared/flight.ts';
import { convert, wallToUtc } from '../../supabase/functions/_shared/recurrence.ts';
import { CLOUD } from './config.ts';
import { getLang, locale } from './i18n.ts';
import type { Ev } from './types.ts';
import { DAY, dayOf, fold, HOUR, MIN, toMs, toWall } from './util.ts';
export type { Flight, Found, Port, Query, Trip } from '../../supabase/functions/_shared/flight.ts';

export const flightOf = (e: Ev): Flight | null => (e.flight && 'from' in e.flight ? e.flight : null);
export const tripOf = (e: Ev): Trip | null => (e.flight && 'trip' in e.flight ? e.flight : null);

/** "lh1234" becomes "LH 1234"; null for anything that is not a flight number. */
export function readNo(s: string): string | null {
  const m = /^([A-Z]{3}|[A-Z][A-Z0-9]|[0-9][A-Z])0*(\d{1,4}[A-Z]?)$/.exec(s.toUpperCase().replace(/[\s-]/g, ''));
  return m ? `${m[1]} ${m[2]}` : null;
}

// ---- airports
interface Airport { iata: string; name: string; en: string; de: string; country: string; lat: number; lng: number; tz: string; big: boolean; hay: string }
let ports: Airport[] | null = null;
/** The list is only fetched when someone enters a flight; after that it also works offline. */
export async function loadPorts() {
  if (ports) return;
  const txt = (await import('./airports.txt?raw')).default;
  const en = new Intl.DisplayNames('en', { type: 'region' }), de = new Intl.DisplayNames('de', { type: 'region' });
  ports = txt.trim().split('\n').map((l) => {
    const [iata, name, city, cde, country, lat, lng, tz, big] = l.split('\t');
    return { iata, name, en: city, de: cde || city, country, lat: +lat, lng: +lng, tz, big: big === '1', hay: ' ' + fold(`${iata} ${city} ${cde} ${name} ${en.of(country)} ${de.of(country)}`).replace(/[^a-z0-9]+/g, ' ') };
  });
}
const toPort = (a: Airport): Port => ({ iata: a.iata, name: a.name, city: a[getLang()], country: a.country, tz: a.tz, lat: a.lat, lng: a.lng, terminal: '' });
export function searchPorts(q: string, limit = 7): Port[] {
  const w = fold(q).split(/[^a-z0-9]+/).filter(Boolean);
  if (!w.length || !ports) return [];
  const rank = (a: Airport) => (fold(a.iata) === w[0] && w.length === 1 ? 0 : [a.en, a.de].some((c) => fold(c).startsWith(w[0])) ? 2 : 4) + (a.big ? 0 : 1);
  return ports.filter((a) => w.every((x) => a.hay.includes(' ' + x))).sort((a, b) => rank(a) - rank(b) || a.en.localeCompare(b.en) || a.name.localeCompare(b.name)).slice(0, limit).map(toPort);
}
/** The app's own names and position for an airport, with what the service adds. */
export function known(p: Port): Port { const a = ports?.find((x) => x.iata === p.iata); return a ? { ...toPort(a), terminal: p.terminal } : p; }
export const portText = (p: Port) => `${p.name || p.city} (${p.iata})`;
export function countryName(code: string): string { try { return new Intl.DisplayNames(locale(), { type: 'region' }).of(code) ?? code; } catch { return code; } }

/** Kilometres between two airports, or null if a position is missing. */
export function distance(a: Port, b: Port): number | null {
  if (a.lat === null || a.lng === null || b.lat === null || b.lng === null) return null;
  const r = Math.PI / 180, x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}

// ---- times
/** The day of the landing follows from the clock times: of all days that are possible, the one with the most likely flying time. */
export function landing(from: Port, to: Port, dep: number, clock: number): number {
  const km = distance(from, to) ?? 1500, likely = (km / 830 + 0.6) * HOUR, start = wallToUtc(dep, from.tz);
  const days = [-1, 0, 1, 2].map((d) => dayOf(dep) + d * DAY + clock).filter((x) => wallToUtc(x, to.tz) > start);
  return days.reduce((a, b) => (Math.abs(wallToUtc(b, to.tz) - start - likely) < Math.abs(wallToUtc(a, to.tz) - start - likely) ? b : a));
}
/** Departure and arrival of a flight event, each in the time of its airport. */
export function flightTimes(e: Ev, f: Flight) { return { dep: convert(toMs(e.start_local), e.tz, f.from.tz), arr: convert(toMs(e.end_local), e.tz, f.to.tz) }; }
export const flightLength = (f: Flight, dep: number, arr: number) => Math.round((wallToUtc(arr, f.to.tz) - wallToUtc(dep, f.from.tz)) / MIN);
export const flightTitle = (f: Flight) => `${f.no || (getLang() === 'de' ? 'Flug' : 'Flight')} ${f.from.city} → ${f.to.city}`;
export const flightPlace = (f: Flight) => portText(f.from) + (f.from.terminal ? `, Terminal ${f.from.terminal}` : '');
/** The parts of an event that come from the flight. The event is kept in the zone of the airport of departure. */
export const flightEvent = (f: Flight, dep: number, arr: number) => ({ flight: f, title: flightTitle(f), location: flightPlace(f), lat: f.from.lat, lng: f.from.lng, all_day: false, tz: f.from.tz, start_local: toWall(dep), end_local: toWall(convert(arr, f.to.tz, f.from.tz)) }) satisfies Partial<Ev>;

export type LookupError = 'setup' | 'limit' | 'failed';
export async function findFlights(q: Query): Promise<Found[] | LookupError> {
  if (!CLOUD) return 'setup';
  const { data, error } = await (await import('./sync.ts')).supa.functions.invoke('cal-flight', { body: q });
  if (error) { const st = (error as { context?: Response }).context?.status; return st === 503 || st === 404 ? 'setup' : st === 429 ? 'limit' : 'failed'; }
  return ((data ?? []) as Found[]).map((x) => ({ ...x, no: readNo(x.no) ?? x.no, from: known(x.from), to: known(x.to) })).filter((x) => x.from.tz && x.to.tz);
}
