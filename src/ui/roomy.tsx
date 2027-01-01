// The month view of the Glass look on phones: roomy weeks, each month a block of its own with its short name above the first day.
import { useMemo, useRef, useState } from 'preact/hooks';
import { iconOf } from '../lib/icons.ts';
import { f, fTime, t } from '../lib/i18n.ts';
import { store } from '../lib/store.ts';
import type { Occ } from '../lib/types.ts';
import { DAY, monday, month1, today, wd } from '../lib/util.ts';
import { EvIcon } from './bits.tsx';
import { type Ghost, justDragged, startDrag } from './drag.ts';
import { openDay } from './motion.ts';
import { useEndless } from './scroll.ts';
import { colorOf, holColor, holidayOn, holText, moveOcc, set, tapSlot, ui } from './state.ts';
import { bars, can, DayNames, inside, label, long, open, px, sortDay, withGhost } from './views.tsx';

const HEAD = 46, LINE = 19, BOX = 44, MORE = 15;
/** One week, only with the days that belong to the month. */
export function RoomyWeek({ from, month, top, h, base, occs, ghost, setGhost }: { from: number; month: number; top: number; h: number; base: Occ[]; occs: Occ[]; ghost: Ghost | null; setGhost: (g: Ghost | null) => void }) {
  const end = month1(month, 1), a = Math.max(from, month), days = Array.from({ length: Math.round((Math.min(from + 7 * DAY, end) - a) / DAY) }, (_, i) => a + i * DAY), off = Math.round((a - from) / DAY), td = today();
  const spans = bars(days, occs.filter(long)), room = h - HEAD - 3, max = Math.max(1, Math.floor(room / LINE));
  // Per day: whole-day bars first, below them the events with a time, as large as the room allows.
  const cols = days.map((d, i) => {
    const mine = spans.filter((x) => x.a <= i && x.b >= i), timed = occs.filter((o) => !long(o) && o.start < d + DAY && o.start >= d);
    const limit = mine.length > max || mine.some((x) => x.lane >= max) || (timed.length > 0 && mine.some((x) => x.lane >= max - 1)) ? max - 1 : max;
    return { d, mine, timed, limit };
  });
  const shown = spans.filter((x) => { for (let i = x.a; i <= x.b; i++) if (x.lane >= cols[i].limit) return false; return true; });
  const at = (i: number, n = 1) => ({ left: `calc(${((off + i) / 7) * 100}% + 2px)`, width: `calc(${(n / 7) * 100}% - 4px)` });
  const grab = (o: Occ) => (e: PointerEvent) => { if (can(o)) startDrag({ occ: base.find((z) => z.key === o.key) ?? o, el: e.currentTarget as HTMLElement, e, mode: 'move', scroller: null, perPx: 0, onGhost: setGhost, onDrop: (g) => moveOcc(o, g) }); };
  return (
    <div class="wk roomy" style={{ top: px(top), height: px(h) }}>
      {days.map((d, i) => (
        <div key={d} data-day={d} style={{ gridColumn: off + i + 1 }} class={'cell' + (off + i > 4 ? ' we' : '') + (d === td ? ' now' : '') + (holidayOn(d) ? holText() : '')} onClick={(e) => { if (justDragged()) return; if (ui.clip) tapSlot({ start: d, end: d + DAY, allDay: true }); else openDay(d, e.currentTarget); }}>
          <button type="button" class="dn" aria-label={f(d, { weekday: 'long', day: 'numeric', month: 'long' })} onClick={(e) => { if (ui.clip) return; e.stopPropagation(); openDay(d, e.currentTarget); }}>{new Date(d).getUTCDate()}</button>
        </div>
      ))}
      {shown.map((x) => {
        const o = x.occ, st = { ...at(x.a, x.b - x.a + 1), top: px(HEAD + x.lane * LINE), height: px(LINE - 2) };
        if (!o) return <div key={'h' + x.a} class={'chip pill ' + holColor()} style={st} title={x.hol}><i class="badge"><EvIcon n="flag" s={11} /></i><span>{x.hol}</span></div>;
        const ic = iconOf(o.ev);
        return <button type="button" key={o.key + x.a} class={`chip ${ic ? 'pill ' : ''}${colorOf(o)}${x.cutL ? ' cl' : ''}${x.cutR ? ' cr' : ''}${ghost?.key === o.key ? ' drag' : ''}`} style={st} aria-label={label(o)} onClick={open(o)} onPointerDown={grab(o)}>{ic && <i class="badge"><EvIcon n={ic} s={11} /></i>}<span>{o.ev.title || t('untitled')}</span></button>;
      })}
      {cols.map(({ d, mine, timed }, i) => {
        const seen = mine.filter((x) => shown.includes(x)), lanes = seen.length ? Math.max(...seen.map((x) => x.lane)) + 1 : 0, y0 = HEAD + lanes * LINE, gone = mine.length - seen.length, free = room - lanes * LINE;
        const n = !gone && timed.length * LINE <= free ? timed.length : Math.max(0, Math.min(timed.length, Math.floor((free - MORE) / LINE))), big = Math.max(0, Math.min(n, Math.floor((free - (gone || n < timed.length ? MORE : 0) - n * LINE) / (BOX - LINE + 1)))), hidden = gone + timed.length - n;
        let y = y0;
        return [
          ...timed.slice(0, n).map((o, k) => {
            const large = k < big, top = y, ic = iconOf(o.ev);
            y += large ? BOX + 1 : LINE;
            return <button type="button" key={o.key} class={`chip ${large ? 'tbox ' : ''}${colorOf(o)}${ghost?.key === o.key ? ' drag' : ''}`} style={{ ...at(i), top: px(top), height: px(large ? BOX - 2 : LINE - 2) }} aria-label={label(o)} onClick={open(o)} onPointerDown={grab(o)}><span>{ic && !large && <EvIcon n={ic} s={11} />}{o.ev.title || t('untitled')}</span>{large && <small>{ic && <EvIcon n={ic} s={12} />}{fTime(o.start)}</small>}</button>;
          }),
          hidden > 0 && <button type="button" key={'m' + d} class="more" style={{ ...at(i), top: px(y) }} aria-label={t('moreAria', hidden)} onClick={(e) => openDay(d, e.currentTarget)}>{t('more', hidden)}</button>,
        ];
      })}
    </div>
  );
}

