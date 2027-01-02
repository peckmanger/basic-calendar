// Turns an edit of one visible event into row changes, including edits to repeating events.
import { convert } from '../../supabase/functions/_shared/recurrence.ts';
import { fitRule, shiftRule } from './rule.ts';
import { ruleOf } from '../../supabase/functions/_shared/recurrence.ts';
import type { Attachment, Ev, Occ, Table, Tables } from './types.ts';
import { dayOf, hashId, toMs, toWall, zone, uid } from './util.ts';

export type Scope = 'one' | 'following' | 'all';
/** start and end are wall times in the zone in use. A new event may name another zone, and its times then count there. An edit may only name one for an event that does not repeat. */
export type Patch = Partial<Pick<Ev, 'title' | 'notes' | 'video_url' | 'links' | 'flight' | 'icon' | 'location' | 'lat' | 'lng' | 'calendar_id' | 'reminders' | 'rrule' | 'all_day' | 'tz'>> & { start?: number; end?: number };
export type Item = { [T in Table]: { table: T; after: Tables[T] } }[Table];
export interface Source { events: Map<string, Ev>; overrides(id: string): Ev[]; files(e: Ev): Attachment[] }

export function newEvent(p: Patch & { calendar_id: string; start: number; end: number }): Ev {
  const { start, end, ...rest } = p;
  return { id: uid(), title: '', notes: '', video_url: '', links: [], flight: null, location: '', lat: null, lng: null, all_day: false, tz: zone(), rrule: null, exdates: [], master_id: null, original_start: null, cancelled: false, reminders: null, edited_at: '', deleted: false, ...rest, start_local: toWall(start), end_local: toWall(end) };
}
const ev = (after: Ev): Item => ({ table: 'events', after });
const gone = (e: Ev): Item => ev({ ...e, deleted: true });
const ovId = (master: string, orig: string) => hashId(master + '|' + orig);
const adopt = (files: Attachment[], e: Ev): Item[] => files.map((a) => ({ table: 'attachments', after: { ...a, id: uid(), event_id: e.id, calendar_id: e.calendar_id } }));

/** Applies the plain fields and new times to a row. */
function apply(row: Ev, p: Patch, occ: Occ): Ev {
  const { start, end, ...rest } = p;
  const out: Ev = { ...row, ...rest };
  if (start !== undefined || end !== undefined || (p.all_day !== undefined && p.all_day !== row.all_day)) {
    const s = start ?? occ.start, e = end ?? s + (occ.end - occ.start);
    if (out.all_day !== row.all_day) out.tz = zone();
    const w = out.all_day ? s : convert(s, zone(), out.tz);
    out.start_local = toWall(w);
    out.end_local = toWall(w + (e - s));
  }
  return out;
}

function untilBefore(rule: string, orig: number): string {
  return rule.split(';').filter((x) => !/^(UNTIL|COUNT)=/.test(x)).join(';') + ';UNTIL=' + toWall(orig - 1000).replace(/[-:]/g, '') + 'Z';
}
const rekey = (o: Ev, master: Ev, delta: number): Ev => {
  const orig = toWall(toMs(o.original_start!) + delta);
  // An occurrence still at its original time moves along; one that was moved by hand stays where it was put.
  const along = o.start_local === o.original_start ? { start_local: orig, end_local: toWall(toMs(o.end_local) + delta) } : {};
  return { ...o, ...along, id: ovId(master.id, orig), master_id: master.id, original_start: orig, calendar_id: master.calendar_id };
};

