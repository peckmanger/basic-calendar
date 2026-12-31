import { type Ev, expand, MIN, utcToWall, wallToUtc } from './recurrence.ts';

export interface BatchCalendar { id: string; name: string; reminders: number[]; reminders_all_day: number[]; users: string[] }
export interface Due { key: string; user: string; ev: Ev; calendar: string; start: number; utc: number; minutes: number }

/** Reminders whose moment lies in (now - grace, now]. All-day events count from local midnight, so -540 means 9:00 that day. */
export function dueReminders(events: Ev[], calendars: BatchCalendar[], now: number, grace = 5 * MIN): Due[] {
  const cals = new Map(calendars.map((c) => [c.id, c]));
  const out: Due[] = [];
  const zones = new Map<string, Ev[]>();
  for (const e of events) zones.set(e.tz, [...(zones.get(e.tz) ?? []), e]);
  // A changed occurrence can sit in another zone than its series, so every group also gets all changed ones for the exclusions.
  const changed = events.filter((e) => e.master_id);
  for (const [tz, group] of zones) {
    const ids = new Set(group.map((e) => e.id));
    const all = [...group, ...changed.filter((e) => !ids.has(e.id))];
    for (const o of expand(all, now - 3 * 864e5, now + 33 * 864e5, tz)) {
      if (!ids.has(o.ev.id)) continue;
      const cal = cals.get(o.ev.calendar_id);
      if (!cal) continue;
      const utc = wallToUtc(o.start, tz);
      for (const m of new Set(o.ev.reminders ?? (o.allDay ? cal.reminders_all_day : cal.reminders))) {
        const at = utc - m * MIN;
        if (at > now || at <= now - grace) continue;
        for (const user of cal.users) out.push({ key: `${user}|${o.key}|${utc}|${m}`, user, ev: o.ev, calendar: cal.name, start: o.start, utc, minutes: m });
      }
    }
  }
  return out;
}

/** The same reminder with its time in the zone the person is using. */
export const inZone = (d: Due, tz: string | null): Due => (tz && !d.ev.all_day ? { ...d, start: utcToWall(d.utc, tz) } : d);

export function message(d: Due, lang: string, now: number): { title: string; body: string } {
  const de = lang !== 'en', loc = de ? 'de-DE' : 'en-GB';
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(loc, { ...o, timeZone: 'UTC' }).format(d.start);
  const today = Math.floor((d.start - d.utc + now) / 864e5), day = Math.floor(d.start / 864e5);
  const when = day === today ? (de ? 'Heute' : 'Today') : day === today + 1 ? (de ? 'Morgen' : 'Tomorrow') : f({ weekday: 'short', day: 'numeric', month: 'short' });
  const time = d.ev.all_day ? (de ? 'ganztägig' : 'all day') : f({ hour: '2-digit', minute: '2-digit' }) + (de ? ' Uhr' : '');
  return { title: d.ev.title || (de ? 'Ohne Titel' : 'Untitled'), body: `${when}, ${time}` + (d.ev.location ? ` · ${d.ev.location}` : '') };
}
