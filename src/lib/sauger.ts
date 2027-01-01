// Copies one person's appointments from the Sauger app into a calendar of their own.
// One way only: the Sauger app has no sign-in, so nothing there knows about this calendar, and nothing is ever written there.
// What it returns could have been entered by anyone. It is only used as short plain text and for dates.
import { t } from './i18n.ts';
import { type Item, newEvent } from './series.ts';
import { store } from './store.ts';
import type { Calendar, Ev, SaugerLink } from './types.ts';
import { DAY, fromYmd, hashId, toMs, toWall, today, ymd } from './util.ts';

const EVERY = 14 * DAY;
/** Days ahead and back in which appointments are looked for. */
const AHEAD = 800;
/** The Sauger app knows no start times, and the place is in Germany. */
const TZ = 'Europe/Berlin';
export interface Hours { start: string; end: string }
export const HOURS: Hours = { start: '09:00', end: '10:00' };
export interface Duty { day: string; title: string; /** Until when it can be done, as the Sauger app says it. */ note: string }
/** Why nothing was taken over. `names` holds the people the Sauger app knows. */
export class SaugerError extends Error { constructor(readonly why: 'address' | 'net' | 'name', readonly names: string[] = []) { super(why); } }

const text = (x: unknown, max: number) => (typeof x === 'string' ? x.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const isDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(fromYmd(s)) && ymd(fromYmd(s)) === s;
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

/** The address as the person typed it, as a folder, or null if it is none. */
export function folder(url: string): string | null {
  try {
    const s = url.trim(), u = new URL(/^[a-z]+:/i.test(s) ? s : 'https://' + s);
    return u.protocol === 'https:' && u.hostname.includes('.') && !u.username ? u.origin + u.pathname.replace(/[^/]*$/, (x) => (x.includes('.') || !x ? '' : x + '/')) : null;
  } catch { return null; }
}
/** Reads the settings file of the Sauger app as text; it is never run. */
export function readConfig(js: string) {
  const val = (k: string) => new RegExp(`^\\s*${k}\\s*:\\s*["']([^"'\\n]*)["']`, 'm').exec(js)?.[1] ?? '';
  const url = val('supabaseUrl').replace(/\/$/, ''), key = val('supabaseKey');
  // Only ever asks a Supabase project, whatever the file says.
  return /^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url) && /^[\w.-]{20,1000}$/.test(key) ? { url, key, weekday: text(val('weekdayWindow'), 30), weekend: text(val('weekendWindow'), 30) } : null;
}
/** The fixed appointments of one person. Plans that are still open and cancelled places do not count. */
export function dutiesOf(months: unknown, name: string, from: string, hours: { weekday: string; weekend: string }): Duty[] {
  const out = new Map<string, Duty>(), to = ymd(fromYmd(from) + AHEAD * DAY);
  for (const m of list(months)) {
    for (const s of list((m as { plan?: { sessions?: unknown } } | null)?.plan?.sessions) as ({ day?: unknown; people?: unknown; cancelled?: unknown } | null)[]) {
      if (!s || !isDay(s.day) || s.day < from || s.day > to) continue;
      const off = list(s.cancelled), people = list(s.people).filter((p) => !off.includes(p)).map((p) => text(p, 40)).filter(Boolean);
      if (!people.includes(name)) continue;
      const with_ = people.filter((p) => p !== name).slice(0, 4).join(' & '), wd = new Date(fromYmd(s.day)).getUTCDay(), h = wd % 6 ? hours.weekday : hours.weekend;
      out.set(s.day, { day: s.day, title: [t('sgTitle'), with_ && t('sgWith', with_)].filter(Boolean).join(' '), note: h && t('sgWindow', h) });
    }
  }
  return [...out.values()];
}
const idOf = (cal: string, day: string) => hashId(`${cal}|sauger|${day}`);
/** What has to change so that the calendar shows these appointments. Only touches events made here, from `from` on; notes, reminders, icon and attachments stay.
 *  A time someone changed on the same day stays too, unless `retime` asks for the given hours everywhere. */
export function mirror(events: ReadonlyMap<string, Ev>, cal: string, duties: Duty[], from: string, hours: Hours = HOURS, retime = false): Item[] {
  const out: Item[] = [], keep = new Set<string>();
  for (const d of duties) {
    const id = idOf(cal, d.day), old = events.get(id), day = fromYmd(d.day), start = toMs(`${d.day}T${hours.start}:00`), end = toMs(`${d.day}T${hours.end}:00`);
    const keepTime = old && !old.deleted && !old.all_day && !retime && Math.floor(toMs(old.start_local) / DAY) * DAY === day;
    const due = { title: d.title, deleted: false, ...(keepTime ? {} : { all_day: false, tz: TZ, start_local: toWall(start), end_local: toWall(end) }), ...(old?.all_day && !old.notes ? { notes: d.note } : {}) };
    keep.add(id);
    if (!old) out.push({ table: 'events', after: { ...newEvent({ calendar_id: cal, title: d.title, notes: d.note, start, end }), tz: TZ, id, icon: 'edelweiss' } });
    else if (old.deleted || old.title !== due.title || !keepTime && (old.all_day || old.tz !== TZ || toMs(old.start_local) !== start || toMs(old.end_local) !== end)) out.push({ table: 'events', after: { ...old, ...due } });
  }
  for (let i = 0, d = fromYmd(from); i <= AHEAD * 2; i++, d += DAY) {
    const e = events.get(idOf(cal, ymd(d)));
    if (e && !e.deleted && !keep.has(e.id)) out.push({ table: 'events', after: { ...e, deleted: true } });
  }
  return out;
}

