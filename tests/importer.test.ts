import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { exportIcs, importIcs } from '../src/lib/ics.ts';
import { calendarsIn, nearest, readFiles, targets } from '../src/lib/importer.ts';
import { newEvent } from '../src/lib/series.ts';

const ev = (uid: string, title: string) => `BEGIN:VEVENT\r\nUID:${uid}\r\nDTSTART:20270108T140000Z\r\nSUMMARY:${title}\r\nX-WR-CALNAME:wrong\r\nEND:VEVENT\r\n`;
const ics = (head: string, body: string) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${head}BEGIN:VTIMEZONE\r\nTZID:Europe/Berlin\r\nEND:VTIMEZONE\r\n${body}END:VCALENDAR\r\n`;
/** A zip file as Google's: packed entries whose sizes stand only in the directory. */
function zip(files: Record<string, string>): Uint8Array<ArrayBuffer> {
  const parts: Buffer[] = [], dir: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name), d = deflateRawSync(text), l = Buffer.alloc(30), c = Buffer.alloc(46);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 6); l.writeUInt16LE(8, 8); l.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(text.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(l, n, d); dir.push(c, n); at += 30 + n.length + d.length;
  }
  const cd = Buffer.concat(dir), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, cd, e]));
}

describe('import of several calendars', () => {
  it('takes name and colour from the file', () => {
    const r = calendarsIn(ics('X-WR-CALNAME:Arbeit\\, B\r\n üro\r\nX-APPLE-CALENDAR-COLOR:#1BADF8FF\r\n', ev('1', 'A') + ev('2', 'B')), 'x.ics');
    expect(r.map((x) => [x.name, x.color, x.count])).toEqual([['Arbeit, Büro', 'sky', 2]]);
    expect(calendarsIn(ics('', ev('1', 'A')), 'Familie_ab12cd@group.calendar.google.com.ics')[0].name).toBe('Familie');
    expect(calendarsIn('hello', 'x.ics')).toEqual([]);
  });
  it('finds close colours', () => {
    expect(['#FF2968', '#63DA38', '#FFCC00', '#CC73E1', '#A2845E'].map(nearest)).toMatchInlineSnapshot(`
      [
        "coral",
        "lime",
        "yellow",
        "purple",
        "sand",
      ]
    `);
    expect(nearest('zzz')).toBeNull();
  });
  it('reads a zip with one file per calendar, and several files', async () => {
    const a = ics('X-WR-CALNAME:Privat\r\n', ev('1', 'A')), b = ics('X-WR-CALNAME:Küche\r\n', ''), z = new File([zip({ 'a.ics': a, 'x/b.ics': b, 'note.txt': 'no', '__MACOSX/._a.ics': 'no' })], 'g.zip');
    expect((await readFiles([z])).map((x) => [x.name, x.count])).toEqual([['Privat', 1], ['Küche', 0]]);
    expect((await readFiles([new File([a], 'a.ics'), new File([b], 'b.ics')])).map((x) => x.name)).toEqual(['Privat', 'Küche']);
  });
  it('uses calendars of the same name once', () => {
    const s = (name: string) => ({ name, color: null, text: '', count: 0 });
    expect(targets([s('arbeit'), s('Arbeit'), s('Neu')], [{ id: 'w', name: 'Arbeit' }])).toEqual(['w', null, null]);
  });
  it('splits its own export again and does not double what is still there', () => {
    const cal = (id: string, name: string, color: string) => ({ id, name, color, reminders: [], reminders_all_day: [] }) as never;
    const e = ['c1', 'c2'].map((c) => newEvent({ calendar_id: c, title: c, start: Date.UTC(2027, 0, 8, 9), end: Date.UTC(2027, 0, 8, 10) }));
    const r = calendarsIn(exportIcs(e, [cal('c1', 'Privat', 'teal'), cal('c2', 'A, B', 'pink')]), 'k.ics');
    expect(r.map((x) => [x.name, x.color, x.count])).toEqual([['Privat', 'teal', 1], ['A, B', 'pink', 1]]);
    expect(importIcs(r[0].text, 'c1', (id) => id === e[0].id)).toEqual({ events: [], skipped: 0 });
    expect(importIcs(r[1].text, 'n').events[0].title).toBe('c2');
  });
});