export function editEvent(src: Source, occ: Occ, p: Patch, scope: Scope): Item[] {
  const row = occ.ev, master = occ.masterId ? src.events.get(occ.masterId) : undefined;
  const moves = p.calendar_id !== undefined && p.calendar_id !== row.calendar_id;

  if (!master) {
    const next = apply(row, p, occ);
    if (next.rrule) next.rrule = fitRule(next.rrule, toMs(next.start_local));
    // A row that left a shared calendar would simply vanish for the others without a trace, so a move is a delete plus a new row.
    if (moves) { const n = { ...next, id: uid(), master_id: null, original_start: null }; return [gone(row), ev(n), ...adopt(src.files(row), n)]; }
    return [ev(next)];
  }

  const orig = occ.orig!, origMs = toMs(orig);
  if (scope === 'one') {
    const { rrule: _r, ...rest } = p;
    const base: Ev = { ...row, rrule: null, exdates: [], ...(row.master_id ? {} : { start_local: orig, end_local: toWall(origMs + occ.end - occ.start) }) };
    const next = apply(base, rest, occ);
    if (moves) { const n = { ...next, id: uid(), master_id: null, original_start: null }; return [cancel(master, orig), ev(n), ...adopt(src.files(row), n)]; }
    return [ev({ ...next, id: ovId(master.id, orig), master_id: master.id, original_start: orig, calendar_id: master.calendar_id, cancelled: false })];
  }

  const ovs = src.overrides(master.id);
  const whole = scope === 'all' || origMs <= toMs(master.start_local);
  // How far this edit moves the event, in the zone of the series.
  const from = row.master_id ? toMs(row.start_local) : origMs;
  const probe = apply({ ...row, all_day: master.all_day, tz: master.tz }, { start: p.start, end: p.end, all_day: p.all_day }, occ);
  const shapeChange = p.all_day !== undefined && p.all_day !== master.all_day;
  const delta = p.start === undefined && !shapeChange ? 0 : toMs(probe.start_local) - from;
  const { start: _s, end: _e, ...fields } = p;
  const mStart = toMs(master.start_local), base = whole ? mStart : origMs;
  const oldLen = toMs(master.end_local) - mStart;
  const len = p.end !== undefined || p.start !== undefined || shapeChange ? toMs(probe.end_local) - toMs(probe.start_local) : oldLen;
  const start = base + delta;
  let rule = p.rrule !== undefined ? p.rrule : shiftRule(master.rrule!, base, start);
  if (rule) rule = fitRule(rule, start);
  if (!whole && p.rrule === undefined && rule) {
    const m = /COUNT=(\d+)/.exec(rule);
    if (m) { const r = ruleOf(master.rrule!, master.start_local); const before = r ? r.between(new Date(mStart - 1), new Date(origMs - 1000), true).length : 0; rule = rule.replace(/COUNT=\d+/, 'COUNT=' + Math.max(1, +m[1] - before)); }
  }
  const resets = (p.rrule !== undefined && p.rrule !== master.rrule) || shapeChange;
  const next: Ev = { ...master, ...fields, tz: shapeChange ? probe.tz : master.tz, rrule: rule, start_local: toWall(start), end_local: toWall(start + len),
    exdates: resets ? [] : master.exdates.filter((x) => whole || toMs(x) >= origMs).map((x) => toWall(toMs(x) + delta)) };
  if (!whole || moves) next.id = uid();
  const out: Item[] = [];
  if (!whole) out.push(ev({ ...master, rrule: untilBefore(master.rrule!, origMs), exdates: master.exdates.filter((x) => toMs(x) < origMs) }));
  else if (moves) out.push(gone(master));
  out.push(ev(next));
  if (next.id !== master.id) out.push(...adopt(src.files(master), next));
  for (const o of ovs) {
    if (!whole && toMs(o.original_start!) < origMs) continue;
    if (!resets && !delta && next.id === master.id) {
      // The edited occurrence itself was a changed one: give it the new values too.
      if (o.id === row.id) out.push(ev(apply(o, { ...p, rrule: null }, occ)));
      continue;
    }
    out.push(gone(o));
    if (!resets) out.push(ev(o.id === row.id ? { ...rekey(apply(o, { ...p, rrule: null }, occ), next, delta) } : rekey(o, next, delta)));
  }
  return dedupe(out);
}
/** Shifted ids can land on an id that was just retired; the live version wins. */
function dedupe(items: Item[]): Item[] {
  const m = new Map<string, Item>();
  for (const i of items) { const k = i.table + i.after.id, was = m.get(k); if (!was || !i.after.deleted) m.set(k, i); }
  return [...m.values()];
}

function cancel(master: Ev, orig: string): Item {
  return ev({ ...master, id: ovId(master.id, orig), rrule: null, exdates: [], master_id: master.id, original_start: orig, start_local: orig, end_local: orig, cancelled: true });
}

export function deleteEvent(src: Source, occ: Occ, scope: Scope): Item[] {
  const master = occ.masterId ? src.events.get(occ.masterId) : undefined;
  if (!master) return [gone(occ.ev)];
  if (scope === 'one') return [cancel(master, occ.orig!)];
  const orig = toMs(occ.orig!);
  if (scope === 'all' || orig <= toMs(master.start_local)) return [gone(master), ...src.overrides(master.id).map(gone)];
  return [ev({ ...master, rrule: untilBefore(master.rrule!, orig) }), ...src.overrides(master.id).filter((o) => toMs(o.original_start!) >= orig).map(gone)];
}

/** A copy of what is shown on screen: a single event, placed on another day at the same time (or at a given time). */
export function pasteEvent(src: Source, occ: Occ, day: number, calendar: string): Item[] {
  const s = dayOf(day) + (occ.start - dayOf(occ.start));
  const e = newEvent({ title: occ.ev.title, notes: occ.ev.notes, video_url: occ.ev.video_url, links: occ.ev.links, flight: occ.ev.flight && 'from' in occ.ev.flight ? occ.ev.flight : null, location: occ.ev.location, lat: occ.ev.lat, lng: occ.ev.lng, reminders: occ.ev.reminders, all_day: occ.allDay, icon: occ.ev.icon ?? '', calendar_id: calendar, start: s, end: s + occ.end - occ.start });
  return [ev(e), ...adopt(src.files(occ.ev), e)];
}
