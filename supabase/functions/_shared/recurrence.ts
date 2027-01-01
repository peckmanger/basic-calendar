// Shared by the web app and the reminder function, so both agree on when an event happens.
// "Wall" times are plain clock times without a zone, held as the UTC milliseconds of that clock reading.
import * as R from 'rrule';
import type { Flight, Trip } from './flight.ts';
import type { Link } from './preview.ts';
// The package is CommonJS for Node and Deno, and an ES module for the web bundler.
const ns = R as unknown as Record<string, typeof R>;
const RRule = R.RRule ?? ns['default'].RRule;

export const DAY = 864e5;
export const MIN = 6e4;

export interface Ev {
  id: string;
  calendar_id: string;
  title: string;
  notes: string;
  video_url: string;
  links: Link[];
  flight: Flight | Trip | null;
  icon?: string; // one of the app's own icons; kept on the server inside flight
  location: string;
  lat: number | null;
  lng: number | null;
  all_day: boolean;
  start_local: string; // 2027-01-08T15:00:00
  end_local: string; // exclusive; midnight after the last day for all-day events
  tz: string;
  rrule: string | null;
  exdates: string[];
  master_id: string | null; // set on a changed or cancelled single occurrence
  original_start: string | null;
  cancelled: boolean;
  reminders: number[] | null; // minutes before the start; null = calendar default
  edited_at: string;
  deleted: boolean;
}

export interface Occ {
  key: string;
  ev: Ev;
  masterId: string | null;
  orig: string | null; // original start in the event's own zone
  start: number; // wall ms in the requested zone
  end: number;
  allDay: boolean;
}

export const toMs = (w: string) => Date.parse(w.slice(0, 19) + 'Z');
export const toWall = (ms: number) => new Date(ms).toISOString().slice(0, 19);

const fmts = new Map<string, Intl.DateTimeFormat>();
function offset(utc: number, tz: string): number {
  let f = fmts.get(tz);
  if (!f) {
    const o: Intl.DateTimeFormatOptions = { hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' };
    try { f = new Intl.DateTimeFormat('en-US', { ...o, timeZone: tz }); } catch { f = new Intl.DateTimeFormat('en-US', { ...o, timeZone: 'UTC' }); }
    fmts.set(tz, f);
  }
  const p: Record<string, number> = {};
  for (const x of f.formatToParts(utc)) p[x.type] = +x.value;
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(utc / 1000) * 1000;
}
export const utcToWall = (utc: number, tz: string) => utc + offset(utc, tz);
export function wallToUtc(wall: number, tz: string): number {
  const a = wall - offset(wall, tz);
  return wall - offset(a, tz);
}
export const convert = (wall: number, from: string, to: string) => (from === to ? wall : utcToWall(wallToUtc(wall, from), to));

const rules = new Map<string, R.RRule | null>();
export function ruleOf(rrule: string, start: string): R.RRule | null {
  const k = start + '|' + rrule;
  let r = rules.get(k);
  if (r === undefined) {
    try {
      r = new RRule({ ...RRule.parseString(rrule.replace(/^RRULE:/, '')), dtstart: new Date(toMs(start)), tzid: null });
    } catch { r = null; }
    if (rules.size > 2000) rules.clear();
    rules.set(k, r);
  }
  return r;
}

/** Every occurrence overlapping [from, to), with times shown in `tz`. */
export function expand(events: Iterable<Ev>, from: number, to: number, tz: string): Occ[] {
  const out: Occ[] = [];
  const masters: Ev[] = [];
  const singles: Ev[] = [];
  const changed = new Set<string>();
  for (const e of events) {
    if (e.deleted) continue;
    if (e.master_id) changed.add(e.master_id + '|' + e.calendar_id + '|' + e.original_start!.slice(0, 19));
    if (e.cancelled) continue;
    (e.rrule ? masters : singles).push(e);
  }
  const push = (ev: Ev, s: number, len: number, orig: string | null) => {
    let start = s, end = s + len;
    if (!ev.all_day && ev.tz !== tz) { start = convert(s, ev.tz, tz); end = start + len; }
    if (start < to && (end > from || (end === start && start >= from)))
      out.push({ key: ev.id + (orig && !ev.master_id ? '@' + orig : ''), ev, masterId: ev.master_id ?? (ev.rrule ? ev.id : null), orig, start, end, allDay: ev.all_day });
  };
  for (const e of singles) push(e, toMs(e.start_local), toMs(e.end_local) - toMs(e.start_local), e.original_start?.slice(0, 19) ?? null);
  for (const e of masters) {
    const s = toMs(e.start_local), len = toMs(e.end_local) - s;
    if (s > to + DAY) continue;
    const ex = new Set((e.exdates ?? []).map((x) => x.slice(0, 19)));
    const r = ruleOf(e.rrule!, e.start_local);
    const dates = r ? r.between(new Date(from - len - DAY), new Date(to + DAY), true).map((d) => d.getTime()) : [s];
    for (const d of dates) {
      const o = toWall(d);
      if (!ex.has(o) && !changed.has(e.id + '|' + e.calendar_id + '|' + o)) push(e, d, len, o);
    }
  }
  return out.sort((a, b) => a.start - b.start || b.end - a.end || (a.ev.title < b.ev.title ? -1 : 1));
}