async function get(url: string, headers?: Record<string, string>): Promise<string> {
  let r: Response;
  try { r = await fetch(url, { headers, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: AbortSignal.timeout(20000) }); } catch { throw new SaugerError('net'); }
  if (!r.ok) throw new SaugerError(r.status === 404 ? 'address' : 'net');
  const s = await r.text().catch(() => { throw new SaugerError('net'); });
  if (s.length > 2e6) throw new SaugerError('net');
  return s;
}
async function ask(url: string, name: string, from: string): Promise<{ name: string; duties: Duty[] }> {
  const at = folder(url);
  if (!at) throw new SaugerError('address');
  const c = readConfig(await get(at + 'config.js'));
  if (!c) throw new SaugerError('address');
  const rows = async (q: string): Promise<unknown[]> => { try { const x = JSON.parse(await get(`${c.url}/rest/v1/${q}`, { apikey: c.key })); if (Array.isArray(x)) return x; } catch (e) { if (e instanceof SaugerError) throw e; } throw new SaugerError('net'); };
  const [members, months] = await Promise.all([rows('members?select=name&order=sort&limit=100'), rows(`months?select=plan&plan=not.is.null&month=gte.${from.slice(0, 7)}&order=month&limit=30`)]);
  const names = members.map((m) => text((m as { name?: unknown } | null)?.name, 40)).filter(Boolean), same = (a: string) => a.toLowerCase() === name.trim().toLowerCase();
  // Without this check an empty answer would look like "no appointments" and clear the calendar.
  const found = names.find((n) => n === name.trim()) ?? names.find(same);
  if (!found) throw new SaugerError('name', names);
  return { name: found, duties: dutiesOf(months, found, from, c) };
}

/** The calendar that holds the appointments. */
export const saugerCal = () => hashId(store.user + '|sauger');
let tried = 0, running: Promise<void> | null = null;
/** The link in use. Deleting its calendar ends it. */
export function saugerLink(): SaugerLink | null {
  const s = store.settings.sauger, c = store.calendars.get(saugerCal());
  return s && c && !c.deleted ? s : null;
}
/** Starts or changes the link and takes the appointments over at once. Gives back how many there are. */
export async function connectSauger(url: string, name: string, hours: Hours): Promise<number> {
  const before = saugerLink(), from = ymd(today()), user = store.user, r = await ask(url, name, from), id = saugerCal(), cal: Calendar = store.calendars.get(id) ?? store.newCalendar(t('sgCal'), 'teal', id);
  if (store.user !== user) throw new SaugerError('net');
  // Appointments of someone else, also past ones, leave with their name.
  const old = before?.name === r.name ? [] : mirror(store.events, id, [], ymd(today() - AHEAD * DAY)).filter((i) => i.table === 'events' && !r.duties.some((d) => idOf(id, d.day) === i.after.id));
  await store.commit([...(!store.calendars.has(id) || cal.deleted ? [{ table: 'calendars' as const, after: { ...cal, deleted: false } }] : []), ...old, ...mirror(store.events, id, r.duties, from, hours, hours.start !== before?.start || hours.end !== before?.end).filter((i) => !old.some((o) => o.after.id === i.after.id))]);
  await store.setSettings({ sauger: { url: folder(url)!, name: r.name, at: new Date().toISOString(), ...hours } });
  return r.duties.length;
}
/** Ends the link. The calendar and its events stay. */
export const disconnectSauger = () => store.setSettings({ sauger: null });

/** Takes the appointments over again. */
export function pullSauger(): Promise<void> {
  running ??= (async () => {
    const s = saugerLink();
    if (!s) return;
    tried = Date.now();
    const user = store.user, from = ymd(today()), r = await ask(s.url, s.name, from), now = saugerLink();
    // The person may have changed or ended the link, or signed out, in the meantime.
    if (!now || store.user !== user || now.url !== s.url || now.name !== s.name) return;
    const hours = { start: now.start ?? HOURS.start, end: now.end ?? HOURS.end };
    if (hours.start !== (s.start ?? HOURS.start) || hours.end !== (s.end ?? HOURS.end)) return;
    await store.commit(mirror(store.events, saugerCal(), r.duties, from, hours));
    await store.setSettings({ sauger: { ...now, ...hours, at: new Date().toISOString() } });
  })().finally(() => { running = null; });
  return running;
}
/** Every two weeks. After a failure it waits an hour before it tries again. */
export async function pullSaugerIfDue() {
  const s = saugerLink(), age = s ? Date.now() - Date.parse(s.at) : 0;
  // A link from before there were times is due at once, so that its all-day appointments get one.
  if (!s || (s.start && age >= 0 && age < EVERY) || Date.now() - tried < 36e5 || !navigator.onLine) return;
  await pullSauger().catch((e) => console.warn('sauger', e));
}
