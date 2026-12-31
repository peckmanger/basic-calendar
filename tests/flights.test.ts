import { beforeAll, describe, expect, it } from 'vitest';
import { addresses, type Found, lookup, readQuery } from '../supabase/functions/_shared/flight.ts';
import { flightEvent, flightLength, flightOf, flightTimes, landing, loadPorts, type Port, readNo, searchPorts, tripOf } from '../src/lib/flights.ts';
import { exportIcs } from '../src/lib/ics.ts';
import { deleteEvent, type Item, newEvent } from '../src/lib/series.ts';
import { tripItems } from '../src/lib/trips.ts';
import type { Calendar, Ev } from '../src/lib/types.ts';
import { expand } from '../supabase/functions/_shared/recurrence.ts';
import { HOUR, MIN, toMs, toWall } from '../src/lib/util.ts';

const C = '11111111-1111-4111-8111-111111111111', S = '33333333-3333-4333-8333-333333333333', HOME = 'Europe/Berlin';
beforeAll(loadPorts);
const P = (code: string): Port => searchPorts(code)[0], ms = (s: string) => toMs(s + ':00');
const clock = (s: string) => +s.slice(0, 2) * HOUR + +s.slice(3) * MIN;

describe('airports and times', () => {
  it('finds airports by code, German and English name', () => {
    expect(searchPorts('cgn')[0]).toMatchObject({ iata: 'CGN', city: 'Köln', country: 'DE', tz: 'Europe/Berlin' });
    for (const [q, c] of [['münchen', 'MUC'], ['munich', 'MUC'], ['mallorca', 'PMI'], ['heathrow', 'LHR'], ['jfk new york', 'JFK'], ['tokio', 'HND']] as const) expect(searchPorts(q).some((p) => p.iata === c), q).toBe(true);
    expect(searchPorts('xqzy')).toEqual([]);
  });
  it('reads flight numbers', () => {
    expect(['lh1234', 'EW 582', 'u2 4001', '4y-120', 'LH0400', 'DLH 9A'].map(readNo)).toEqual(['LH 1234', 'EW 582', 'U2 4001', '4Y 120', 'LH 400', 'DLH 9A']);
    expect(['Flug', '1234', 'LH', 'LH12345'].map(readNo)).toEqual([null, null, null, null]);
  });
  it('works out the day of landing', () => {
    const at = (a: string, b: string, dep: string, arr: string) => toWall(landing(P(a), P(b), ms(dep), clock(arr))).slice(0, 16);
    expect(at('CGN', 'PMI', '2027-01-08T10:05', '12:30')).toBe('2027-01-08T12:30');
    expect(at('FRA', 'HND', '2027-01-08T20:45', '17:00')).toBe('2027-01-09T17:00');
    expect(at('LAX', 'SYD', '2027-01-08T22:30', '08:30')).toBe('2027-01-10T08:30');
    expect(at('SYD', 'LAX', '2027-01-08T10:00', '05:30')).toBe('2027-01-08T05:30');
    expect(at('HND', 'HNL', '2027-01-08T22:00', '10:00')).toBe('2027-01-08T10:00');
  });
  it('keeps both local times when the event is moved', () => {
    const f = { no: 'LH 716', airline: '', by: '', from: P('FRA'), to: P('HND') };
    const e: Ev = { ...newEvent({ calendar_id: C, start: 0, end: 0 }), ...flightEvent(f, ms('2027-01-08T20:45'), ms('2027-01-09T17:00')) };
    expect(e).toMatchObject({ title: 'LH 716 Frankfurt → Tokio', tz: 'Europe/Berlin', end_local: '2027-01-09T09:00:00' });
    const { dep, arr } = flightTimes(e, f);
    expect([toWall(arr), flightLength(f, dep, arr)]).toEqual(['2027-01-09T17:00:00', 735]);
    expect(exportIcs([e], [{ id: C, name: 'P', reminders: [], reminders_all_day: [] } as unknown as Calendar]).replace(/\r\n /g, '')).toContain('HND 2027-01-09 17:00 ');
  });
});

