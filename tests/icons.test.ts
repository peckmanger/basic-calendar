import { describe, expect, it } from 'vitest';
import { exportIcs, importIcs } from '../src/lib/ics.ts';
import { findIcons, fromCloud, iconOf, ICONS, suggestIcons, toCloud } from '../src/lib/icons.ts';
import { SHAPES } from '../src/lib/iconshapes.ts';
import { newEvent } from '../src/lib/series.ts';
import type { Ev } from '../src/lib/types.ts';

const ev = (p: Partial<Ev> = {}): Ev => ({ ...newEvent({ calendar_id: 'c', title: 'T', start: Date.UTC(2027, 0, 8, 9), end: Date.UTC(2027, 0, 8, 10) }), ...p });
const flight = { no: 'LH 1' } as never, asFlight = { from: {}, to: {} } as never;
describe('icons', () => {
  it('gives flights and trips one by themselves, which a choice replaces', () => {
    expect(iconOf(ev())).toBeNull();
    expect(iconOf(ev({ flight: asFlight }))).toBe('plane');
    expect(iconOf(ev({ flight: { trip: [] } as never }))).toBe('suitcase');
    expect(iconOf(ev({ flight: asFlight, icon: 'star' }))).toBe('star');
    expect(iconOf(ev({ flight: asFlight, icon: 'none' }))).toBeNull();
    expect(iconOf(ev({ icon: 'constructor-x' }))).toBeNull();
  });
  it('travels to the server and back inside the flight column', () => {
    for (const e of [ev({ icon: 'cake' }), ev({ icon: 'star', flight }), ev({ flight })]) {
      const row = toCloud(e);
      expect(row).not.toHaveProperty('icon');
      expect({ icon: '', ...fromCloud(row as Ev) }).toEqual({ icon: '', ...e });
    }
    expect(toCloud(ev({ icon: '' })).flight).toBeNull();
  });
  it('offers what fits the title', () => {
    expect(suggestIcons('Zahnarzttermin')[0]).toBe('tooth');
    expect(suggestIcons('Geburtstag Lea')).toEqual(expect.arrayContaining(['cake', 'gift']));
    expect(suggestIcons('Dinner with Joe')[0]).toBe('food');
    expect(suggestIcons('Xyz')).toEqual([]);
    expect(findIcons('fußb')).toEqual(['ball']);
  });
  it('keeps the icon in the own export and ignores unknown ones', () => {
    const cal = { id: 'c', name: 'P', color: 'blue', reminders: [], reminders_all_day: [] } as never, text = exportIcs([ev({ icon: 'music' })], [cal]);
    expect(importIcs(text, 'd').events[0].icon).toBe('music');
    expect(importIcs(text.replace('ICON:music', 'ICON:nope'), 'd').events[0].icon).toBe('');
  });
  it('has a drawing and words in both languages for each', () => {
    expect(Object.keys(SHAPES).sort()).toEqual(Object.keys(ICONS).sort());
    for (const [k, v] of Object.entries(ICONS)) expect(v.length === 2 && v.every((x) => x.length > 2), k).toBe(true);
  });
});