// Everything is measured in units, so that the endless list has steps of one size: a week has three, the gap with the name of a month one.
const U = 45, Y0 = 1950, COUNT = 1800;
const first = (i: number) => Date.UTC(Y0, i, 1), index = (d: number) => { const x = new Date(d); return (x.getUTCFullYear() - Y0) * 12 + x.getUTCMonth(); };
const rowsOf = (m: number) => Math.ceil((wd(m) + (month1(m, 1) - m) / DAY) / 7);
const STARTS = [0];
for (let i = 0; i < COUNT; i++) STARTS.push(STARTS[i] + 1 + 3 * rowsOf(first(i)));
const monthAt = (u: number) => { let a = 0, b = COUNT - 1; while (a < b) { const m = (a + b + 1) >> 1; if (STARTS[m] <= u) a = m; else b = m - 1; } return a; };

export function RoomyMonths({ date }: { date: number }) {
  const ref = useRef<HTMLDivElement>(null), [ghost, setGhost] = useState<Ghost | null>(null), td = today();
  const [at] = useEndless({ ref, axis: 'y', size: U, first: STARTS[index(date)] + 1, jump: ui.jump, near: 24, onUser: (pos) => {
    const i = monthAt(pos + 5);
    if (i !== index(ui.date)) set({ date: inside(first(i), first(i + 1)) });
    return STARTS[index(ui.date)] + 1;
  } });
  const a = monthAt(Math.max(0, at - 4)), b = Math.min(COUNT - 1, monthAt(at + Math.ceil(innerHeight / U) + 3)), base = store.occurrences(first(a), first(b + 1)), occs = useMemo(() => sortDay(withGhost(base, ghost)), [base, ghost]);
  return (
    <div class="month">
      <DayNames wide={false} />
      <div class="weeks" ref={ref}><div class="tall" style={{ height: px(STARTS[COUNT] * U) }}>
        {Array.from({ length: b - a + 1 }, (_, k) => a + k).map((i) => {
          const m = first(i), top = STARTS[i] * U;
          return [
            <div key={'n' + i} class={'mname' + (m === month1(td) ? ' now' : '')} style={{ top: px(top), height: px(U), left: `${(wd(m) / 7) * 100}%` }}>{f(m, { month: 'short' }).replace('.', '')}</div>,
            ...Array.from({ length: rowsOf(m) }, (_, r) => <RoomyWeek key={`${i}.${r}`} from={monday(m) + r * 7 * DAY} month={m} top={top + (1 + 3 * r) * U} h={3 * U} base={base} occs={occs} ghost={ghost} setGhost={setGhost} />),
          ];
        })}
      </div></div>
    </div>
  );
}
