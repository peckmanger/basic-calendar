import { convert, utcToWall, wallToUtc } from '../../supabase/functions/_shared/recurrence.ts';
import { type Flight, flightOf, flightTimes, portText } from './flights.ts';
import { ICONS, NO_ICON } from './icons.ts';
import { findCall, readCall } from './video.ts';
import { WD } from './rule.ts';
import type { Calendar, Ev } from './types.ts';
import { DAY, dayOf, hashId, MIN, toMs, toWall, zone, wd } from './util.ts';

const esc = (s: string) => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
export const unesc = (s: string) => s.replace(/\\([\\;,nN])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));
const cd = (w: string) => w.slice(0, 19).replace(/[-:]/g, '');
const enc = new TextEncoder();
function foldLine(l: string): string {
  let out = '', n = 0;
  for (const ch of l) { const b = enc.encode(ch).length; if (n + b > 74) { out += '\r\n '; n = 1; } out += ch; n += b; }
  return out;
}

/** Describes a zone by this year's clock changes, which is what calendar apps need to read local times. */
function vtimezone(tz: string): string[] {
  const y = new Date().getUTCFullYear(), off = (u: number) => utcToWall(u, tz) - u, sw: number[] = [];
  for (let h = Date.UTC(y, 0, 1); h < Date.UTC(y + 1, 0, 1); h += 36e5) if (off(h) !== off(h - 36e5)) sw.push(h);
  const o = (ms: number) => (ms < 0 ? '-' : '+') + toWall(Math.abs(ms)).slice(11, 16).replace(':', '');
  const out = ['BEGIN:VTIMEZONE', 'TZID:' + tz];
  if (sw.length !== 2) out.push('BEGIN:STANDARD', 'DTSTART:19700101T000000', `TZOFFSETFROM:${o(off(Date.UTC(y, 0, 1)))}`, `TZOFFSETTO:${o(off(Date.UTC(y, 0, 1)))}`, 'END:STANDARD');
  else for (const u of sw) {
    const a = off(u - 36e5), b = off(u), w = u + a, d = new Date(w), day = d.getUTCDate(), nth = day + 7 > new Date(Date.UTC(y, d.getUTCMonth() + 1, 0)).getUTCDate() ? -1 : Math.ceil(day / 7);
    const k = b > a ? 'DAYLIGHT' : 'STANDARD', wk = wd(w), m = d.getUTCMonth();
    let first = Date.UTC(1970, m, 1); first += ((wk - wd(first) + 7) % 7) * DAY + (nth > 0 ? (nth - 1) * 7 * DAY : 0);
    if (nth < 0) while (new Date(first + 7 * DAY).getUTCMonth() === m) first += 7 * DAY;
    out.push('BEGIN:' + k, 'DTSTART:' + cd(toWall(first + (w - dayOf(w)))), `RRULE:FREQ=YEARLY;BYMONTH=${m + 1};BYDAY=${nth}${WD[wk]}`, 'TZOFFSETFROM:' + o(a), 'TZOFFSETTO:' + o(b), 'END:' + k);
  }
  return [...out, 'END:VTIMEZONE'];
}

/** Other apps have no field for flights, so both ends are written out in local time. */
export function flightLines(e: Ev, fl: Flight): string {
  const { dep, arr } = flightTimes(e, fl);
  return [[fl.from, dep] as const, [fl.to, arr] as const].map(([p, at]) => `${p.iata} ${toWall(at).slice(0, 16).replace('T', ' ')} ${portText(p)}${p.terminal ? `, Terminal ${p.terminal}` : ''}`).join('\n');
}

