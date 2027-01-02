import { describe, expect, it } from 'vitest';
import { convert, type Ev, expand, toMs, toWall, wallToUtc } from '../supabase/functions/_shared/recurrence.ts';
import { dueReminders, message } from '../supabase/functions/_shared/due.ts';
import { b64, encrypt, newVapid, unb64, vapidHeader } from '../supabase/functions/_shared/webpush.ts';
import { holidays } from '../src/lib/holidays.ts';
import { exportIcs, importIcs } from '../src/lib/ics.ts';
import { quickAdd } from '../src/lib/quickadd.ts';
import { fitRule, parseRule, ruleText, shiftRule } from '../src/lib/rule.ts';
import { deleteEvent, editEvent, type Item, newEvent, pasteEvent, type Patch, type Scope } from '../src/lib/series.ts';
import type { Attachment, Calendar } from '../src/lib/types.ts';
import { setZone, uid, weekNo, zone } from '../src/lib/util.ts';

const C = '11111111-1111-4111-8111-111111111111', C2 = '22222222-2222-4222-8222-222222222222';
const mk = (start: string, end: string, p: Partial<Ev> = {}): Ev => ({ ...newEvent({ calendar_id: C, title: 'T', start: toMs(start + ':00'), end: toMs(end + ':00') }), tz: 'Europe/Berlin', ...p });
class Src {
  events = new Map<string, Ev>(); atts: Attachment[] = [];
  constructor(...e: Ev[]) { for (const x of e) this.events.set(x.id, x); }
  overrides(id: string) { return [...this.events.values()].filter((e) => e.master_id === id && !e.deleted); }
  files(e: Ev) { return this.atts.filter((a) => !a.deleted && (a.event_id === e.id || a.event_id === e.master_id)); }
  apply(i: Item[]) { for (const x of i) if (x.table === 'events') this.events.set(x.after.id, x.after); else if (x.table === 'attachments') this.atts.push(x.after); }
  occ(from = '2027-01-01', to = '2027-03-01') { return expand(this.events.values(), toMs(from + 'T00:00:00'), toMs(to + 'T00:00:00'), zone()); }
  at(day: string) { return this.occ().find((o) => toWall(o.start).startsWith(day))!; }
  list(from?: string, to?: string) { return this.occ(from, to).map((o) => toWall(o.start).slice(5, 16)); }
  edit(day: string, p: Patch, s: Scope) { this.apply(editEvent(this, this.at(day), p, s)); }
}
const ms = (s: string) => toMs(s + ':00');
const weekly = (p: Partial<Ev> = {}) => mk('2027-01-04T10:00', '2027-01-04T11:00', { rrule: 'FREQ=WEEKLY;BYDAY=MO', ...p });

it('runs in the zone the expectations assume', () => expect(zone()).toBe('Europe/Berlin'));

describe('time zones', () => {
  it('keeps the clock time across the change to summer time', () => {
    const e = mk('2027-03-22T09:00', '2027-03-22T10:00', { rrule: 'FREQ=WEEKLY;BYDAY=MO', tz: 'Europe/Berlin' });
    const o = expand([e], ms('2027-03-22T00:00'), ms('2027-04-06T00:00'), 'Europe/London');
    expect(o.map((x) => toWall(x.start).slice(5, 16))).toEqual(['03-22T08:00', '03-29T08:00', '04-05T08:00']);
    expect(new Date(wallToUtc(ms('2027-03-29T09:00'), 'Europe/Berlin')).toISOString()).toBe('2027-03-29T07:00:00.000Z');
  });
  it('converts between zones', () => expect(toWall(convert(ms('2027-01-10T20:00'), 'America/New_York', 'Europe/Berlin'))).toBe('2027-01-11T02:00:00'));
});