describe('trips', () => {
  const make = () => {
    const m = new Map<string, Ev>();
    const save = (items: Item[]) => { for (const i of [...items, ...tripItems(m, items, HOME, (c) => (c === C ? 'own' : c))]) m.set(i.after.id, i.after as Ev); };
    const fly = (a: string, b: string, dep: string, arr: string, cal = C) => { const e: Ev = { ...newEvent({ calendar_id: cal, start: 0, end: 0 }), ...flightEvent({ no: '', airline: '', by: '', from: P(a), to: P(b) }, ms(dep), ms(arr)) }; save([{ table: 'events', after: e }]); return e; };
    const trips = () => [...m.values()].filter((e) => !e.deleted && tripOf(e)).map((e) => `${e.title} ${e.start_local.slice(5, 10)} ${e.end_local.slice(5, 10)}`).sort();
    const move = (e: Ev, p: Partial<Ev>) => save([{ table: 'events', after: { ...m.get(e.id)!, ...p } }]);
    return { m, save, fly, trips, move };
  };
  it('appears with the second flight, whichever comes first, and covers both days', () => {
    const x = make();
    x.fly('PMI', 'CGN', '2027-05-15T18:00', '2027-05-15T20:20');
    expect(x.trips()).toEqual([]);
    x.fly('CGN', 'PMI', '2027-05-08T10:00', '2027-05-08T12:20');
    expect(x.trips()).toEqual(['Trip to Palma de Mallorca, Spanien 05-08 05-16']);
  });
  it('sees changes of planes as one journey', () => {
    const x = make();
    x.fly('CGN', 'MUC', '2027-05-08T10:00', '2027-05-08T11:00'); x.fly('MUC', 'HND', '2027-05-08T15:00', '2027-05-09T10:00');
    x.fly('HND', 'MUC', '2027-05-20T10:00', '2027-05-20T17:00');
    expect(x.trips()).toEqual([]);
    x.fly('MUC', 'CGN', '2027-05-20T19:00', '2027-05-20T20:00');
    expect(x.trips()).toEqual(['Trip to Tokio, Japan 05-08 05-21']);
  });
  it('names only the country when the way back starts elsewhere', () => {
    const x = make();
    x.fly('CGN', 'MAD', '2027-05-08T10:00', '2027-05-08T12:20'); x.fly('BCN', 'DUS', '2027-05-12T10:00', '2027-05-12T12:20');
    expect(x.trips()).toEqual(['Trip to Spanien 05-08 05-13']);
  });
  it('keeps separate trips apart and makes none to the own town', () => {
    const x = make();
    x.fly('CGN', 'PMI', '2027-05-08T10:00', '2027-05-08T12:20'); x.fly('PMI', 'CGN', '2027-05-15T10:00', '2027-05-15T12:20');
    x.fly('CGN', 'PMI', '2027-06-08T10:00', '2027-06-08T12:20'); x.fly('PMI', 'CGN', '2027-06-15T10:00', '2027-06-15T12:20');
    expect(x.trips()).toHaveLength(2);
    const y = make();
    y.fly('PMI', 'CGN', '2027-05-15T10:00', '2027-05-15T12:20'); y.fly('CGN', 'PMI', '2027-06-08T10:00', '2027-06-08T12:20');
    expect(y.trips()).toEqual([]);
  });
  it('follows its flights, keeps a title written by hand, and goes with them', () => {
    const x = make();
    const a = x.fly('CGN', 'PMI', '2027-05-08T10:00', '2027-05-08T12:20'), b = x.fly('PMI', 'CGN', '2027-05-15T10:00', '2027-05-15T12:20');
    const trip = [...x.m.values()].find((e) => tripOf(e))!;
    x.move(trip, { title: 'Urlaub' });
    x.move(b, { start_local: '2027-05-17T10:00:00', end_local: '2027-05-17T12:20:00' });
    expect(x.trips()).toEqual(['Urlaub 05-08 05-18']);
    x.save(deleteEvent({ events: x.m, overrides: () => [], files: () => [] }, expand([x.m.get(a.id)!], ms('2027-05-01T00:00'), ms('2027-06-01T00:00'), HOME)[0], 'all'));
    expect(x.trips()).toEqual([]);
  });
  it('does not bring back a trip someone deleted', () => {
    const x = make();
    x.fly('CGN', 'PMI', '2027-05-08T10:00', '2027-05-08T12:20'); const b = x.fly('PMI', 'CGN', '2027-05-15T10:00', '2027-05-15T12:20');
    x.move([...x.m.values()].find((e) => tripOf(e))!, { deleted: true });
    x.move(b, { notes: 'Fenster' });
    expect(x.trips()).toEqual([]);
  });
  it('does not mix flights from someone else’s calendar', () => {
    const x = make();
    x.fly('CGN', 'PMI', '2027-05-08T10:00', '2027-05-08T12:20', S); x.fly('PMI', 'CGN', '2027-05-15T10:00', '2027-05-15T12:20');
    expect(x.trips()).toEqual([]);
  });
});

