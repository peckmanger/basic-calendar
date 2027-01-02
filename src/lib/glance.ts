// Small things derived from the calendar: countdowns, events at the same time, and what is sent when sharing an event.
import { convert, expand } from '../../supabase/functions/_shared/recurrence.ts';
import { f, fTime, t } from './i18n.ts';
import { flightOf } from './flights.ts';
import { exportIcs, flightLines } from './ics.ts';
import { describe } from './rule.ts';
import { store } from './store.ts';
import type { Calendar, Ev, Occ } from './types.ts';
import { DAY, dayOf, MIN, now, today, toWall, zone } from './util.ts';

// ---- countdowns
export const countId = (o: Occ) => o.masterId ?? o.ev.id;
/** The occurrence an event counts down to: the one running now or the next. */
export function nextOf(id: string): Occ | null {
  const e = store.events.get(id), at = now(), all = e && !e.deleted ? [e, ...store.overrides(id)] : [];
  // A year and a bit is enough for nearly everything; the 29th of February needs more.
  for (const years of e?.rrule ? [1.1, 8.1] : [150]) { const o = expand(all, today() - 60 * DAY, today() + years * 366 * DAY, zone()).find((x) => Math.max(x.end, x.start + MIN) > at); if (o) return o; }
  return null;
}

// ---- recurring events
/** A series with its next date, or its last one if it is over. */
export interface Series { e: Ev; o: Occ }
export const freqOf = (e: Ev) => { const k = /FREQ=(\w+)/.exec(e.rrule ?? '')?.[1] ?? ''; return ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(k) ? k : ''; };
export function allSeries(): { now: Series[]; ended: Series[] } {
  const out = { now: [] as Series[], ended: [] as Series[] }, changed = new Map<string, Ev[]>();
  for (const e of store.events.values()) if (e.master_id && !e.deleted) changed.set(e.master_id, [...(changed.get(e.master_id) ?? []), e]);
  for (const e of store.events.values()) {
    if (e.deleted || !e.rrule || e.master_id || store.calendars.get(e.calendar_id)?.deleted !== false) continue;
    const next = nextOf(e.id);
    if (next) { out.now.push({ e, o: next }); continue; }
    const last = expand([e, ...(changed.get(e.id) ?? [])], Date.UTC(1900, 0, 1), today() + DAY, zone()).pop();
    if (last) out.ended.push({ e, o: last });
  }
  out.now.sort((a, b) => a.o.start - b.o.start); out.ended.sort((a, b) => b.o.start - a.o.start);
  return out;
}

let memo = { key: '', list: [] as Occ[] };
export function countdowns(): Occ[] {
  const s = store.settings, key = `${store.version}|${Math.floor(now() / MIN)}`;
  if (!s.count.length) return [];
  if (memo.key !== key) memo = { key, list: s.count.map(nextOf).filter((o) => o !== null).filter((o) => { const c = store.calendars.get(o.ev.calendar_id); return !!c && !c.deleted && !s.hidden.includes(c.id); }).sort((a, b) => a.start - b.start) };
  return memo.list;
}
export const daysTo = (o: Occ) => Math.round((dayOf(o.start) - today()) / DAY);
export function countText(o: Occ): string { const d = daysTo(o); return o.start <= now() && (!o.allDay || d < 0) ? t('cdNow') : d === 0 ? t('today') : d === 1 ? t('cdTom') : t('cdIn', d); }
export function setCount(id: string, on: boolean) {
  const old = store.settings.count;
  if (old.includes(id) === on) return;
  void store.setSettings({ count: [...old.filter((x) => x !== id && store.events.get(x)?.deleted === false), ...(on ? [id] : [])] });
}

// ---- at the same time
/** Other events of one's own at that time. Whole days, trips and other people's calendars don't count, nor does the same event in a second calendar. */
export function clashes(x: { start: number; end: number; allDay: boolean; cal: string; title: string }, self?: Occ | null): Occ[] {
  if (x.allDay || x.end - x.start >= DAY || x.end < x.start) return [];
  const end = Math.max(x.end, x.start + MIN), mine = (id: string) => { const c = store.calendars.get(id); return !!c && (id === x.cal || store.role(c) === 'owner'); };
  return store.occurrences(dayOf(x.start), dayOf(end) + DAY).filter((o) => o.key !== self?.key && !o.allDay && o.end - o.start < DAY && o.start < end && Math.max(o.end, o.start + MIN) > x.start
    && mine(o.ev.calendar_id) && !(o.start === x.start && o.end === x.end && o.ev.title.trim() === x.title.trim()));
}

// ---- sharing
export interface Send { series: boolean; place: boolean; notes: boolean; video: boolean; links: boolean }
export function shareText(o: Occ, w: Send): string {
  const e = o.ev, day = (d: number) => f(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), last = dayOf(Math.max(o.start, o.end - 1)), one = dayOf(o.start) === last, fl = flightOf(e);
  const when = o.allDay ? (one ? day(o.start) : `${day(o.start)} – ${day(last)}`) : one || dayOf(o.start) === dayOf(o.end) ? `${day(o.start)}, ${fTime(o.start)}${o.end > o.start ? ` – ${fTime(o.end)}` : ''}` : `${day(o.start)}, ${fTime(o.start)} – ${day(o.end)}, ${fTime(o.end)}`;
  const rule = w.series && o.masterId ? store.events.get(o.masterId)?.rrule : null;
  return [[e.title || t('untitled'), when, rule && describe(rule), w.place && e.location].filter(Boolean).join('\n'), fl && flightLines(e, fl), w.video && e.video_url, w.links && e.links.map((l) => l.url).join('\n'), w.notes && e.notes.trim()].filter(Boolean).join('\n\n');
}
export function shareIcs(o: Occ, w: Send): string {
  const clean = (e: Ev): Ev => ({ ...e, location: w.place ? e.location : '', lat: w.place ? e.lat : null, lng: w.place ? e.lng : null, notes: w.notes ? e.notes : '', video_url: w.video ? e.video_url : '', links: w.links ? e.links : [], reminders: [] });
  const master = o.masterId ? store.events.get(o.masterId) : undefined, local = (x: number) => toWall(o.allDay ? x : convert(x, zone(), o.ev.tz));
  const evs = w.series && master ? [master, ...store.overrides(master.id)].map(clean)
    : [{ ...clean(o.ev), id: o.masterId ? `${o.masterId}-${toWall(o.start).slice(0, 10)}` : o.ev.id, start_local: local(o.start), end_local: local(o.end), rrule: null, exdates: [], master_id: null, original_start: null }];
  return exportIcs(evs, [...new Set(evs.map((e) => e.calendar_id))].map((id) => store.calendars.get(id)).filter((c): c is Calendar => !!c), true);
}
