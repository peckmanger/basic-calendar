import { fDay, t } from '../lib/i18n.ts';
import { deleteEvent, editEvent, type Item, type Patch, pasteEvent, type Scope } from '../lib/series.ts';
import { type Change, store } from '../lib/store.ts';
import type { Source } from '../lib/importer.ts';
import type { Port } from '../lib/flights.ts';
import { tripItems } from '../lib/trips.ts';
import type { Calendar, CalSet, Occ } from '../lib/types.ts';
import { dayOf, fromYmd, HOUR, now, today, ymd } from '../lib/util.ts';
import { holidays } from '../lib/holidays.ts';

export type View = 'year' | 'month' | 'week' | 'd3' | 'd2' | 'day';
export const SPAN: Record<string, number> = { week: 7, d3: 3, d2: 2, day: 1 };
export interface Draft { start: number; end: number; allDay: boolean; rrule?: string }
export type Panel =
  | { k: 'details'; occ: Occ } | { k: 'share'; occ: Occ } | { k: 'editor'; occ: Occ | null; draft?: Draft } | { k: 'scope'; title: string; run: (s: Scope) => void }
  | { k: 'calendar'; cal: Calendar | null } | { k: 'set'; set: CalSet | null } | { k: 'settings' } | { k: 'sauger' } | { k: 'import'; sources: Source[] } | { k: 'search' } | { k: 'series' } | { k: 'zones' } | { k: 'zonepick'; title: string; pick: (tz: string) => void } | { k: 'holidays' } | { k: 'flight'; occ: Occ | null; back?: { from: Port; to: Port; day: number; cal: string } };
export interface Snack { id: number; text: string; undo?: Change[]; action?: { label: string; run: () => void } }

const saved = localStorage.getItem('basic-calendar:view') as View | null;
/** Pixels per hour on phones: the smallest is the standard, two fingers make it larger. */
export const HOUR_MIN = 42, HOUR_MAX = 58;
export const hourSize = (n: number) => Math.max(HOUR_MIN, Math.min(HOUR_MAX, n || HOUR_MIN));
export const ui = {
  view: (saved ?? 'month') as View, date: today(), /** Counts up when a button asks to go to the date, also if it stays the same. */ jump: 0, panels: [] as Panel[], drawer: false, side: true, hour: hourSize(Number(localStorage.getItem('basic-calendar:hour'))), snack: null as Snack | null, clip: null as Occ | null,
};
let subs = new Set<() => void>(), timer = 0, n = 0;
export const onUi = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function set(p: Partial<typeof ui>) {
  Object.assign(ui, p);
  if (p.view) localStorage.setItem('basic-calendar:view', p.view);
  // Open windows about an event keep the zone they were opened in, so that no time is read in one zone and saved in another.
  if (p.panels) store.holdZone(p.panels.some((x) => x.k === 'editor' || x.k === 'details' || x.k === 'share' || x.k === 'scope' || x.k === 'flight'));
  for (const f of subs) f();
}
export const push = (p: Panel) => set({ panels: [...ui.panels, p], snack: null });
export const pop = () => set({ panels: ui.panels.slice(0, -1) });
export const replace = (p: Panel) => set({ panels: [...ui.panels.slice(0, -1), p] });
export const closeAll = () => set({ panels: [] });
/** Closes everything after a change, but goes back to the list of recurring events if the change began there. */
export const finish = () => set({ panels: ui.panels.filter((p) => p.k === 'series').slice(0, 1) });
/** A new event that repeats weekly until something else is chosen. Without a weekday in the rule it follows the date. */
export const newSeries = () => { const at = Math.ceil(now() / HOUR) * HOUR, start = today() + (at - dayOf(at)); push({ k: 'editor', occ: null, draft: { start, end: start + HOUR, allDay: false, rrule: 'FREQ=WEEKLY' } }); };

