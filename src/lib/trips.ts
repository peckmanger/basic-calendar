// An outbound and a return flight make a trip: an extra all-day event over the days in between.
import { wallToUtc } from '../../supabase/functions/_shared/recurrence.ts';
import { countryName, distance, flightOf, flightTimes, type Port, tripOf } from './flights.ts';
import { t } from './i18n.ts';
import type { Item } from './series.ts';
import type { Ev } from './types.ts';
import { DAY, dayOf, toWall, uid } from './util.ts';

interface Leg { ids: string[]; from: Port; to: Port; dep: number; arr: number; /** in UTC */ start: number; end: number; ev: Ev }
export interface Plan { ids: string[]; title: string; start: number; end: number; calendar: string }
const near = (a: Port, b: Port) => a.iata === b.iata || (distance(a, b) ?? 1e9) < 150;

/** Flights with a short stop in between count as one journey. */
function journeys(flights: Ev[]): Leg[] {
  const legs = flights.map((ev): Leg => { const f = flightOf(ev)!, { dep, arr } = flightTimes(ev, f); return { ids: [ev.id], from: f.from, to: f.to, dep, arr, start: wallToUtc(dep, f.from.tz), end: wallToUtc(arr, f.to.tz), ev }; }).sort((a, b) => a.start - b.start);
  const out: Leg[] = [];
  for (const l of legs) {
    const p = out.find((x) => near(x.to, l.from) && l.start >= x.end && l.start - x.end < DAY && !near(x.from, l.to));
    if (p) Object.assign(p, { ids: [...p.ids, ...l.ids], to: l.to, arr: l.arr, end: l.end });
    else out.push(l);
  }
  return out;
}
/** `home` is the person's standard zone: flying home and away again is not a trip to one's own town. */
export function planTrips(flights: Ev[], home: string): Plan[] {
  const js = journeys(flights), used = new Set<Leg>(), out: Plan[] = [];
  for (const a of js) {
    if (used.has(a) || near(a.from, a.to) || (a.to.tz === home && a.from.tz !== home)) continue;
    const abroad = a.to.country !== a.from.country;
    const b = js.find((x) => x !== a && !used.has(x) && x.start >= a.end && x.start - a.end < 180 * DAY && near(x.to, a.from) && (near(x.from, a.to) || (abroad && x.from.country === a.to.country)));
    if (!b) continue;
    used.add(a).add(b);
    const land = countryName(a.to.country);
    out.push({ ids: [...a.ids, ...b.ids], title: t('tripTo', near(b.from, a.to) && a.to.city && a.to.city !== land ? `${a.to.city}, ${land}` : land), start: dayOf(a.dep), end: dayOf(b.arr) + DAY, calendar: a.ev.calendar_id });
  }
  return out;
}

/** What has to change about trips after `items` are saved. Only looks further when a flight is among them. */
export function tripItems(events: Map<string, Ev>, items: Item[], home: string, group: (calendar: string) => string | null): Item[] {
  const changed = items.filter((i) => i.table === 'events').map((i) => i.after as Ev);
  if (!changed.some((e) => flightOf(e) || (events.get(e.id) && flightOf(events.get(e.id)!)))) return [];
  const all = new Map(events);
  for (const e of changed) all.set(e.id, e);
  const flights = new Map<string, Ev[]>(), trips: Ev[] = [];
  for (const e of all.values()) {
    const g = group(e.calendar_id);
    if (g === null) continue;
    if (tripOf(e)) trips.push(e);
    else if (flightOf(e) && !e.deleted && !e.rrule && !e.master_id && !e.all_day) flights.set(g, [...(flights.get(g) ?? []), e]);
  }
  const out: Item[] = [], kept = new Set<string>(), put = (after: Ev) => out.push({ table: 'events', after });
  for (const [g, l] of flights) for (const p of planTrips(l, home)) {
    const span = `${toWall(p.start).slice(0, 10)}/${toWall(p.end).slice(0, 10)}`, flight = { trip: p.ids, auto: p.title, span };
    const was = trips.filter((e) => group(e.calendar_id) === g && !kept.has(e.id) && tripOf(e)!.trip.some((id) => p.ids.includes(id))), live = was.find((e) => !e.deleted);
    if (live) {
      kept.add(live.id);
      const old = tripOf(live)!;
      // A title or dates changed by hand stay, unless the flights themselves moved.
      if (old.span !== span || old.trip.join() !== p.ids.join() || old.auto !== p.title) put({ ...live, flight, ...(live.title === old.auto ? { title: p.title } : {}), ...(old.span !== span ? { all_day: true, start_local: toWall(p.start), end_local: toWall(p.end) } : {}) });
    } else if (!was.some((e) => tripOf(e)!.trip.join() === p.ids.join())) { // not again after someone deleted it
      put({ id: uid(), calendar_id: p.calendar, title: p.title, notes: '', video_url: '', links: [], location: '', lat: null, lng: null, all_day: true, start_local: toWall(p.start), end_local: toWall(p.end), tz: home, rrule: null, exdates: [], master_id: null, original_start: null, cancelled: false, reminders: [], flight, edited_at: '', deleted: false });
    }
  }
  // Without its flights a trip goes too; it may come back when they fit again.
  const mine = new Set(changed.map((e) => e.id));
  for (const e of trips) if (!e.deleted && !kept.has(e.id) && !mine.has(e.id) && tripOf(e)!.trip.some((id) => mine.has(id))) put({ ...e, deleted: true, flight: { ...tripOf(e)!, trip: [] } });
  return out;
}
