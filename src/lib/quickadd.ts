import { DAY, dayOf, fold, HOUR, MIN, wd } from './util.ts';
import { WD } from './rule.ts';

export interface Quick { title: string; start: number; end: number; allDay: boolean; rrule: string | null; location: string }

const DAYS = [['montag', 'mo', 'monday', 'mon'], ['dienstag', 'di', 'tuesday', 'tue', 'tues'], ['mittwoch', 'mi', 'wednesday', 'wed'], ['donnerstag', 'do', 'thursday', 'thu', 'thurs'], ['freitag', 'fr', 'friday', 'fri'], ['samstag', 'sonnabend', 'sa', 'saturday', 'sat'], ['sonntag', 'so', 'sunday', 'sun']];
const MONTHS = [['januar', 'jan', 'january'], ['februar', 'feb', 'february'], ['marz', 'mar', 'march', 'mrz'], ['april', 'apr'], ['mai', 'may'], ['juni', 'jun', 'june'], ['juli', 'jul', 'july'], ['august', 'aug'], ['september', 'sep', 'sept'], ['oktober', 'okt', 'october', 'oct'], ['november', 'nov'], ['dezember', 'dez', 'december', 'dec']];
// Two-letter day names are also ordinary words ("so", "do"), so they only count with a dot or before a time or date.
const long = (g: string[][]) => g.flat().filter((x) => x.length > 2).sort((a, b) => b.length - a.length).join('|');
const idx = (g: string[][], w: string) => g.findIndex((x) => x.includes(w));
const D = long(DAYS), M = long(MONTHS);