export function snack(text: string, undo?: Change[], action?: Snack['action']) {
  clearTimeout(timer);
  set({ snack: { id: ++n, text, undo, action } });
  if (!action) timer = window.setTimeout(() => set({ snack: null }), undo ? 9000 : 4500);
}
export async function undo() {
  const c = ui.snack?.undo;
  if (!c) return;
  set({ snack: null });
  await store.revert(c);
  snack(t('undone'));
}
/** Adds what a change to a flight means for its trip. A person's own calendars count together, each shared one by itself. */
export const withTrips = (items: Item[]): Item[] => [...items, ...tripItems(store.events, items, store.home, (id) => { const c = store.calendars.get(id); return !c || !store.canEdit(id) ? null : store.shared(c) ? id : 'own'; })];
export async function run(items: Item[], text: string) { snack(text, await store.commit(withTrips(items))); }

/** Asks which part of a series is meant, or goes ahead at once for a single event. */
export function withScope(occ: Occ, title: string, fn: (s: Scope) => void) {
  if (!occ.masterId) return fn('all');
  push({ k: 'scope', title, run: (s) => { pop(); fn(s); } });
}
export function moveOcc(occ: Occ, p: Patch) {
  withScope(occ, t('scopeEdit'), (s) => void run(editEvent(store, occ, p, s), t('moved', fDay(p.start!) + (occ.allDay ? '' : ', ' + new Date(p.start!).toISOString().slice(11, 16)))));
}
export function removeOcc(occ: Occ) { withScope(occ, t('scopeDel'), (s) => { finish(); void run(deleteEvent(store, occ, s), t('deleted')); }); }
export function paste(day: number) {
  if (!ui.clip) return;
  const c = ui.clip.ev.calendar_id, cal = store.canEdit(c) ? c : store.newCal;
  if (cal) void run(pasteEvent(store, ui.clip, day, cal), t('pasted', fDay(day)));
}
/** A second event just like this one, at the same time. */
export function duplicate(occ: Occ) {
  const c = occ.ev.calendar_id, cal = store.canEdit(c) ? c : store.newCal;
  if (cal) void run(pasteEvent(store, occ, occ.start, cal), t('duplicated'));
}
/** Tapping an empty spot: paste there if something was copied, otherwise start a new event. */
export function tapSlot(d: Draft) { if (ui.clip) paste(d.start); else push({ k: 'editor', occ: null, draft: d }); }

export function holidayOn(day: number): string | null {
  const s = store.settings;
  if (!s.holidays) return null;
  const h = holidays(new Date(day).getUTCFullYear(), s.state).filter((x) => x.day === day);
  return h.length ? h.map((x) => x[s.lang]).join(', ') : null;
}
/** The colour, plus a mark for events from other people's calendars. */
export function colorOf(occ: Occ): string { const c = store.calendars.get(occ.ev.calendar_id); return 'c-' + (c ? store.color(c) + (store.shared(c) ? ' shared' : '') : 'blue'); }
export const holColor = () => 'c-' + store.settings.holidayColor;
/** For the number of a holiday: takes the chosen colour, if there is one. */
export const holText = () => (store.settings.holidayColor === 'hol' ? ' hol' : ' hol hc ' + holColor());

/** The name of a holiday that the month view shows only as a flag beside the number. */
export const flagOn = (day: number) => (store.settings.holidayFlag ? holidayOn(day) : null);
/** What a day of the month view gets for its holiday. */
export const holCell = (day: number) => (flagOn(day) ? ' hol hc flagged ' + holColor() : holidayOn(day) ? holText() : '');

export function openFromLink(id?: string | null, date?: string | null) {
  if (date && /^\d{4}-\d\d-\d\d$/.test(date)) set({ date: fromYmd(date), view: 'day', panels: [] });
  if (!id || !date) return;
  const d = fromYmd(date), o = store.occurrences(d, d + 864e5, true).find((x) => x.ev.id === id && ymd(x.start) === date);
  if (o) set({ panels: [{ k: 'details', occ: o }] });
}