/** `bare` leaves out what is nobody else's business: the names and colours of the calendars. */
export function exportIcs(events: Ev[], cals: Calendar[], bare = false): string {
  const byId = new Map(cals.map((c) => [c.id, c]));
  const live = events.filter((e) => !e.deleted && byId.has(e.calendar_id));
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Basic Calendar//DE', 'CALSCALE:GREGORIAN', ...(bare ? [] : ['X-WR-CALNAME:' + esc(cals.length === 1 ? cals[0].name : 'Basic Calendar'), ...[...new Map(cals.map((c) => [esc(c.name), c.color]))].map(([n, c]) => `X-BASIC-CALENDAR;COLOR=${c}:${n}`)])];
  for (const tz of new Set(live.filter((e) => !e.all_day && e.tz !== 'UTC').map((e) => e.tz))) lines.push(...vtimezone(tz));
  const time = (k: string, w: string, e: Ev) => (e.all_day ? `${k};VALUE=DATE:${cd(w).slice(0, 8)}` : e.tz === 'UTC' ? `${k}:${cd(w)}Z` : `${k};TZID=${e.tz}:${cd(w)}`);
  for (const e of live) {
    if (e.cancelled) continue;
    const cal = byId.get(e.calendar_id)!;
    const master = e.master_id ? live.find((m) => m.id === e.master_id) : undefined;
    lines.push('BEGIN:VEVENT', `UID:${master ? master.id : e.id}@basic-calendar`, `DTSTAMP:${cd(new Date(e.edited_at || Date.now()).toISOString())}Z`, time('DTSTART', e.start_local, e), time('DTEND', e.end_local, e), 'SUMMARY:' + esc(e.title));
    if (master) lines.push(time('RECURRENCE-ID', e.original_start!, master));
    if (e.rrule) {
      lines.push('RRULE:' + e.rrule.replace(/UNTIL=(\d{8})(T\d{6})?Z?/, (_, d, h) => {
        if (e.all_day) return 'UNTIL=' + d;
        const s = h ?? 'T235959', w = toMs(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}T${s.slice(1, 3)}:${s.slice(3, 5)}:${s.slice(5)}`);
        return 'UNTIL=' + cd(toWall(wallToUtc(w, e.tz))) + 'Z';
      }));
      const ex = [...e.exdates, ...live.filter((o) => o.master_id === e.id && o.cancelled).map((o) => o.original_start!)];
      for (const x of ex) lines.push(time('EXDATE', x, e));
    }
    if (e.location) lines.push('LOCATION:' + esc(e.location));
    if (e.lat !== null && e.lng !== null) lines.push(`GEO:${e.lat};${e.lng}`);
    const fl = flightOf(e), notes = [fl && flightLines(e, fl), e.notes].filter(Boolean).join('\n\n');
    if (notes) lines.push('DESCRIPTION:' + esc(notes));
    const call = readCall(e.video_url);
    if (call) lines.push('CONFERENCE;VALUE=URI;FEATURE=VIDEO:' + call.url);
    e.links.forEach((l, i) => lines.push((i ? 'ATTACH:' : 'URL:') + l.url));
    if (e.icon) lines.push('X-BASIC-CALENDAR-ICON:' + e.icon);
    if (!bare) lines.push('CATEGORIES:' + esc(cal.name));
    for (const m of e.reminders ?? (e.all_day ? cal.reminders_all_day : cal.reminders)) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(e.title || 'Termin'), `TRIGGER:${m > 0 ? '-' : ''}PT${Math.abs(m)}M`, 'END:VALARM');
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

const WIN: Record<string, string> = { 'W. Europe Standard Time': 'Europe/Berlin', 'Central Europe Standard Time': 'Europe/Budapest', 'Romance Standard Time': 'Europe/Paris', 'Central European Standard Time': 'Europe/Warsaw', 'GMT Standard Time': 'Europe/London', 'GTB Standard Time': 'Europe/Bucharest', 'FLE Standard Time': 'Europe/Kiev', 'Russian Standard Time': 'Europe/Moscow', 'Turkey Standard Time': 'Europe/Istanbul', 'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago', 'Mountain Standard Time': 'America/Denver', 'Pacific Standard Time': 'America/Los_Angeles', 'Tokyo Standard Time': 'Asia/Tokyo', 'China Standard Time': 'Asia/Shanghai', 'India Standard Time': 'Asia/Kolkata' };
function zoneOf(id: string | undefined): string {
  if (!id) return zone();
  for (const z of [id, WIN[id], id.split('/').slice(-2).join('/')]) if (z) try { new Intl.DateTimeFormat('en', { timeZone: z }); return z; } catch { /* next */ }
  return zone();
}
interface Prop { name: string; params: Record<string, string>; value: string }
function prop(line: string): Prop | null {
  const m = /^([\w-]+)((?:;[\w-]+=(?:"[^"]*"|[^;:"]*)(?:,(?:"[^"]*"|[^;:",]*))*)*):(.*)$/s.exec(line);
  if (!m) return null;
  const params: Record<string, string> = {};
  for (const p of m[2].matchAll(/;([\w-]+)=("[^"]*"|[^;]*)/g)) params[p[1].toUpperCase()] = p[2].replace(/^"|"$/g, '');
  return { name: m[1].toUpperCase(), params, value: m[3] };
}
function when(p: Prop): { wall: number; allDay: boolean; tz: string } | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(p.value.trim());
  if (!m) return null;
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
  if (!m[4]) return { wall, allDay: true, tz: zone() };
  if (m[7]) return { wall: utcToWall(wall, zone()), allDay: false, tz: zone() };
  return { wall, allDay: false, tz: zoneOf(p.params.TZID) };
}
const dur = (s: string) => { const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(s.trim()); return m ? (m[1] === '-' ? -1 : 1) * ((+(m[2] ?? 0) * 7 + +(m[3] ?? 0)) * DAY + +(m[4] ?? 0) * 60 * MIN + +(m[5] ?? 0) * MIN + +(m[6] ?? 0) * 1000) : null; };

/** Importing the same file twice updates the events instead of doubling them, because ids come from the file's UIDs. Events exported from here that are still in the calendar (`have`) stay as they are. */
export function importIcs(text: string, calendar: string, have: (id: string) => boolean = () => false): { events: Ev[]; skipped: number } {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const events: Ev[] = [];
  let skipped = 0, cur: Prop[] | null = null, alarm = false, alarms: Prop[] = [];
  const build = (ps: Prop[]): Ev | null => {
    const one = (n: string) => ps.find((p) => p.name === n);
    const sp = one('DTSTART'), s = sp && when(sp);
    if (!s) return null;
    const ep = one('DTEND'), e = ep && when(ep), d = one('DURATION') && dur(one('DURATION')!.value);
    let end = e ? (s.allDay ? e.wall : convert(e.wall, e.tz, s.tz)) : d ? s.wall + d : s.allDay ? s.wall + DAY : s.wall;
    if (end < s.wall) end = s.wall;
    if (s.allDay && end === s.wall) end += DAY;
    const inZone = (p: Prop) => p.value.split(',').map((v) => when({ ...p, value: v })).filter((x) => x !== null).map((x) => toWall(s.allDay ? dayOf(x.wall) : x.allDay ? x.wall + (s.wall - dayOf(s.wall)) : convert(x.wall, x.tz, s.tz)));
    const key = calendar + '|' + (one('UID')?.value ?? one('SUMMARY')?.value + toWall(s.wall)), master = hashId(key);
    const rid = one('RECURRENCE-ID'), orig = rid ? inZone(rid)[0] : undefined;
    let rrule = rid ? null : one('RRULE')?.value.toUpperCase() ?? null;
    if (rrule) rrule = rrule.replace(/UNTIL=([^;]+)/, (_, v) => {
      const u = when({ name: '', params: {}, value: v });
      if (!u) return 'UNTIL=' + v;
      const w = u.allDay ? u.wall + DAY - 1000 : /Z$/.test(v) ? convert(u.wall, zone(), s.tz) : u.wall;
      return 'UNTIL=' + cd(toWall(w)) + 'Z';
    });
    const rem = alarms.filter((p) => p.name === 'TRIGGER' && p.params.RELATED !== 'END').map((p) => dur(p.value)).filter((x) => x !== null).map((x) => Math.round(-x / MIN));
    const geo = one('GEO')?.value.split(/[;,]/).map(Number);
    const txt = (n: string, max: number) => unesc(one(n)?.value ?? '').slice(0, max);
    const conf = ps.filter((p) => /^(CONFERENCE|X-GOOGLE-CONFERENCE|X-MICROSOFT-SKYPETEAMSMEETINGURL)$/.test(p.name)).map((p) => readCall(p.value)).find((x) => x) ?? findCall(txt('LOCATION', 1000), true) ?? findCall(txt('DESCRIPTION', 20000), true);
    return { id: orig ? hashId(master + '|' + orig) : master, calendar_id: calendar, title: txt('SUMMARY', 1000), notes: txt('DESCRIPTION', 20000), video_url: conf?.url.slice(0, 2000) ?? '', links: [...new Set(ps.filter((p) => p.name === 'URL' || (p.name === 'ATTACH' && !p.params.ENCODING)).map((p) => readCall(p.value)?.url ?? ''))].filter((u) => u && u !== conf?.url && u.length <= 2000).slice(0, 10).map((url) => ({ url, title: '', text: '', image: '', icon: '' })), flight: null, icon: ICONS[txt('X-BASIC-CALENDAR-ICON', 30)] || txt('X-BASIC-CALENDAR-ICON', 30) === NO_ICON ? txt('X-BASIC-CALENDAR-ICON', 30) : '', location: txt('LOCATION', 1000), lat: geo?.length === 2 && isFinite(geo[0] + geo[1]) ? geo[0] : null, lng: geo?.length === 2 && isFinite(geo[0] + geo[1]) ? geo[1] : null,
      all_day: s.allDay, start_local: toWall(s.wall), end_local: toWall(end), tz: s.tz, rrule: rrule && rrule.length <= 500 ? rrule : null, exdates: rid ? [] : ps.filter((p) => p.name === 'EXDATE').flatMap(inZone),
      master_id: orig ? master : null, original_start: orig ?? null, cancelled: one('STATUS')?.value.toUpperCase() === 'CANCELLED', reminders: rem.length ? [...new Set(rem)].slice(0, 10) : null, edited_at: '', deleted: false };
  };
  for (const l of lines) {
    const u = l.trim().toUpperCase();
    if (u === 'BEGIN:VEVENT') { cur = []; alarms = []; alarm = false; continue; }
    if (!cur) continue;
    if (u === 'BEGIN:VALARM') { alarm = true; continue; }
    if (u === 'END:VALARM') { alarm = false; continue; }
    if (u === 'END:VEVENT') {
      if (have(/^(.+)@basic-calendar$/.exec(cur.find((p) => p.name === 'UID')?.value ?? '')?.[1] ?? '')) { cur = null; continue; }
      let e: Ev | null = null;
      try { e = build(cur); } catch { /* counted below */ }
      if (e && (!e.cancelled || e.master_id)) events.push(e); else skipped++;
      cur = null; continue;
    }
    const p = prop(l);
    if (p) (alarm ? alarms : cur).push(p);
  }
  // A changed occurrence whose series is missing from the file stands on its own.
  const ids = new Set(events.map((e) => e.id));
  const fixed = events.map((e) => (e.master_id && !ids.has(e.master_id) ? { ...e, master_id: null, original_start: null } : e)).filter((e) => !e.cancelled || e.master_id);
  return { events: [...new Map(fixed.map((e) => [e.id, e])).values()], skipped };
}