describe('lookup', () => {
  const ap = (iata: string, tz: string) => ({ iata, name: iata, municipalityName: iata, countryCode: 'DE', timeZone: tz, location: { lat: 1, lon: 2 } });
  const row = (dep: string, arr: string, o = {}) => ({ number: 'LH 716', airline: { name: 'Lufthansa' }, isCargo: false, departure: { airport: ap('FRA', 'Europe/Berlin'), scheduledTime: { utc: '', local: dep }, terminal: '1' }, arrival: { airport: ap('HND', 'Asia/Tokyo'), scheduledTime: { utc: '', local: arr } }, ...o });
  const go = (bodies: [number, unknown][], seen: string[] = []) => (async (u: string) => { seen.push(u); const [st, b] = bodies.shift()!; return new Response(st === 204 ? null : JSON.stringify(b), { status: st }); }) as unknown as typeof fetch;
  it('accepts only complete questions', () => {
    expect(readQuery({ day: '2027-01-08', no: 'lh 716' })).toEqual({ day: '2027-01-08', no: 'LH716' });
    expect(readQuery({ day: '2027-01-08', from: 'fra', to: 'hnd' })).toEqual({ day: '2027-01-08', from: 'FRA', to: 'HND' });
    for (const x of [null, {}, { day: '2027-01-08' }, { day: '2027-01-08', no: '../x' }, { day: 'x', no: 'LH716' }, { day: '2027-01-08', from: 'FRA', to: 'FRA' }]) expect(readQuery(x)).toBeNull();
  });
  it('reads a flight by number and leaves out the one that lands that day', async () => {
    const r = await lookup({ day: '2027-01-08', no: 'LH716' }, 'k', go([[200, [row('2027-01-07 20:45+01:00', '2027-01-08 17:00+09:00'), row('2027-01-08 20:45+01:00', '2027-01-09 17:00+09:00')]]]));
    const l = (r as { flights: Found[] }).flights;
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ no: 'LH 716', airline: 'Lufthansa', dep: '2027-01-08T20:45', arr: '2027-01-09T17:00', from: { iata: 'FRA', terminal: '1', tz: 'Europe/Berlin' }, to: { iata: 'HND', terminal: '' } });
  });
  it('asks for a day of departures in two halves and keeps the destination', async () => {
    const seen: string[] = [], d = row('2027-01-08 20:45+01:00', '2027-01-09 17:00+09:00', { departure: { scheduledTime: { local: '2027-01-08 20:45+01:00' }, terminal: '1' } });
    const r = await lookup({ day: '2027-01-08', from: 'FRA', to: 'HND' }, 'k', go([[204, null], [200, { departures: [d, { ...d, number: 'X 1', arrival: { ...d.arrival, airport: ap('MUC', HOME) } }] }]], seen), 0);
    expect((r as { flights: Found[] }).flights.map((x) => [x.no, x.from.iata, x.to.iata])).toEqual([['LH 716', 'FRA', 'HND']]);
    expect(seen).toEqual(addresses({ day: '2027-01-08', from: 'FRA', to: 'HND' }));
  });
  it('tells apart no key, used up, and out of order', async () => {
    const q = { day: '2027-01-08', no: 'LH716' };
    expect([await lookup(q, undefined), await lookup(q, 'k', go([[429, {}]])), await lookup(q, 'k', go([[500, {}]])), await lookup(q, 'k', go([[403, {}]])), await lookup(q, 'k', go([[404, {}]]))].map((x) => x.status)).toEqual([503, 429, 502, 503, 200]);
  });
  it('knows a flight from a trip', () => { const e = newEvent({ calendar_id: C, start: 0, end: 0 }); expect([flightOf(e), tripOf(e)]).toEqual([null, null]); });
});