/** Reads "Zahnarzt Freitag 15 Uhr" or "Dentist Friday 3pm". Gives null when there is no date or time in it. */
export function quickAdd(input: string, now: number, base = dayOf(now)): Quick | null {
  // The folded copy keeps its length, so positions match the original text.
  let s = [...input].map((c) => { const x = c === 'ß' ? 's' : fold(c); return x.length === c.length ? x : c; }).join('');
  let raw = input;
  const today = dayOf(now);
  let day: number | null = null, from: number | null = null, to: number | null = null, len: number | null = null, rrule: string | null = null, location = '';
  const take = (re: RegExp, fn: (m: RegExpExecArray) => boolean | void) => {
    const m = re.exec(s);
    if (!m || fn(m) === false) return false;
    s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length);
    raw = raw.slice(0, m.index) + ' ' + raw.slice(m.index + m[0].length);
    return true;
  };
  const next = (d: number, extra = 0) => today + ((d - wd(today) + 7) % 7) * DAY + extra;
  const B = '(?<![\\p{L}\\d])', E = "(?![\\p{L}\\d’']|-\\p{L})";
  const re = (x: string) => new RegExp(B + x + E, 'u');

  const at = /\s@\s*(.+)$/.exec(raw);
  if (at) { location = at[1].trim(); raw = raw.slice(0, at.index); s = s.slice(0, at.index); }

  // Repeats
  take(re(`(?:jeden|jede|every)\\s+(${D})s?`), (m) => { const d = idx(DAYS, m[1]); rrule = `FREQ=WEEKLY;BYDAY=${WD[d]}`; day = next(d); })
    || take(re(`(${DAYS.map((x) => x[0]).join('|')}|${DAYS.map((x) => x.find((y) => y.endsWith('day'))).join('|')})s`), (m) => { const d = idx(DAYS, m[1]); rrule = `FREQ=WEEKLY;BYDAY=${WD[d]}`; day = next(d); })
    || take(re('(?:taglich|jeden tag|every day|daily)'), () => { rrule = 'FREQ=DAILY'; day = today; })
    || take(re('(?:wochentlich|jede woche|every week|weekly)'), () => { rrule = 'FREQ=WEEKLY'; })
    || take(re('(?:monatlich|jeden monat|every month|monthly)'), () => { rrule = 'FREQ=MONTHLY'; })
    || take(re('(?:jahrlich|jedes jahr|every year|yearly)'), () => { rrule = 'FREQ=YEARLY'; });

  // Dates
  const date = (d: number, m: number, y?: string) => {
    if (m < 0 || m > 11 || d < 1 || d > 31) return false;
    let yy = y ? +y : new Date(today).getUTCFullYear();
    if (yy < 100) yy += 2000;
    let v = Date.UTC(yy, m, d);
    if (new Date(v).getUTCDate() !== d) return false;
    if (!y && v < today) v = Date.UTC(yy + 1, m, d);
    day = v;
    return true;
  };
  const pre = '(?:(?:am|on|den)\\s+)?', wday = `(?:(?:${D}|mo|di|mi|do|fr|sa|so)\\.?,?\\s+)?`;
  take(new RegExp(`${B}${pre}${wday}(\\d{1,2})\\.\\s?(\\d{1,2})\\.(\\d{4}|\\d{2}(?!\\d|:))?`, 'u'), (m) => date(+m[1], +m[2] - 1, m[3]))
    || take(re('(\\d{4})-(\\d{2})-(\\d{2})'), (m) => date(+m[3], +m[2] - 1, m[1]))
    || take(re(`${pre}${wday}(\\d{1,2})(?:\\.|st|nd|rd|th)?\\s+(?:of\\s+)?(${M})\\.?(?:\\s+(\\d{4}))?`), (m) => date(+m[1], idx(MONTHS, m[2]), m[3]))
    || take(re(`${pre}${wday}(${M})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?`), (m) => date(+m[2], idx(MONTHS, m[1]), m[3]))
    || take(re('(?:ubermorgen|day after tomorrow)'), () => { day = today + 2 * DAY; })
    || take(re('heute abend|tonight'), () => { day = today; from ??= 19 * 60; })
    || take(re('morgen fruh|tomorrow morning'), () => { day = today + DAY; from ??= 8 * 60; })
    || take(re('(?:heute|today)'), () => { day = today; })
    || take(re('(?:morgen|tomorrow)'), () => { day = today + DAY; })
    || take(re('in\\s+(\\d{1,3})\\s+(tag(?:en)?|days?|wochen?|weeks?)'), (m) => { day = today + +m[1] * (/^(t|d)/.test(m[2]) ? 1 : 7) * DAY; })
    || take(re(`(?:(?:nachste[nr]?|kommende[nr]?|next)\\s+)(woche|week)\\s+(${D})`), (m) => { day = today - wd(today) * DAY + (7 + idx(DAYS, m[2])) * DAY; })
    || take(re(`(?:am\\s+|on\\s+|this\\s+|diesen\\s+)?(nachste[nr]?\\s+|kommende[nr]?\\s+|next\\s+)?(${D})`), (m) => { const d = idx(DAYS, m[2]); day = next(d); if (m[1] && day === today) day += 7 * DAY; })
    || take(new RegExp(`${B}(mo|di|mi|do|fr|sa|so)(?:\\.|(?=\\s+(?:um\\s+|ab\\s+)?\\d))`, 'u'), (m) => { day = next(idx(DAYS, m[1])); });

  // Length
  take(re('(?:fur\\s+|for\\s+)?(\\d{1,3}(?:[.,]\\d)?)\\s*(stunden?|std\\.?|hours?|hrs?|minuten?|min\\.?|minutes?|mins?)'), (m) => { len = Math.round(+m[1].replace(',', '.') * (/^m/.test(m[2]) ? 1 : 60)); });

  // Times
  const clock = (h: string, m = '0', ap?: string) => { let x = +h; if (ap) x = (x % 12) + (ap[0] === 'p' ? 12 : 0); return x > 24 || +m > 59 ? null : x * 60 + +m; };
  const T = '(\\d{1,2})(?:[:.](\\d{2}))?', AP = '\\s*([ap])\\.?m\\.?';
  const range = (m: RegExpExecArray, ap1?: string, ap2?: string) => { const a = clock(m[1], m[2], ap1), b = clock(m[3], m[4], ap2); if (a === null || b === null) return false; from = a; to = b; return true; };
  take(re(`(?:from\\s+)?${T}(?:${AP})?\\s*(?:-|–|to|until)\\s*(\\d{1,2})(?::(\\d{2}))?${AP}`), (m) => { const a = clock(m[1], m[2], m[3] ?? m[6]), b = clock(m[4], m[5], m[6]); if (a === null || b === null) return false; from = a > b && !m[3] ? a - 720 : a; to = b; return true; })
    || take(re(`(?:von\\s+|from\\s+|um\\s+)?${T}(?:\\s*uhr)?\\s*(?:-|–|bis|to|until)\\s*${T}\\s*uhr`), (m) => range(m))
    || take(re(`(?:von|from)\\s+${T}\\s*(?:-|–|bis|to|until)\\s*${T}`), (m) => range(m))
    || take(re('(\\d{1,2})[:.](\\d{2})\\s*(?:-|–|bis|to)\\s*(\\d{1,2})[:.](\\d{2})'), (m) => range(m))
    || take(re('(?:um\\s+)?halb\\s+(\\d{1,2})(?:\\s*uhr)?'), (m) => { const h = +m[1]; if (h > 12) return false; from = (h < 8 ? h + 12 : h) * 60 - 30; })
    || take(re(`(?:at\\s+)?${T}${AP}`), (m) => { const a = clock(m[1], m[2], m[3]); if (a === null) return false; from = a; })
    || take(re('(?:um\\s+|ab\\s+|gegen\\s+)?(\\d{1,2})(?:[:.](\\d{2}))?\\s*uhr(?:\\s*(\\d{2}))?'), (m) => { const a = clock(m[1], m[2] ?? m[3]); if (a === null) return false; from = a; })
    || take(re('(?:um\\s+|at\\s+|ab\\s+)?(\\d{1,2}):(\\d{2})'), (m) => { const a = clock(m[1], m[2]); if (a === null) return false; from = a; })
    || take(re('(?:um|at|ab|gegen)\\s+(\\d{1,2})'), (m) => { const a = clock(m[1]); if (a === null) return false; from = a; })
    || take(re('(?:mittags|noon)'), () => { from = 720; });

  if (day === null && from === null && !rrule) return null;
  const d: number = day ?? base;
  const title = raw.replace(/\s+/g, ' ').replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, '').replace(/\s+(?:um|am|at|on|ab|von|from)$/i, '').trim();
  if (from === null) return { title, start: d, end: d + DAY, allDay: true, rrule, location };
  const start = d + from * MIN;
  let end = to !== null ? d + to * MIN : start + (len ?? 60) * MIN;
  if (end <= start) end = to !== null ? end + DAY : start + HOUR;
  return { title, start, end, allDay: false, rrule, location };
}
