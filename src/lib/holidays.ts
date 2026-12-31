import { DAY } from './util.ts';

export const STATES: Record<string, string> = { BW: 'Baden-Württemberg', BY: 'Bayern', BE: 'Berlin', BB: 'Brandenburg', HB: 'Bremen', HH: 'Hamburg', HE: 'Hessen', MV: 'Mecklenburg-Vorpommern', NI: 'Niedersachsen', NW: 'Nordrhein-Westfalen', RP: 'Rheinland-Pfalz', SL: 'Saarland', SN: 'Sachsen', ST: 'Sachsen-Anhalt', SH: 'Schleswig-Holstein', TH: 'Thüringen' };
export interface Holiday { day: number; de: string; en: string }

export function easter(y: number): number {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return Date.UTC(y, Math.floor(n / 31) - 1, (n % 31) + 1);
}

const memo = new Map<string, Holiday[]>();
export function holidays(y: number, st: string): Holiday[] {
  const k = y + st;
  const hit = memo.get(k);
  if (hit) return hit;
  const e = easter(y), out: Holiday[] = [];
  const at = (day: number, de: string, en: string, only?: string) => { if (!only || (st && only.split(' ').includes(st))) out.push({ day, de, en }); };
  const d = (m: number, x: number) => Date.UTC(y, m - 1, x);
  at(d(1, 1), 'Neujahr', 'New Year’s Day');
  at(d(1, 6), 'Heilige Drei Könige', 'Epiphany', 'BW BY ST');
  at(d(3, 8), 'Internationaler Frauentag', 'International Women’s Day', y >= 2023 ? 'BE MV' : 'BE');
  at(e - 2 * DAY, 'Karfreitag', 'Good Friday');
  at(e, 'Ostersonntag', 'Easter Sunday', 'BB');
  at(e + DAY, 'Ostermontag', 'Easter Monday');
  at(d(5, 1), 'Tag der Arbeit', 'Labour Day');
  if (y === 2025) at(d(5, 8), 'Tag der Befreiung', 'Liberation Day', 'BE');
  at(e + 39 * DAY, 'Christi Himmelfahrt', 'Ascension Day');
  at(e + 49 * DAY, 'Pfingstsonntag', 'Whit Sunday', 'BB');
  at(e + 50 * DAY, 'Pfingstmontag', 'Whit Monday');
  at(e + 60 * DAY, 'Fronleichnam', 'Corpus Christi', 'BW BY HE NW RP SL');
  if (y === 2028) at(d(6, 17), '75. Jahrestag des Volksaufstandes', '75th anniversary of the 1953 uprising', 'BE');
  at(d(8, 15), 'Mariä Himmelfahrt', 'Assumption Day', 'BY SL');
  at(d(9, 20), 'Weltkindertag', 'World Children’s Day', 'TH');
  at(d(10, 3), 'Tag der Deutschen Einheit', 'German Unity Day');
  at(d(10, 31), 'Reformationstag', 'Reformation Day', y === 2017 ? undefined : 'BB HB HH MV NI SN ST SH TH');
  at(d(11, 1), 'Allerheiligen', 'All Saints’ Day', 'BW BY NW RP SL');
  const n23 = d(11, 23), back = (new Date(n23).getUTCDay() + 4) % 7 || 7; // the Wednesday before 23 November
  at(n23 - back * DAY, 'Buß- und Bettag', 'Day of Repentance and Prayer', 'SN');
  at(d(12, 25), '1. Weihnachtstag', 'Christmas Day');
  at(d(12, 26), '2. Weihnachtstag', 'Boxing Day');
  memo.set(k, out);
  return out;
}
