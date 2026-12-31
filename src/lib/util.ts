import { DAY, toMs, toWall, utcToWall } from '../../supabase/functions/_shared/recurrence.ts';
export { DAY, MIN, toMs, toWall } from '../../supabase/functions/_shared/recurrence.ts';
export const HOUR = 36e5;
export const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin';
let shown = deviceZone();
/** The time zone everything is shown and entered in. */
export const zone = () => shown;
export const setZone = (tz: string) => { shown = tz; };
export const now = () => utcToWall(Date.now(), shown);
export const dayOf = (ms: number) => Math.floor(ms / DAY) * DAY;
export const today = () => dayOf(now());
export const ymd = (ms: number) => toWall(ms).slice(0, 10);
export const hm = (ms: number) => toWall(ms).slice(11, 16);
export const fromYmd = (s: string) => toMs(s + 'T00:00:00');
/** Monday = 0 */
export const wd = (ms: number) => (new Date(ms).getUTCDay() + 6) % 7;
export const monday = (ms: number) => dayOf(ms) - wd(ms) * DAY;
export const month1 = (ms: number, add = 0) => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + add, 1); };
export const addMonths = (ms: number, n: number) => { const d = new Date(ms), t = new Date(month1(ms, n + 1) - DAY); return Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), Math.min(d.getUTCDate(), t.getUTCDate())); };
export function weekNo(ms: number) { const th = monday(ms) + 3 * DAY; return 1 + Math.floor((th - Date.UTC(new Date(th).getUTCFullYear(), 0, 1)) / DAY / 7); }
export const uid = (): string => crypto.randomUUID();

/** The same text always gives the same id, so two devices making the same record end up with one. */
export function hashId(s: string): string {
  let a = 1779033703, b = 3144134277, c = 1013904242, d = 2773480762;
  for (let i = 0; i < s.length; i++) {
    const k = s.charCodeAt(i);
    a = b ^ Math.imul(a ^ k, 597399067); b = c ^ Math.imul(b ^ k, 2869860233);
    c = d ^ Math.imul(c ^ k, 951274213); d = a ^ Math.imul(d ^ k, 2716044179);
  }
  a = Math.imul(c ^ (a >>> 18), 597399067); b = Math.imul(d ^ (b >>> 22), 2869860233);
  c = Math.imul(a ^ (c >>> 17), 951274213); d = Math.imul(b ^ (d >>> 19), 2716044179);
  a ^= b ^ c ^ d; b ^= a; c ^= a; d ^= a;
  const h = [a, b, c, d].map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20)}`;
}
export const fold = (s: string) => s.toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
