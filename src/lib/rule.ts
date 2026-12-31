import { f, t } from './i18n.ts';
import { DAY, fromYmd, month1, wd, ymd } from './util.ts';

export type Freq = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
export interface Rule { freq: Freq; interval: number; byday: number[]; nth: number | null; until: string | null; count: number | null }
export const WD = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

/** Reads the rules this app can edit; anything else gives null and is kept untouched. */
export function parseRule(s: string): Rule | null {
  const p = Object.fromEntries(s.replace(/^RRULE:/, '').split(';').map((x) => x.split('=')));
  const r: Rule = { freq: p.FREQ, interval: +(p.INTERVAL ?? 1), byday: [], nth: null, until: null, count: p.COUNT ? +p.COUNT : null };
  if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(r.freq) || !(r.interval > 0)) return null;
  if (p.UNTIL) r.until = `${p.UNTIL.slice(0, 4)}-${p.UNTIL.slice(4, 6)}-${p.UNTIL.slice(6, 8)}`;
  for (const k of Object.keys(p)) if (k && !['FREQ', 'INTERVAL', 'UNTIL', 'COUNT', 'WKST', 'BYDAY'].includes(k)) return null;
  if (p.WKST && p.WKST !== 'MO' && r.freq === 'WEEKLY' && r.interval > 1) return null;
  if (p.BYDAY) {
    const d = p.BYDAY.split(',') as string[];
    if (r.freq === 'WEEKLY' && d.every((x) => WD.includes(x))) r.byday = d.map((x) => WD.indexOf(x)).sort();
    else if (r.freq === 'MONTHLY' && d.length === 1 && /^(-1|[1-4])[A-Z]{2}$/.test(d[0])) { r.byday = [WD.indexOf(d[0].slice(-2))]; r.nth = +d[0].slice(0, -2); }
    else return null;
  }
  return r;
}
export function ruleText(r: Rule): string {
  let s = `FREQ=${r.freq}` + (r.interval > 1 ? `;INTERVAL=${r.interval}` : '');
  if (r.freq === 'WEEKLY' && r.byday.length) s += ';BYDAY=' + [...r.byday].sort().map((d) => WD[d]).join(',');
  if (r.freq === 'MONTHLY' && r.nth) s += `;BYDAY=${r.nth}${WD[r.byday[0]]}`;
  if (r.count) s += `;COUNT=${r.count}`;
  else if (r.until) s += `;UNTIL=${r.until.replace(/-/g, '')}T235959Z`;
  return s;
}
export function nthOf(day: number): number { const n = Math.ceil(new Date(day).getUTCDate() / 7); return n > 4 ? -1 : n; }
export const isLast = (day: number) => month1(day) !== month1(day + 7 * DAY);

/** Moves the weekdays of a rule along when its start moves to another day. */
export function shiftRule(s: string, from: number, to: number): string {
  const r = parseRule(s);
  if (!r || ymd(from) === ymd(to)) return s;
  const delta = wd(to) - wd(from);
  if (r.freq === 'WEEKLY') r.byday = r.byday.map((d) => (d + delta + 7) % 7);
  if (r.nth) { r.byday = [wd(to)]; r.nth = r.nth === -1 && isLast(to) ? -1 : nthOf(to); }
  if (r.until && fromYmd(r.until) < to) r.until = ymd(to);
  return ruleText(r);
}
/** The first day must be one the rule produces, otherwise the event would vanish from its own date. */
export function fitRule(s: string, start: number): string {
  const r = parseRule(s);
  if (!r) return s;
  if (r.freq === 'WEEKLY' && r.byday.length && !r.byday.includes(wd(start))) r.byday.push(wd(start));
  if (r.nth && (r.byday[0] !== wd(start) || !(r.nth === nthOf(start) || (r.nth === -1 && isLast(start))))) { r.byday = [wd(start)]; r.nth = nthOf(start); }
  if (r.until && fromYmd(r.until) < start - DAY) r.until = ymd(start);
  return ruleText(r);
}
export function describe(s: string): string {
  const r = parseRule(s);
  if (!r) return t('rCustom');
  const unit = { DAILY: 'uDaily', WEEKLY: 'uWeekly', MONTHLY: 'uMonthly', YEARLY: 'uYearly' } as const, one = { DAILY: 'rDaily', WEEKLY: 'rWeekly', MONTHLY: 'rMonthly', YEARLY: 'rYearly' } as const;
  let o = r.interval === 1 ? t(one[r.freq]) : `${t('every')} ${r.interval} ${t(unit[r.freq])}`;
  const day = (d: number, long = false) => f(Date.UTC(2024, 0, 1 + d), { weekday: long ? 'long' : 'short' }).replace('.', '');
  if (r.freq === 'WEEKLY' && r.byday.length) o += ' · ' + r.byday.map((d) => day(d)).join(', ');
  if (r.nth) o += ' ' + t('onNth', t(r.nth === -1 ? 'nthL' : (`nth${r.nth}` as 'nth1')), day(r.byday[0], true));
  if (r.until) o += ` · ${t('rEnd')} ${f(fromYmd(r.until), { day: 'numeric', month: 'short', year: 'numeric' })}`;
  if (r.count) o += ` · ${r.count} ${t('times')}`;
  return o;
}
