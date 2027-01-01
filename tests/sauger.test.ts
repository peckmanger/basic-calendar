import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLang } from '../src/lib/i18n.ts';
import type { Ev } from '../src/lib/types.ts';

// The store opens a channel between tabs and asks whether the device is online.
vi.stubGlobal('navigator', { onLine: true });
const { dutiesOf, folder, mirror, readConfig } = await import('../src/lib/sauger.ts');
const C = '11111111-1111-4111-8111-111111111111', hours = { weekday: 'bis 15 Uhr', weekend: 'bis 10 Uhr' };
const plan = (...sessions: unknown[]) => [{ plan: { sessions } }];
const key = 'sb_publishable_abcdefghijklmnop';
const config = (url: string) => `window.APP_CONFIG = {\n  // supabaseUrl: "https://old"\n  supabaseUrl: "${url}",\n  supabaseKey: "${key}",\n  weekdayWindow: "bis 15 Uhr", // Mo-Fr\n  weekendWindow: "bis 10 Uhr",\n};`;
afterEach(() => setLang('de'));

describe('Sauger app', () => {
  it('reads the address and the settings file', () => {
    expect(['example.org/app', 'https://example.org/app/', 'https://example.org/app/index.html#x', ' https://example.org '].map(folder)).toEqual(['https://example.org/app/', 'https://example.org/app/', 'https://example.org/app/', 'https://example.org/']);
    expect(['http://example.org', 'javascript:alert(1)', 'abc', 'https://a:b@example.org/'].map(folder)).toEqual([null, null, null, null]);
    expect(readConfig(config('https://abcdefghijklmnopqrst.supabase.co'))).toEqual({ url: 'https://abcdefghijklmnopqrst.supabase.co', key, ...hours });
    expect(readConfig(config('https://evil.example/abcdefghijklmnopqrst.supabase.co'))).toBeNull();
    expect(readConfig('<html>')).toBeNull();
  });
  it('takes only fixed appointments of this person that are not cancelled', () => {
    const d = dutiesOf([...plan(
      { day: '2027-01-04', people: ['Anna', 'Ben'], cancelled: [] }, { day: '2027-01-09', people: ['Ben', 'Anna', 'Cleo'], cancelled: ['Ben'] },
      { day: '2027-01-12', people: ['Anna', 'Ben'], cancelled: ['Anna'] }, { day: '2027-01-13', people: ['Annabel', 'Ben'] }, { day: '2026-12-30', people: ['Anna'] }), { plan: null }], 'Anna', '2027-01-01', hours);
    expect(d).toEqual([{ day: '2027-01-04', title: 'Saugen mit Ben', note: 'Möglich bis 15 Uhr' }, { day: '2027-01-09', title: 'Saugen mit Cleo', note: 'Möglich bis 10 Uhr' }]);
  });
  it('survives nonsense', () => {
    const long = 'x'.repeat(5000);
    const d = dutiesOf([null, 5, { plan: { sessions: 'a' } }, ...plan(null, { day: '2027-02-31', people: ['A'] }, { day: 7, people: ['A'] }, { day: '2999-01-01', people: ['A'] }, { day: '2027-02-01', people: 'A' }, { day: '2027-02-02', people: ['A', long, { a: 1 }, 'B\n\u202eC'] })], 'A', '2027-01-01', hours);
    expect(d.length).toBe(1);
    expect(d[0].title.length).toBeLessThan(120);
    expect(d[0].title).toContain('B C');
    expect(dutiesOf('x', 'A', '2027-01-01', hours)).toEqual([]);
  });
  it('follows changes and leaves everything else alone', () => {
    const evs = new Map<string, Ev>(), from = '2027-01-01';
    const pull = (...d: [string, string][]) => { const i = mirror(evs, C, d.map(([day, title]) => ({ day, title, note: 'N' })), from); for (const x of i) evs.set(x.after.id, x.after as Ev); return i.length; };
    const shown = () => [...evs.values()].filter((e) => !e.deleted).map((e) => `${e.start_local.slice(0, 10)} ${e.title}`).sort();
    expect(pull(['2027-01-04', 'A'], ['2027-01-09', 'B'])).toBe(2);
    const [first] = evs.values();
    expect(first.icon).toBe('edelweiss');
    expect([first.all_day, first.start_local, first.end_local]).toEqual([false, '2027-01-04T09:00:00', '2027-01-04T10:00:00']);
    evs.set('own', { ...first, id: 'own', title: 'Own' });
    evs.set(first.id, { ...first, notes: 'key', reminders: [60] });
    expect(pull(['2027-01-04', 'A'], ['2027-01-09', 'B'])).toBe(0);
    expect(pull(['2027-01-04', 'A2'], ['2027-01-20', 'C'])).toBe(3);
    expect(shown()).toEqual(['2027-01-04 A2', '2027-01-04 Own', '2027-01-20 C']);
    expect(evs.get(first.id)).toMatchObject({ notes: 'key', reminders: [60] });
    expect(pull(['2027-01-09', 'B'])).toBe(3);
    expect(shown()).toEqual(['2027-01-04 Own', '2027-01-09 B']);
    // Past appointments stay as they were.
    expect(mirror(evs, C, [], '2027-01-10')).toEqual([]);
  });
  it('gives all-day appointments a time and keeps a time changed by hand', () => {
    const evs = new Map<string, Ev>(), d = [{ day: '2027-01-04', title: 'A', note: 'N' }], put = (...a: unknown[]) => { const i = mirror(evs, C, d, '2027-01-01', ...(a as [])); for (const x of i) evs.set(x.after.id, x.after as Ev); return i.length; };
    put();
    const [e] = evs.values(), time = () => { const x = evs.get(e.id)!; return [x.all_day, x.start_local.slice(11, 16), x.end_local.slice(11, 16), x.tz]; };
    evs.set(e.id, { ...e, all_day: true, tz: 'UTC', notes: '', start_local: '2027-01-04T00:00:00', end_local: '2027-01-05T00:00:00' });
    expect(put()).toBe(1);
    expect([...time(), evs.get(e.id)!.notes]).toEqual([false, '09:00', '10:00', 'Europe/Berlin', 'N']);
    evs.set(e.id, { ...evs.get(e.id)!, start_local: '2027-01-04T12:00:00', end_local: '2027-01-04T13:00:00' });
    expect(put()).toBe(0);
    expect(put({ start: '08:00', end: '09:30' }, true)).toBe(1);
    expect(time()).toEqual([false, '08:00', '09:30', 'Europe/Berlin']);
    evs.set(e.id, { ...evs.get(e.id)!, start_local: '2027-01-05T08:00:00', end_local: '2027-01-05T09:30:00' });
    put({ start: '08:00', end: '09:30' });
    expect(evs.get(e.id)!.start_local).toBe('2027-01-04T08:00:00');
  });
});