describe('series', () => {
  it('changes one occurrence only', () => {
    const s = new Src(weekly());
    s.edit('2027-01-11', { start: ms('2027-01-12T15:00'), end: ms('2027-01-12T16:00') }, 'one');
    expect(s.list('2027-01-01', '2027-01-20')).toEqual(['01-04T10:00', '01-12T15:00', '01-18T10:00']);
    s.edit('2027-01-12', { title: 'X' }, 'one');
    expect(s.events.size).toBe(2);
    expect(s.at('2027-01-12').ev.title).toBe('X');
  });
  it('moves this and all following to another weekday, keeping earlier ones', () => {
    const s = new Src(weekly());
    s.edit('2027-01-18', { start: ms('2027-01-20T12:00'), end: ms('2027-01-20T13:30') }, 'following');
    expect(s.list('2027-01-01', '2027-02-05')).toEqual(['01-04T10:00', '01-11T10:00', '01-20T12:00', '01-27T12:00', '02-03T12:00']);
  });
  it('splits a counted series without changing its length', () => {
    const s = new Src(weekly({ rrule: 'FREQ=WEEKLY;BYDAY=MO;COUNT=5' }));
    s.edit('2027-01-18', { title: 'N' }, 'following');
    expect(s.occ().map((o) => o.ev.title)).toEqual(['T', 'T', 'N', 'N', 'N']);
  });
  it('moves the whole series, with its changed and cancelled occurrences', () => {
    const s = new Src(weekly());
    s.edit('2027-01-11', { title: 'X' }, 'one');
    s.apply(deleteEvent(s, s.at('2027-01-18'), 'one'));
    s.edit('2027-01-25', { start: ms('2027-01-25T14:00'), end: ms('2027-01-25T15:00') }, 'all');
    expect(s.list('2027-01-01', '2027-02-02')).toEqual(['01-04T14:00', '01-11T14:00', '01-25T14:00', '02-01T14:00']);
    expect(s.at('2027-01-11').ev.title).toBe('X');
  });
  it('shifting a daily series by a day does not lose a cancelled day', () => {
    const s = new Src(mk('2027-01-04T10:00', '2027-01-04T11:00', { rrule: 'FREQ=DAILY;COUNT=6' }));
    s.apply(deleteEvent(s, s.at('2027-01-06'), 'one'));
    s.apply(deleteEvent(s, s.at('2027-01-07'), 'one'));
    s.edit('2027-01-05', { start: ms('2027-01-06T10:00'), end: ms('2027-01-06T11:00') }, 'all');
    expect(s.list()).toEqual(['01-05T10:00', '01-06T10:00', '01-09T10:00', '01-10T10:00']);
  });
  it('deletes one, following or all', () => {
    const s = new Src(weekly());
    s.apply(deleteEvent(s, s.at('2027-01-11'), 'one'));
    expect(s.list('2027-01-01', '2027-01-26')).toEqual(['01-04T10:00', '01-18T10:00', '01-25T10:00']);
    s.apply(deleteEvent(s, s.at('2027-01-25'), 'following'));
    expect(s.list()).toEqual(['01-04T10:00', '01-18T10:00']);
    s.apply(deleteEvent(s, s.at('2027-01-18'), 'all'));
    expect(s.list()).toEqual([]);
  });
  it('moves to another calendar as delete plus new, with attachments', () => {
    const e = weekly(), s = new Src(e);
    s.atts.push({ id: uid(), event_id: e.id, calendar_id: C, path: 'p'.repeat(36), file_name: 'a.pdf', mime: '', size: 1, edited_at: '', deleted: false });
    s.edit('2027-01-11', { title: 'X' }, 'one');
    s.edit('2027-01-04', { calendar_id: C2 }, 'all');
    expect(s.events.get(e.id)!.deleted).toBe(true);
    expect(s.occ('2027-01-01', '2027-01-20').map((o) => [o.ev.calendar_id, o.ev.title])).toEqual([[C2, 'T'], [C2, 'X'], [C2, 'T']]);
    expect(s.files(s.at('2027-01-04').ev)).toHaveLength(1);
  });
  it('turns a series into an all-day one and back into a single event', () => {
    const s = new Src(weekly());
    s.edit('2027-01-04', { all_day: true, start: ms('2027-01-04T00:00'), end: ms('2027-01-05T00:00') }, 'all');
    expect(s.occ('2027-01-01', '2027-01-13').map((o) => [toWall(o.start), o.end - o.start, o.allDay])).toEqual([['2027-01-04T00:00:00', 864e5, true], ['2027-01-11T00:00:00', 864e5, true]]);
    s.edit('2027-01-04', { rrule: null }, 'all');
    expect(s.list()).toEqual(['01-04T00:00']);
  });
  it('ignores a changed occurrence that points into another calendar', () => {
    const e = weekly(), s = new Src(e, { ...e, id: uid(), calendar_id: C2, master_id: e.id, original_start: '2027-01-11T10:00:00', rrule: null, cancelled: true });
    expect(s.list('2027-01-01', '2027-01-13')).toHaveLength(2);
  });
  it('pastes a single copy on another day at the same time', () => {
    const s = new Src(weekly());
    s.apply(pasteEvent(s, s.at('2027-01-11'), ms('2027-02-10T00:00'), C));
    expect(s.list('2027-02-09', '2027-02-14')).toEqual(['02-10T10:00']);
  });
});

