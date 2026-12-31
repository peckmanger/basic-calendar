// Flights: what an event stores about one, and reading the answers of the flight data service.
// The service is AeroDataBox through RapidAPI: https://doc.aerodatabox.com

export interface Port { iata: string; name: string; city: string; country: string; tz: string; lat: number | null; lng: number | null; terminal: string }
/** The times are those of the event itself, so that moving the event moves the flight. `by` names the source of looked-up data. */
export interface Flight { no: string; airline: string; from: Port; to: Port; by: string }
/** An all-day event over the days between an outbound and a return flight. `auto` and `span` are what the app wrote, so that changes by hand are noticed. */
export interface Trip { trip: string[]; auto: string; span: string }
/** A flight from the lookup, with the local times of both airports, for example 2027-01-08T15:00. */
export interface Found extends Flight { dep: string; arr: string }
export interface Query { day: string; no?: string; from?: string; to?: string }

const HOST = 'aerodatabox.p.rapidapi.com';
const s = (x: unknown, n = 120) => (typeof x === 'string' ? x.trim().slice(0, n) : '');
type Any = Record<string, any>;

export function readQuery(x: unknown): Query | null {
  const q = (x ?? {}) as Any, day = s(q.day), no = s(q.no).toUpperCase().replace(/\s/g, ''), from = s(q.from).toUpperCase(), to = s(q.to).toUpperCase();
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || isNaN(Date.parse(day))) return null;
  if (no) return /^[A-Z0-9]{2,3}\d{1,4}[A-Z]?$/.test(no) ? { day, no } : null;
  return /^[A-Z]{3}$/.test(from) && /^[A-Z]{3}$/.test(to) && from !== to ? { day, from, to } : null;
}
/** By number, or every departure of the day from one airport. The service gives at most 12 hours of departures at a time. */
export function addresses(q: Query): string[] {
  if (q.no) return [`https://${HOST}/flights/number/${q.no}/${q.day}`];
  const o = 'direction=Departure&withLeg=true&withCancelled=false&withCodeshared=false&withCargo=false&withPrivate=false';
  return [['00:00', '11:59'], ['12:00', '23:59']].map(([a, b]) => `https://${HOST}/flights/airports/iata/${q.from}/${q.day}T${a}/${q.day}T${b}?${o}`);
}
function port(m: Any | undefined, code = ''): Port {
  const a = (m?.airport ?? {}) as Any, n = (x: unknown) => (typeof x === 'number' && isFinite(x) ? x : null);
  return { iata: s(a.iata, 3) || code, name: s(a.name), city: s(a.municipalityName) || s(a.shortName), country: s(a.countryCode, 2).toUpperCase(), tz: s(a.timeZone, 64), lat: n(a.location?.lat), lng: n(a.location?.lon), terminal: s(m?.terminal, 20) };
}
/** "2027-01-08 15:00+01:00" becomes "2027-01-08T15:00". */
const local = (m: Any | undefined) => /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d)/.exec(s(m?.scheduledTime?.local))?.slice(1).join('T') ?? '';

export function readFlights(answers: unknown[], q: Query): Found[] {
  const rows = answers.flatMap((a) => (Array.isArray(a) ? a : ((a as Any)?.departures ?? []))) as Any[];
  const all = rows.filter((r) => r && !r.isCargo).map((r): Found => ({ no: s(r.number, 12), airline: s(r.airline?.name, 80), by: 'AeroDataBox', from: port(r.departure, q.from), to: port(r.arrival), dep: local(r.departure), arr: local(r.arrival) }))
    .filter((r) => r.from.iata && r.to.iata && r.dep && (!q.to || r.to.iata === q.to));
  // A flight number is also found on the day it lands; the day of departure is meant.
  const day = all.filter((r) => r.dep.startsWith(q.day));
  return [...new Map(day.map((r) => [r.no + r.from.iata + r.dep, r])).values()].sort((a, b) => (a.dep < b.dep ? -1 : 1)).slice(0, 40);
}

export type Lookup = { status: 200; flights: Found[] } | { status: 429 | 502 | 503 };
export async function lookup(q: Query, key: string | undefined, go: typeof fetch = fetch, pause = 1100): Promise<Lookup> {
  if (!key) return { status: 503 };
  const answers: unknown[] = [];
  for (const [i, u] of addresses(q).entries()) {
    // The free plan allows one question per second.
    if (i) await new Promise((r) => setTimeout(r, pause));
    const r = await go(u, { headers: { 'x-rapidapi-key': key, 'x-rapidapi-host': HOST }, signal: AbortSignal.timeout(12000) }).catch(() => null);
    if (r?.status === 429) return { status: 429 };
    // Nothing found is answered with 204, 404, or 400 for a number that does not exist.
    if (r && [204, 400, 404].includes(r.status)) continue;
    if (r?.status === 401 || r?.status === 403) return { status: 503 };
    if (!r?.ok) return { status: 502 };
    answers.push(await r.json().catch(() => null));
  }
  return { status: 200, flights: readFlights(answers, q) };
}