describe('rules', () => {
  it('round-trips what the editor can write', () => { for (const r of ['FREQ=DAILY', 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE', 'FREQ=MONTHLY;BYDAY=-1FR', 'FREQ=MONTHLY;BYDAY=3TH;COUNT=4', 'FREQ=YEARLY;UNTIL=20300101T235959Z']) expect(ruleText(parseRule(r)!)).toBe(r); });
  it('leaves rules it cannot edit alone', () => { const r = 'FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1'; expect(parseRule(r)).toBeNull(); expect(shiftRule(r, 0, 864e5)).toBe(r); });
  it('includes the first day', () => expect(fitRule('FREQ=WEEKLY;BYDAY=TU', ms('2027-01-04T10:00'))).toBe('FREQ=WEEKLY;BYDAY=MO,TU'));
});

describe('quick add', () => {
  const now = ms('2026-12-31T21:30'); // a Thursday
  const q = (s: string) => { const r = quickAdd(s, now); return r && [r.title, toWall(r.start).slice(0, 16), r.allDay ? 'all' : (r.end - r.start) / 6e4, r.rrule].filter((x) => x !== null); };
  const cases: [string, unknown][] = [
    ['Zahnarzt Freitag 15 Uhr', ['Zahnarzt', '2027-01-01T15:00', 60]],
    ['Dentist Friday 3pm', ['Dentist', '2027-01-01T15:00', 60]],
    ['Essen mit Jonas morgen um 19:30', ['Essen mit Jonas', '2027-01-01T19:30', 60]],
    ['Müllabfuhr übermorgen', ['Müllabfuhr', '2027-01-02T00:00', 'all']],
    ['Workshop 12.3. 9-17 Uhr', ['Workshop', '2027-03-12T09:00', 480]],
    ['Konzert am 5. Juni 20 Uhr', ['Konzert', '2027-06-05T20:00', 60]],
    ['Trip March 12', ['Trip', '2027-03-12T00:00', 'all']],
    ['Yoga jeden Dienstag 18 Uhr', ['Yoga', '2027-01-05T18:00', 60, 'FREQ=WEEKLY;BYDAY=TU']],
    ['Gym every monday 7am for 90 min', ['Gym', '2027-01-04T07:00', 90, 'FREQ=WEEKLY;BYDAY=MO']],
    ['Kita halb 4 montag', ['Kita', '2027-01-04T15:30', 60]],
    ['Meeting tomorrow 2-3:30pm', ['Meeting', '2027-01-01T14:00', 90]],
    ['Nachtschicht Samstag 22:00 bis 06:00', ['Nachtschicht', '2027-01-02T22:00', 480]],
    ['Steuer 31.05.2027', ['Steuer', '2027-05-31T00:00', 'all']],
    ['Lunch next Friday at noon', ['Lunch', '2027-01-01T12:00', 60]],
    ['So ein Mist', null], ['Kapitel 3 lesen', null], ['Mai Ling anrufen', null], ['Friday’s Bar', null],
  ];
  it.each(cases)('%s', (s, want) => expect(q(s)).toEqual(want));
  it('reads a place after @', () => expect(quickAdd('Kaffee morgen 10 Uhr @ Markthalle Neun', now)).toMatchObject({ title: 'Kaffee', location: 'Markthalle Neun' }));
});

describe('holidays', () => {
  const on = (y: number, s: string) => holidays(y, s).map((h) => new Date(h.day).toISOString().slice(5, 10));
  it('has the nine nationwide days', () => expect(on(2027, '')).toEqual(['01-01', '03-26', '03-29', '05-01', '05-06', '05-17', '10-03', '12-25', '12-26']));
  it('adds the days of a state', () => { expect(on(2027, 'NW')).toEqual(expect.arrayContaining(['05-27', '11-01'])); expect(on(2027, 'SN')).toContain('11-17'); expect(on(2022, 'SN')).toContain('11-16'); });
  it('counts ISO weeks', () => { expect(weekNo(ms('2026-12-31T00:00'))).toBe(53); expect(weekNo(ms('2027-01-04T00:00'))).toBe(1); });
});

describe('.ics', () => {
  const cal: Calendar = { id: C, owner: '', owner_email: '', name: 'Privat', color: 'blue', reminders: [15], reminders_all_day: [-540], edited_at: '', deleted: false };
  it('survives export and import, including a changed and a cancelled occurrence', () => {
    const s = new Src(weekly({ title: 'Größe, Übung; "x"\\y ' + 'ä'.repeat(60), notes: 'a\nb', location: 'Köln', lat: 50.9, lng: 6.9, rrule: 'FREQ=WEEKLY;BYDAY=MO;UNTIL=20270208T235959Z' }), mk('2027-01-09T00:00', '2027-01-11T00:00', { all_day: true, title: 'Reise', reminders: [] }));
    s.edit('2027-01-11', { start: ms('2027-01-12T08:00'), end: ms('2027-01-12T09:00') }, 'one');
    s.apply(deleteEvent(s, s.at('2027-01-18'), 'one'));
    const ics = exportIcs([...s.events.values()], [cal]);
    expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(ics).toContain('RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU');
    const { events, skipped } = importIcs(ics, C2), t = new Src(...events);
    expect(skipped).toBe(0);
    expect(t.list()).toEqual(s.list());
    const a = t.at('2027-01-04').ev, b = s.at('2027-01-04').ev;
    expect([a.title, a.notes, a.location, a.lat, a.reminders]).toEqual([b.title, b.notes, b.location, b.lat, [15]]);
    expect(importIcs(ics, C2).events.map((e) => e.id)).toEqual(events.map((e) => e.id));
  });
  it('reads files from other apps', () => {
    const { events, skipped } = importIcs(['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:1', 'DTSTART:20270108T140000Z', 'DTEND:20270108T150000Z', 'SUMMARY:Google', 'END:VEVENT', 'BEGIN:VEVENT', 'UID:2', 'DTSTART;TZID="W. Europe Standard Time":20270109T090000', 'DURATION:PT1H30M', 'SUMMARY;LANGUAGE=de:Outl', ' ook', 'BEGIN:VALARM', 'TRIGGER;VALUE=DURATION:-PT1H', 'DESCRIPTION:no', 'END:VALARM', 'END:VEVENT', 'BEGIN:VEVENT', 'UID:3', 'DTSTART;VALUE=DATE:20270110', 'RRULE:FREQ=YEARLY', 'SUMMARY:Tag', 'END:VEVENT', 'BEGIN:VEVENT', 'SUMMARY:kaputt', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'), C);
    expect(skipped).toBe(1);
    expect(events.map((e) => [e.title, e.start_local, e.end_local, e.all_day, e.reminders])).toEqual([['Google', '2027-01-08T15:00:00', '2027-01-08T16:00:00', false, null], ['Outlook', '2027-01-09T09:00:00', '2027-01-09T10:30:00', false, [60]], ['Tag', '2027-01-10T00:00:00', '2027-01-11T00:00:00', true, null]]);
  });
});

describe('reminders', () => {
  const cal = { id: C, name: 'P', reminders: [15], reminders_all_day: [-540], users: ['u'] };
  const at = (s: string) => Date.parse(s);
  it('fires once in its window, also for one date of a series', () => {
    const e = [weekly()];
    expect(dueReminders(e, [cal], at('2027-01-11T08:44:00Z'))).toHaveLength(0);
    const [d] = dueReminders(e, [cal], at('2027-01-11T08:45:10Z'));
    expect(d.key).toBe(dueReminders(e, [cal], at('2027-01-11T08:46:10Z'))[0].key);
    expect(message(d, 'de', at('2027-01-11T08:45:10Z'))).toEqual({ title: 'T', body: 'Heute, 10:00 Uhr' });
    expect(dueReminders(e, [cal], at('2027-01-11T08:51:00Z'))).toHaveLength(0);
  });
  it('follows a moved occurrence and skips a cancelled one', () => {
    const s = new Src(weekly());
    s.edit('2027-01-11', { start: ms('2027-01-12T15:00'), end: ms('2027-01-12T16:00') }, 'one');
    s.apply(deleteEvent(s, s.at('2027-01-18'), 'one'));
    const n = (x: string) => dueReminders([...s.events.values()], [cal], at(x)).length;
    expect([n('2027-01-11T08:45:10Z'), n('2027-01-12T13:45:10Z'), n('2027-01-18T08:45:10Z')]).toEqual([0, 1, 0]);
  });
  it('follows the calendar for events without reminders of their own, up to 30 days ahead', () => {
    const e = [mk('2027-02-10T10:00', '2027-02-10T11:00')], n = (reminders: number[], x: string, ev = e) => dueReminders(ev, [{ ...cal, reminders }], at(x)).length;
    expect([n([1440], '2027-02-09T09:00:10Z'), n([1440], '2027-02-10T08:45:10Z'), n([30 * 1440], '2027-01-11T09:00:10Z')]).toEqual([1, 0, 1]);
    expect(n([1440], '2027-02-09T09:00:10Z', [{ ...e[0], reminders: [60] }])).toBe(0);
  });
  it('reminds of all-day events at nine in the morning', () => {
    const e = [mk('2027-01-09T00:00', '2027-01-10T00:00', { all_day: true })];
    expect(dueReminders(e, [cal], at('2027-01-09T08:00:30Z'))).toHaveLength(1);
    expect(dueReminders(e, [cal], at('2027-01-09T07:59:30Z'))).toHaveLength(0);
  });
});

describe('web push', () => {
  it('matches the example in RFC 8291', async () => {
    const pub = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', raw = unb64(pub), ec = { name: 'ECDH', namedCurve: 'P-256' };
    const priv = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: b64(raw.slice(1, 33)), y: b64(raw.slice(33)), d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' }, ec, false, ['deriveBits']);
    const keys = { publicKey: await crypto.subtle.importKey('raw', raw, ec, true, []), privateKey: priv };
    const out = await encrypt('When I grow up, I want to be a watermelon', 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg', keys, unb64('DGv6ra1nlYgDCS1FRnbzlw'));
    expect(b64(out)).toBe('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  });
  it('signs a token the key can verify', async () => {
    const v = await newVapid(), h = await vapidHeader('https://web.push.apple.com/abc', 'https://x.supabase.co', v), m = /^vapid t=(.+)\.(.+)\.(.+), k=(.+)$/.exec(h)!;
    const key = await crypto.subtle.importKey('raw', unb64(m[4]), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, unb64(m[3]), new TextEncoder().encode(m[1] + '.' + m[2]))).toBe(true);
    expect(JSON.parse(atob(m[2])).aud).toBe('https://web.push.apple.com');
  });
});

describe('places and pickers', () => {
  it('opens the right maps app per device', async () => {
    const { mapUrl } = await import('../src/lib/places.ts');
    const ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X)';
    expect(mapUrl('Dom, Köln', 50.94, 6.95, ios)).toBe('https://maps.apple.com/place?coordinate=50.94,6.95&name=Dom%2C%20K%C3%B6ln');
    expect(mapUrl('Dom', null, null, ios)).toBe('https://maps.apple.com/place?address=Dom');
    expect(mapUrl('Dom', 1, 2, ios.replace('18_6', '17_2'))).toBe('https://maps.apple.com/?q=Dom&ll=1,2');
    expect(mapUrl('Dom (Süd)', 1, 2, 'Linux; Android 16')).toBe('geo:1,2?q=1,2(Dom%20%20S%C3%BCd)');
    expect(mapUrl('Dom', 1, 2, 'Windows NT 10.0')).toContain('google.com/maps');
  });
  it('places a coordinate on the map tiles', async () => {
    const { worldPx, looksLikeAddress } = await import('../src/lib/places.ts');
    expect(worldPx(0, 0, 0)).toEqual([128, 128]);
    // Berlin at zoom 10 is in tile 550/335.
    expect(worldPx(52.52, 13.405, 10).map((x) => Math.floor(x / 256))).toEqual([550, 335]);
    expect([looksLikeAddress('Hauptstr. 5, Köln'), looksLikeAddress('Büro'), looksLikeAddress('https://meet.example/1')]).toEqual([true, false, false]);
  });
});

describe('time zones', () => {
  it('goes back to the standard zone on the chosen day, by the clock of the zone in use', async () => {
    const { zoneAt } = await import('../supabase/functions/_shared/zone.ts');
    const z = { tzHome: 'Europe/Berlin', tzNow: 'Asia/Tokyo', tzUntil: '2027-01-12' };
    expect(zoneAt(z, Date.parse('2027-01-11T14:59:00Z'))).toBe('Asia/Tokyo');
    expect(zoneAt(z, Date.parse('2027-01-11T15:01:00Z'))).toBe('Europe/Berlin');
    expect(zoneAt({ ...z, tzUntil: '' }, Date.parse('2030-01-01T00:00:00Z'))).toBe('Asia/Tokyo');
    expect(zoneAt({}, 0)).toBeNull();
  });
  it('makes and moves events in the zone in use', () => {
    setZone('Asia/Tokyo');
    try {
      const n = newEvent({ calendar_id: C, start: ms('2027-01-05T09:00'), end: ms('2027-01-05T10:00') });
      expect([n.tz, n.start_local]).toEqual(['Asia/Tokyo', '2027-01-05T09:00:00']);
      const s = new Src(mk('2027-01-04T10:00', '2027-01-04T11:00', { tz: 'Europe/Berlin' }));
      expect(s.list()).toEqual(['01-04T18:00']);
      s.edit('2027-01-04', { start: ms('2027-01-04T20:00'), end: ms('2027-01-04T21:00') }, 'all');
      expect([...s.events.values()][0].start_local).toBe('2027-01-04T12:00:00');
    } finally { setZone('Europe/Berlin'); }
  });
  it('takes times in the standard zone while another one is in use', () => {
    setZone('Asia/Tokyo');
    try {
      // New: 15:00 in Berlin is 23:00 in Tokyo, and a repeat keeps 15:00 in Berlin after the change to summer time.
      const n = new Src(newEvent({ calendar_id: C, tz: 'Europe/Berlin', start: ms('2027-03-22T15:00'), end: ms('2027-03-22T16:00'), rrule: 'FREQ=WEEKLY;BYDAY=MO' }));
      expect(n.list('2027-03-01', '2027-04-01')).toEqual(['03-22T23:00', '03-29T22:00']);
      // Edited: an event made in Tokyo moves to the other zone together with its time.
      const s = new Src(mk('2027-01-04T15:00', '2027-01-04T16:00', { tz: 'Asia/Tokyo' }));
      s.edit('2027-01-04', { tz: 'Europe/Berlin', start: ms('2027-01-04T23:00'), end: ms('2027-01-05T00:00') }, 'all');
      const e = [...s.events.values()][0];
      expect([e.tz, e.start_local, e.end_local]).toEqual(['Europe/Berlin', '2027-01-04T15:00:00', '2027-01-04T16:00:00']);
      expect(s.list()).toEqual(['01-04T23:00']);
    } finally { setZone('Europe/Berlin'); }
  });
  it('finds zones by city, country and German name', async () => {
    const { searchZones, diffText } = await import('../src/lib/zones.ts');
    expect(searchZones('tokio')[0]).toBe('Asia/Tokyo');
    expect(searchZones('san fran')[0]).toBe('America/Los_Angeles');
    expect(searchZones('bali')[0]).toBe('Asia/Makassar');
    expect(diffText('Asia/Tokyo', 'Europe/Berlin', Date.UTC(2027, 0, 1))).toBe('+8 Std.');
    expect(diffText('Asia/Kathmandu', 'Europe/Berlin', Date.UTC(2027, 0, 1))).toBe('+4,75 Std.');
  });
  it('names the time in the zone of the person who is reminded', async () => {
    const { inZone, message } = await import('../supabase/functions/_shared/due.ts');
    const utc = Date.parse('2027-01-04T09:00:00Z'), d = { key: 'k', user: 'u', ev: mk('2027-01-04T10:00', '2027-01-04T11:00'), calendar: 'c', start: ms('2027-01-04T10:00'), utc, minutes: 15 };
    expect(message(inZone(d, 'Asia/Tokyo'), 'de', utc - 9e5).body).toBe('Heute, 18:00 Uhr');
    expect(message(inZone(d, null), 'de', utc - 9e5).body).toBe('Heute, 10:00 Uhr');
  });
});

describe('calls and links', () => {
  it('finds the call in an invitation and refuses unsafe addresses', async () => {
    const { findCall, readCall } = await import('../src/lib/video.ts');
    const c = findCall('Hi, see https://example.com/agenda first.\nJoin Zoom: https://us02web.zoom.us/j/81234567890?pwd=abc.\nID 812 3456 7890');
    expect([c?.service, c?.id, c?.url]).toEqual(['Zoom', '812 3456 7890', 'https://us02web.zoom.us/j/81234567890?pwd=abc']);
    expect(readCall('meet.google.com/abc-defg-hij')?.id).toBe('abc-defg-hij');
    for (const x of ['javascript:alert(1)', 'data:text/html,x', 'https://user:pw@zoom.us/j/1', 'hallo', 'https://localhost/x', '']) expect(readCall(x)).toBeNull();
    expect(readCall('https://zoom.us.evil.example/j/81234567890')?.service).toBe('');
  });
  it('carries both through .ics', () => {
    const l = { url: 'https://example.com/a?b=1', title: 'x', text: '', image: '', icon: '' };
    const e = mk('2027-01-04T10:00', '2027-01-04T11:00', { video_url: 'https://zoom.us/j/81234567890', links: [l, { ...l, url: 'https://example.org/' }] });
    const back = importIcs(exportIcs([e], [{ id: C, name: 'P', reminders: [], reminders_all_day: [] } as never]), C).events[0];
    expect(back.video_url).toBe(e.video_url);
    expect(back.links.map((x) => x.url)).toEqual(['https://example.com/a?b=1', 'https://example.org/']);
  });
  it('reads a page and keeps only safe pictures', async () => {
    const { readPage } = await import('../supabase/functions/_shared/preview.ts');
    const p = readPage(`<head><title>Fallback</title><meta content="K&auml;se &amp; Brot" property='og:title'><meta property="og:image" content="/a.jpg"><meta name=description content="Kurz"><link rel="shortcut icon" href="f.ico"><link rel="apple-touch-icon" href="/big.png"></head>`, 'https://site.example/x/y');
    expect(p).toEqual({ url: 'https://site.example/x/y', title: 'Käse & Brot', text: 'Kurz', image: 'https://site.example/a.jpg', icon: 'https://site.example/big.png' });
    expect(readPage('<meta property="og:image" content="javascript:alert(1)">', 'https://a.example/').image).toBe('');
  });
  it('never reaches into private networks, also not after a redirect', async () => {
    const { mayFetch, preview, privateIp } = await import('../supabase/functions/_shared/preview.ts');
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', '::ffff:a00:1', '0.0.0.0']) expect(privateIp(ip), ip).toBe(true);
    for (const ip of ['93.184.216.34', '2606:2800:220:1::1']) expect(privateIp(ip), ip).toBe(false);
    for (const u of ['http://169.254.169.254/', 'http://2130706433/', 'https://[::1]/', 'https://x.internal/', 'https://a.example:8080/', 'ftp://a.example/']) expect(mayFetch(new URL(u)), u).toBe(false);
    const seen: string[] = [], get = (async (u: string) => { seen.push(u); return u.includes('start') ? new Response(null, { status: 302, headers: { location: 'https://inside.example/' } }) : new Response('<title>secret</title>', { headers: { 'content-type': 'text/html' } }); }) as unknown as typeof fetch;
    const res = async (h: string) => [h === 'inside.example' ? '10.0.0.5' : '93.184.216.34'];
    expect(await preview('https://start.example/', res, get)).toBeNull();
    expect(seen).toEqual(['https://start.example/']);
    expect((await preview('https://ok.example/', res, get))?.title).toBe('secret');
  });
});

it('leaves calendar names out of a file for other people', () => {
  const cal = { id: C, owner: '', owner_email: '', name: 'Ganz privat', color: 'blue', reminders: [30], reminders_all_day: [], edited_at: '', deleted: false } as Calendar, e = { ...mk('2027-01-15T10:00', '2027-01-15T11:00'), reminders: [] };
  const txt = exportIcs([e], [cal], true);
  expect(txt).not.toMatch(/privat|CATEGORIES|VALARM|X-BASIC/);
  expect(exportIcs([e], [cal])).toContain('CATEGORIES:Ganz privat');
  expect(importIcs(txt, C2).events[0]).toMatchObject({ title: 'T', start_local: e.start_local, tz: 'Europe/Berlin' });
});
