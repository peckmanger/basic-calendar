import type { ComponentChildren, RefObject } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { f, fTime, fWd, t } from '../lib/i18n.ts';
import { store } from '../lib/store.ts';
import type { Occ } from '../lib/types.ts';
import { DAY, dayOf, HOUR, MIN, monday, month1, now, today, wd, weekNo } from '../lib/util.ts';
import { grip, hours, openDay, still } from './motion.ts';
import { type Ghost, headOf, justDragged, startDrag } from './drag.ts';
import { readCall } from '../lib/video.ts';
import { EvIcon } from './bits.tsx';
import { iconOf } from '../lib/icons.ts';
import { SHAPES } from '../lib/iconshapes.ts';
import { RoomyMonths, RoomyWeek } from './roomy.tsx';
import { useEndless } from './scroll.ts';
import { colorOf, duplicate, flagOn, holCell, holColor, holidayOn, holText, moveOcc, push, removeOcc, set, tapSlot, ui } from './state.ts';

export const px = (n: number) => n + 'px';
export const open = (occ: Occ) => () => { if (!justDragged()) push({ k: 'details', occ }); };
export const label = (o: Occ) => `${o.ev.title || t('untitled')}, ${f(o.start, { weekday: 'long', day: 'numeric', month: 'long' })}${o.allDay ? ', ' + t('allDay') : `, ${fTime(o.start)} – ${fTime(o.end)}`}`;
const Ic = ({ o, s = 12 }: { o: Occ; s?: number }) => { const n = iconOf(o.ev); return n ? <EvIcon n={n} s={s} /> : null; };
export const can = (o: Occ) => store.canEdit(o.ev.calendar_id);
export const long = (o: Occ) => o.allDay || o.end - o.start >= DAY;
const lastDay = (o: Occ) => Math.max(dayOf(o.start), dayOf(o.end - 1));
export const withGhost = (l: Occ[], g: Ghost | null) => (g ? l.map((o) => (o.key === g.key ? { ...o, start: g.start, end: g.end } : o)) : l);

function useNow() {
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 20000); return () => clearInterval(i); }, []);
  return now(); // read afresh, so a change of time zone shows at once
}

interface Bar { occ: Occ | null; hol?: string; a: number; b: number; lane: number; cutL: boolean; cutR: boolean }
/** Packs day-spanning events and holidays of a row of days into lanes. */
export function bars(days: number[], occs: Occ[], hol: (d: number) => string | null = holidayOn): Bar[] {
  const from = days[0], n = days.length, out: Bar[] = [], used: boolean[][] = [];
  const place = (a: number, b: number) => { let l = 0; for (;; l++) { used[l] ??= []; let free = true; for (let i = a; i <= b; i++) if (used[l][i]) free = false; if (free) { for (let i = a; i <= b; i++) used[l][i] = true; return l; } } };
  days.forEach((d, i) => { const h = hol(d); if (h) out.push({ occ: null, hol: h, a: i, b: i, lane: place(i, i), cutL: false, cutR: false }); });
  for (const o of occs) {
    const a = Math.round((dayOf(o.start) - from) / DAY), b = Math.round((lastDay(o) - from) / DAY);
    if (b < 0 || a >= n) continue;
    const x = Math.max(0, a), y = Math.min(n - 1, b);
    out.push({ occ: o, a: x, b: y, lane: place(x, y), cutL: a < 0, cutR: b >= n });
  }
  return out;
}
export const sortDay = (l: Occ[]) => [...l].sort((a, b) => +long(b) - +long(a) || (long(a) ? b.end - b.start - (a.end - a.start) : 0) || a.start - b.start);

// Weeks from 1950 to 2100, one row each.
const W0 = monday(Date.UTC(1950, 0, 1)), WEEKS = Math.floor((Date.UTC(2100, 0, 1) - W0) / (7 * DAY));
const rowOf = (d: number) => Math.max(0, Math.min(WEEKS - 6, Math.round((monday(d) - W0) / (7 * DAY))));
/** The date to keep while scrolling: today if it is in view, otherwise the first day. */
export const inside = (from: number, to: number) => { const td = today(); return td >= from && td < to ? td : from; };

/** Holidays that are written out in the month view. */
export const nameOn = (d: number) => (flagOn(d) ? null : holidayOn(d));
export const dayLabel = (d: number) => { const h = flagOn(d), l = f(d, { weekday: 'long', day: 'numeric', month: 'long' }); return { 'aria-label': h ? `${l}, ${h}` : l, title: h ?? undefined }; };
/** The number of a day. A flag stands on the same line and is as tall as the digits; it takes no width, so the number stays in the middle. */
export const DayNo = ({ d, children }: { d: number; children: ComponentChildren }) => (flagOn(d) ? <span>{children}<i class="hflag"><svg viewBox="3.75 1.55 17.25 21.2" fill="currentColor" aria-hidden="true"><path d={SHAPES.flag} /></svg></i></span> : <>{children}</>);

const pen = document.createElement('canvas').getContext('2d');
/** Whether a title needs more than one line in a day of the month view on a computer. */
function tooLong(o: Occ | null, text: string, w: number) {
  if (!pen) return false;
  const timed = !!o && !long(o);
  pen.font = `500 12px ${getComputedStyle(document.body).fontFamily}`;
  return pen.measureText(text).width + (timed ? pen.measureText(fTime(o.start)).width + 20 : o && iconOf(o.ev) ? 15 : 0) > w - 14;
}
/**
 * Gives long titles a second line where a day has lines left. Returns the first line of each bar and how many it takes.
 * Bars over several days keep their line, so nothing above one of them grows.
 */
function roomFor(b: Bar[], days: number, max: number, w: number) {
  const out = new Map<Bar, { lane: number; lines: number }>();
  for (let i = 0; i < days; i++) {
    const day = b.filter((x) => x.a <= i && x.b >= i).sort((x, y) => x.lane - y.lane), fixed = (x: Bar) => x.a !== x.b || x.cutL || x.cutR;
    let free = max - 1 - Math.max(-1, ...day.map((x) => x.lane)), down = 0;
    day.forEach((x, n) => {
      if (fixed(x)) return;
      const two = free > 0 && !day.slice(n + 1).some(fixed) && tooLong(x.occ, x.occ ? x.occ.ev.title || t('untitled') : x.hol!, w);
      out.set(x, { lane: x.lane + down, lines: two ? 2 : 1 });
      if (two) { free--; down++; }
    });
  }
  return out;
}

/** One row of the month view. */
function Week({ r, top, h, w, first, wide, base, occs, ghost, setGhost }: { r: number; top: number; h: number; /** Width of the whole row. */ w: number; first: number; wide: boolean; base: Occ[]; occs: Occ[]; ghost: Ghost | null; setGhost: (g: Ghost | null) => void }) {
  const lane = wide ? 21 : 18, head = wide ? 32 : 29, max = Math.max(1, Math.floor((h - head - 2) / lane)), td = today();
  const days = Array.from({ length: 7 }, (_, i) => W0 + (r * 7 + i) * DAY), b = bars(days, occs, nameOn), room = wide && w ? roomFor(b, 7, max, w / 7 - 4) : null;
  const count = days.map((_, i) => b.filter((x) => x.a <= i && x.b >= i).length);
  const limit = days.map((_, i) => (count[i] > max || b.some((x) => x.a <= i && x.b >= i && x.lane >= max) ? max - 1 : max));
  return (
    <div class="wk" style={{ top: px(top), height: px(h) }}>
      {days.map((d, i) => {
        const out = month1(d) !== first, one = new Date(d).getUTCDate() === 1, hidden = b.filter((x) => x.a <= i && x.b >= i && x.lane >= limit[i]).length;
        return (
          <div key={d} data-day={d} class={'cell' + (i > 4 ? ' we' : '') + (out ? ' out' : '') + (d === td ? ' now' : '') + holCell(d)} onClick={(e) => { if (justDragged()) return; if (ui.clip || wide) tapSlot({ start: d, end: d + DAY, allDay: true }); else openDay(d, e.currentTarget); }}>
            <button type="button" class={'dn' + (one ? ' one' : '')} {...dayLabel(d)} onClick={(e) => { if (ui.clip) return; e.stopPropagation(); openDay(d, e.currentTarget); }}><DayNo d={d}>{one ? f(d, { day: 'numeric', month: 'short' }) : new Date(d).getUTCDate()}</DayNo></button>
            {hidden > 0 && <button type="button" class="more" style={{ top: px(head + (max - 1) * lane) }} aria-label={t('moreAria', hidden)} onClick={(e) => { e.stopPropagation(); openDay(d, e.currentTarget); }}>{t('more', hidden)}</button>}
          </div>
        );
      })}
      {b.filter((x) => { for (let i = x.a; i <= x.b; i++) if (x.lane >= limit[i]) return false; return true; }).map((x) => {
        const o = x.occ, { lane: at, lines } = room?.get(x) ?? { lane: x.lane, lines: 1 }, two = lines > 1 ? ' two' : '', st = { left: `calc(${(x.a / 7) * 100}% + 2px)`, width: `calc(${((x.b - x.a + 1) / 7) * 100}% - 4px)`, top: px(head + at * lane), height: px(lines * lane - 2) };
        if (!o) return <div key={'h' + x.a} class={'chip ' + holColor() + two} style={st} title={x.hol}>{two ? <span class="tt">{x.hol}</span> : x.hol}</div>;
        const timed = wide && !long(o);
        const text = <>{timed ? <>{iconOf(o.ev) ? <Ic o={o} s={14} /> : <i class="dot" />}<span class="tm">{fTime(o.start)}</span></> : <Ic o={o} />}{two ? <span class="tt">{o.ev.title || t('untitled')}</span> : o.ev.title || t('untitled')}</>;
        return (
          <button type="button" key={o.key + x.a} class={`chip ${colorOf(o)}${timed ? ' timed' : ''}${two}${x.cutL ? ' cl' : ''}${x.cutR ? ' cr' : ''}${ghost?.key === o.key ? ' drag' : ''}`} style={st} aria-label={label(o)} onClick={open(o)}
            onPointerDown={(e) => can(o) && startDrag({ occ: base.find((z) => z.key === o.key) ?? o, el: e.currentTarget, e, mode: 'move', scroller: null, perPx: 0, onGhost: setGhost, onDrop: (g) => moveOcc(o, g) })}>
            {text}
          </button>
        );
      })}
    </div>
  );
}
export const DayNames = ({ wide }: { wide: boolean }) => <div class="wds" aria-hidden="true">{Array.from({ length: 7 }, (_, i) => <span key={i}>{wide ? fWd(W0 + i * DAY) : f(W0 + i * DAY, { weekday: 'narrow' })}</span>)}</div>;
/** Height inside the padding and width, kept up to date. */
function useSize(ref: RefObject<HTMLElement | null>) {
  const [h, setH] = useState(0), [w, setW] = useState(0);
  useLayoutEffect(() => { const el = ref.current!, m = () => { setH(el.clientHeight - parseFloat(getComputedStyle(el).paddingBottom)); setW(el.clientWidth); }, r = new ResizeObserver(m); r.observe(el); m(); return () => r.disconnect(); }, []);
  return [h, w];
}

export const Month = ({ date, wide }: { date: number; wide: boolean }) => (store.settings.monthScroll === 'x' ? <MonthPages key="x" date={date} wide={wide} /> : !wide && store.settings.look === 'glass' ? <RoomyMonths key="g" date={date} /> : <MonthList key="y" date={date} wide={wide} />);

/**
 * The first week of a month, if the list has stopped close to it: a little over a week before it, or just past it. Going
 * on from the top of a month never leads back to it, otherwise a mouse wheel turned step by step would not get away.
 */
function monthNear(pos: number, from: number) {
  const m = month1(W0 + (Math.floor(pos) * 7 + 6) * DAY), here = rowOf(m), next = rowOf(month1(m, 1)), down = pos > from;
  if (next - pos <= (down ? 1.25 : 0.5)) return Math.abs(next - from) < 0.1 && next - pos > 0.15 ? null : next;
  if (pos - here <= (down ? 0.5 : 1.25)) return Math.abs(here - from) < 0.1 && pos - here > 0.15 ? null : here;
  return null;
}

/** Up and down: the weeks run on without a break. On a computer they come to rest at the top of a month if one is near. */
function MonthList({ date, wide }: { date: number; wide: boolean }) {
  const first = month1(date), ref = useRef<HTMLDivElement>(null), [full, w] = useSize(ref), h = Math.floor(full / 6), [ghost, setGhost] = useState<Ghost | null>(null);
  const [at] = useEndless({ ref, axis: 'y', size: h, first: rowOf(first), jump: ui.jump, near: 7, onUser: (pos) => {
    // The month that fills most of the screen gives the title.
    const m = month1(W0 + (Math.round(pos) + 2) * 7 * DAY + 3 * DAY);
    if (m !== month1(ui.date)) set({ date: inside(m, month1(m, 1)) });
    return rowOf(month1(ui.date));
  }, rest: wide ? monthNear : undefined });
  const r0 = Math.max(0, at - 2), r1 = Math.min(WEEKS, at + 9), from = W0 + (Math.floor(at / 8) * 8 - 8) * 7 * DAY;
  const base = h ? store.occurrences(from, from + 32 * 7 * DAY) : [], occs = useMemo(() => sortDay(withGhost(base, ghost)), [base, ghost]);
  return (
    <div class="month">
      <DayNames wide={wide} />
      <div class="weeks" ref={ref}><div class="tall" style={{ height: px(WEEKS * h) }}>
        {h > 0 && Array.from({ length: r1 - r0 }, (_, x) => r0 + x).map((r) => <Week key={r} r={r} top={r * h} h={h} w={w} first={first} wide={wide} base={base} occs={occs} ghost={ghost} setGhost={setGhost} />)}
      </div></div>
    </div>
  );
}

/** Left and right: one month per page. */
const monthNo = (d: number) => { const x = new Date(d); return (x.getUTCFullYear() - 1950) * 12 + x.getUTCMonth(); };
function MonthPages({ date, wide }: { date: number; wide: boolean }) {
  return <div class="month"><DayNames wide={wide} /><Pager k={monthNo(date)} count={1800} base={0} wheel="any" onPage={(p) => { const m = Date.UTC(1950, p, 1); set({ date: inside(m, month1(m, 1)) }); }} now={() => monthNo(ui.date)} page={(i) => <MonthPage first={Date.UTC(1950, i, 1)} wide={wide} />} /></div>;
}
function MonthPage({ first, wide }: { first: number; wide: boolean }) {
  const ref = useRef<HTMLDivElement>(null), rows = Math.ceil((wd(first) + (month1(first, 1) - first) / DAY) / 7), [full, w] = useSize(ref), h = full / rows, [ghost, setGhost] = useState<Ghost | null>(null);
  const r0 = Math.round((monday(first) - W0) / (7 * DAY)), base = store.occurrences(monday(first), monday(first) + rows * 7 * DAY), occs = sortDay(withGhost(base, ghost));
  return <div class="weeks still" ref={ref}>{h > 0 && Array.from({ length: rows }, (_, i) => !wide && store.settings.look === 'glass' ? <RoomyWeek key={i} from={monday(first) + i * 7 * DAY} month={first} top={i * h} h={h} base={base} occs={occs} ghost={ghost} setGhost={setGhost} /> : <Week key={i} r={r0 + i} top={i * h} h={h} w={w} first={first} wide={wide} base={base} occs={occs} ghost={ghost} setGhost={setGhost} />)}</div>;
}

/**
 * The places where pages come to rest. They are apart from the pages, because Safari remembers its place as "the third
 * one" and not which one it is: when a page at the front went away, it moved on by one, and so on without end.
 */
const REACH = 60;
const Stops = ({ from, to, w }: { from: number; to: number; w: number }) => useMemo(() => <>{Array.from({ length: to - from }, (_, i) => <i key={from + i} class="stop" style={{ left: px((from + i) * w), width: px(w) }} />)}</>, [from, to, w]);

/** Pages side by side: swipe, or scroll sideways, to go on. */
function Pager({ k, count, base, wheel, now, onPage, page }: { k: number; count: number; base: number; wheel: 'any' | 'head'; now: () => number; onPage: (p: number) => void; page: (i: number, active: boolean) => ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null), [w, setW] = useState(0), turned = useRef(0), cb = useRef({ now, onPage });
  cb.current = { now, onPage };
  useLayoutEffect(() => { const el = ref.current!, r = new ResizeObserver(() => setW(el.clientWidth)); r.observe(el); setW(el.clientWidth); return () => r.disconnect(); }, []);
  const mid = useRef(k), [at, place] = useEndless({ ref, axis: 'x', size: w, first: k, base, jump: ui.jump, near: 1, onUser: (pos) => { const p = Math.round(pos); if (p !== now()) onPage(p); return p; } });
  const far = Math.abs(at - mid.current) > REACH - 5;
  if (far) mid.current = at;
  useLayoutEffect(() => { if (far) place(at); }, [far]);
  useEffect(() => {
    // A mouse wheel only turns one way: here it turns the pages. In the hour grid that needs Shift or the day names, as the wheel moves the hours.
    const el = ref.current!, turn = (e: WheelEvent) => {
      if (!e.shiftKey && !(Math.abs(e.deltaY) > Math.abs(e.deltaX) && (wheel === 'any' || (e.target as HTMLElement).closest('.ghead, .allday')))) return;
      e.preventDefault();
      const d = e.deltaY || e.deltaX, quiet = e.timeStamp - turned.current;
      if (Math.abs(d) < 4 || quiet < 350) return;
      turned.current = e.timeStamp;
      cb.current.onPage(cb.current.now() + Math.sign(d));
    };
    el.addEventListener('wheel', turn, { passive: false });
    return () => el.removeEventListener('wheel', turn);
  }, []);
  return <div class="pages" ref={ref}><div class="broad" style={{ width: px(count * w) }}>{w > 0 && <Stops key="stops" from={Math.max(0, mid.current - REACH)} to={Math.min(count, mid.current + REACH)} w={w} />}{w > 0 && [at - 1, at, at + 1, at + 2].filter((i) => i >= 0 && i < count).map((i) => <div key={`${base}.${i}`} class="pg" inert={i !== k} style={{ left: px(i * w), width: px(w) }}>{page(i, i === k)}</div>)}</div></div>;
}

/** The two points for changing when a held event starts and ends. */
function Handles({ o, d, HH, boxes, drag }: { o: Occ; d: number; HH: number; boxes: Box[]; drag: (o: Occ, mode: 'start' | 'resize', inGrid: boolean, now: boolean) => (e: PointerEvent) => void }) {
  const b = boxes.find((x) => x.o.key === o.key);
  if (!b || !can(o)) return null;
  const l = (b.col / b.of) * 100, r = l + 100 / b.of;
  return <>
    <i class={'hdl ' + colorOf(o)} style={{ top: px((b.s / 60) * HH), left: `calc(${r}% - 24px)` }} onPointerDown={drag(o, 'start', true, true)} />
    {o.end <= d + DAY && <i class={'hdl ' + colorOf(o)} style={{ top: px((b.e / 60) * HH), left: `calc(${l}% + 22px)` }} onPointerDown={drag(o, 'resize', true, true)} />}
  </>;
}

/** The week above the day on phones. Swiping it goes a week on or back. */
export function Strip({ date }: { date: number }) {
  const ref = useRef<HTMLDivElement>(null), from = monday(date), was = useRef(from), td = today(), x = useRef<[number, number] | null>(null);
  useLayoutEffect(() => {
    const way = Math.sign(from - was.current);
    was.current = from;
    if (way && !still()) ref.current!.animate([{ transform: `translateX(${way * 60}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'ease-out' });
  }, [from]);
  const go = (d: number) => { resetHours(); set({ date: d, jump: ui.jump + 1 }); };
  return (
    <div class="strip" onTouchStart={(e) => { x.current = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }}
      onTouchEnd={(e) => { const s = x.current, n = e.changedTouches[0]; x.current = null; if (!s) return; const dx = n.clientX - s[0]; if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(n.clientY - s[1]) * 1.5) return; e.preventDefault(); go(date - Math.sign(dx) * 7 * DAY); }}>
      <div class="sdays" ref={ref}>{Array.from({ length: 7 }, (_, i) => from + i * DAY).map((d, i) => <button type="button" key={d} class={'sd' + (i > 4 ? ' we' : '') + (d === td ? ' now' : '') + (d === date ? ' sel' : '') + (holidayOn(d) ? holText() : '')} aria-pressed={d === date} aria-label={f(d, { weekday: 'long', day: 'numeric', month: 'long' })} onClick={() => go(d)}><small>{f(d, { weekday: 'narrow' })}</small><b>{new Date(d).getUTCDate()}</b></button>)}</div>
    </div>
  );
}

interface Box { o: Occ; s: number; e: number; col: number; of: number }
/** `least` is the number of minutes the shortest events are drawn with, so that their title can be read. */
function layout(list: Occ[], day: number, least: number): Box[] {
  const l = list.map((o) => ({ o, s: Math.max(0, (o.start - day) / MIN), e: Math.min(1440, Math.max((o.end - day) / MIN, (o.start - day) / MIN + least)), col: 0, of: 1 })).sort((a, b) => a.s - b.s || b.e - a.e);
  let grp: Box[] = [], end = -1, lanes: number[] = [];
  const flush = () => { for (const b of grp) b.of = lanes.length; grp = []; lanes = []; };
  for (const b of l) {
    if (b.s >= end) { flush(); end = -1; }
    let c = lanes.findIndex((x) => x <= b.s);
    if (c < 0) c = lanes.length;
    lanes[c] = b.e; b.col = c; grp.push(b); end = Math.max(end, b.e);
  }
  flush();
  return l;
}

/** "Town Hall" of "Town Hall, Street 9, City": the preview has the whole address. */
const placeName = (s: string) => s.split(/[,\n]/).map((x) => x.trim()).find(Boolean) ?? '';

const MID = 700;
export function Pages({ date, n, wide }: { date: number; n: number; wide: boolean }) {
  useState(() => { if (!hours.keep) moved = false; hours.keep = false; });
  const lead = (d: number) => (n === 7 ? monday(d) : dayOf(d)), anchor = useRef(lead(date)), no = (d: number) => MID + (lead(d) - anchor.current) / DAY / n;
  if (n === 2 || n === 3) return <Slide date={lead(date)} n={n} />;
  // A date between two pages starts a new count from there.
  if (!Number.isInteger(no(date)) || Math.abs(no(date) - MID) > MID - 2) anchor.current = lead(date);
  return <Pager k={no(date)} count={2 * MID} base={anchor.current} wheel="head" now={() => no(ui.date)} onPage={(p) => set({ date: ui.date + (p - no(ui.date)) * n * DAY })} page={(i, active) => <Grid date={anchor.current + (i - MID) * n * DAY} n={n} wide={wide} active={active} />} />;
}

// A day opens at six, or at the top if something is earlier. Once the hours have been scrolled by hand, they stay.
let keepScroll = 0, moved = false;
const bodies = new Map<HTMLElement, () => void>();
/** A newly chosen day starts at its own first hour again. */
export function resetHours() { moved = false; for (const f of bodies.values()) f(); }
/** What one day and several days share: the events of `days`, moving and holding them, and the column of a day. */
function useDays({ ref, days, n, wide, HH }: { ref: RefObject<HTMLElement | null>; days: number[]; n: number; wide: boolean; HH: number }) {
  const [ghost, setGhost] = useState<Ghost | null>(null), [sel, setSel] = useState(''), tick = useNow(), td = dayOf(tick), least = Math.max(20, Math.ceil(1080 / HH));
  const base = store.occurrences(days[0], days[days.length - 1] + DAY), occs = withGhost(base, ghost);
  const drag = (o: Occ, mode: 'move' | 'start' | 'resize', inGrid: boolean, now = false) => (e: PointerEvent) => {
    if (!can(o)) return;
    if (mode !== 'move') e.stopPropagation();
    startDrag({ occ: base.find((z) => z.key === o.key) ?? o, el: e.currentTarget as HTMLElement, e, mode, scroller: ref.current, perPx: inGrid ? 60 / HH : 0, onGhost: setGhost, onDrop: (g) => moveOcc(o, g), now, onHold: () => { if (inGrid) setSel(o.key); } });
  };
  // The event held by a finger: handles at both ends and a small menu above it.
  const held = sel ? occs.find((o) => o.key === sel && !long(o)) : undefined, hd = held && days.find((d) => held.start >= d && held.start < d + DAY);
  const menu = (box?: { left: string; right: string; width: string }) => {
    const el = ref.current;
    if (!held || hd === undefined || !el || ghost) return null;
    const a = ((held.start - hd) / HOUR) * HH, b = Math.min(24 * HH, ((held.end - hd) / HOUR) * HH), y = a - 62 >= el.scrollTop ? a - 62 : b + 70 <= el.scrollTop + el.clientHeight - headOf(el) - (wide ? 0 : 90) ? b + 14 : el.scrollTop + 10;
    const act = (fn: () => void) => () => { setSel(''); fn(); };
    return <div class="hmenu" style={{ top: px(y), ...box }}><div role="toolbar" aria-label={held.ev.title || t('untitled')}><button type="button" onClick={act(() => set({ clip: held, snack: null }))}>{t('copy')}</button><button type="button" onClick={act(() => duplicate(held))}>{t('dup')}</button><button type="button" class="danger" onClick={act(() => removeOcc(held))}>{t('del')}</button></div></div>;
  };
  /** While an event is held, a tap anywhere else only lets go of it. */
  const letGo = (e: MouseEvent) => {
    const n = e.target as HTMLElement;
    if (!sel || n.closest('.hmenu')) return;
    if (justDragged()) { e.stopPropagation(); return; }
    if (!n.closest('.ev.held')) e.stopPropagation();
    setSel('');
  };
  const column = (d: number, at?: { left: string; width: string }, off = false) => (
      <div key={d} inert={off} class={'col' + (wd(d) > 4 ? ' we' : '') + (d === td ? ' now' : '')} data-day={d} style={{ '--hh': px(HH), ...at }}
        onClick={(e) => { if (justDragged()) return; const y = e.clientY - e.currentTarget.getBoundingClientRect().top, s = d + Math.max(0, Math.min(23 * 60, Math.floor((y / HH) * 2) * 30)) * MIN; tapSlot({ start: s, end: s + HOUR, allDay: false }); }}>
        {held && d === hd && <Handles o={held} d={d} HH={HH} boxes={layout(occs.filter((o) => !long(o) && o.start < d + DAY && (o.end > d || o.start >= d)), d, least)} drag={drag} />}
        {layout(occs.filter((o) => !long(o) && o.start < d + DAY && (o.end > d || o.start >= d)), d, least).map(({ o, s, e, col, of }) => {
          const h = ((e - s) / 60) * HH - 2, when = ghost?.key === o.key || n === 1 || (wide && of === 1) ? `${fTime(o.start)} – ${fTime(o.end)}` : fTime(o.start);
          // The title comes first and always has a line. The time stands to its right, or below it, if there is room for both;
          // then the place, then the video call.
          const spot = placeName(o.ev.location), call = o.ev.video_url ? readCall(o.ev.video_url)?.service || t('video') : '', day = n === 1, low = h < (day ? 24 : 22);
          const lh = low ? (day ? 16 : 14) : day ? 19 : 16, sub = day ? 17 : 15, free = h - (h < 60 ? 5 : 8), extra = [spot, call].filter(Boolean).slice(0, Math.max(0, Math.floor((free - lh + 1) / sub)));
          const head = free - extra.length * sub + 1, lines = Math.max(1, Math.floor((head - sub) / lh)), cap = head >= lines * lh + sub ? lines * lh + sub : lines * lh;
          return (
            <button type="button" key={o.key} class={`ev ${colorOf(o)}${ghost?.key === o.key ? ' drag' : ''}${sel === o.key ? ' held' : ''}${free < lh + sub - 1 ? ' tiny' : ''}${low ? ' low' : ''}${h < 60 ? ' snug' : ''}${n === 1 ? ' big' : ''}`} style={{ top: px((s / 60) * HH + 1), height: px(h), left: `${(col / of) * 100}%`, width: `calc(${100 / of}% - 3px)` }} aria-label={label(o)}
              onClick={(ev) => { ev.stopPropagation(); open(o)(); }} onPointerDown={drag(o, 'move', true)} onContextMenu={(ev) => ev.preventDefault()}>
              <span class="evh" style={{ maxHeight: px(cap) }}><b class={lines === 1 ? 'l1' : ''} style={{ WebkitLineClamp: lines }}><Ic o={o} s={14} />{o.ev.title || t('untitled')}</b><span class="evt">{when}</span></span>
              {extra.map((x, i) => <span key={i} class="lo">{x}</span>)}
              {can(o) && o.end <= d + DAY && h > 20 && <i class="rs" onPointerDown={drag(o, 'resize', true)} />}
            </button>
          );
        })}
        {d === td && <div class="nowline" style={{ top: px(((tick - d) / HOUR) * HH) }} />}
      </div>
  );
  return { base, occs, ghost, setSel, td, drag, menu, letGo, column };
}
const Hours = ({ HH }: { HH: number }) => <div class="gut">{Array.from({ length: 23 }, (_, i) => <span key={i} style={{ top: px((i + 1) * HH) }}>{String(i + 1).padStart(2, '0')}:00</span>)}</div>;
const DayName = ({ d, td, at, off }: { d: number; td: number; at?: { left: string; width: string }; off?: boolean }) => <button type="button" style={at} inert={off} class={'gd' + (d === td ? ' now' : '') + (holidayOn(d) ? holText() : '')} aria-label={f(d, { weekday: 'long', day: 'numeric', month: 'long' })} onClick={() => set({ date: d, view: 'day' })}><small>{fWd(d)}</small><b>{new Date(d).getUTCDate()}</b></button>;
function Grid({ date, n, wide, active }: { date: number; n: number; wide: boolean; active: boolean }) {
  const start = date, days = Array.from({ length: n }, (_, i) => start + i * DAY), HH = wide ? 54 : ui.hour, lead = useRef(active);
  lead.current = active;
  const ref = useRef<HTMLDivElement>(null), { base, occs, ghost, setSel, td, drag, menu, letGo, column } = useDays({ ref, days, n, wide, HH });
  const top = bars(days, sortDay(occs.filter(long))), rows = Math.max(0, ...top.map((x) => x.lane + 1));
  const early = base.some((o) => !long(o) && days.some((d) => o.end > d && o.start < d + 6 * HOUR)), first = useRef(0), from = useRef(0);
  first.current = early ? 0 : 6 * HH - 10;
  useLayoutEffect(() => { if (!moved) { const el = ref.current!; el.scrollTop = first.current; from.current = el.scrollTop; } }, [early]);
  // While two fingers change the height, the time between them stays where it is.
  const was = useRef(HH);
  useLayoutEffect(() => { if (was.current === HH) return; was.current = HH; const el = ref.current!; el.scrollTop = grip.hour * HH - grip.y; if (lead.current) { moved = true; keepScroll = el.scrollTop; } }, [HH]);
  useEffect(() => { if (!active) setSel(''); }, [active]);
  useLayoutEffect(() => {
    const el = ref.current!;
    if (moved) el.scrollTop = keepScroll;
    // All pages show the same hours; the one in front leads.
    const s = () => {
      if (!lead.current || (!moved && Math.abs(el.scrollTop - from.current) < 2)) return;
      moved = true; keepScroll = el.scrollTop;
      for (const b of bodies.keys()) if (b !== el) b.scrollTop = keepScroll;
    };
    bodies.set(el, () => { if (!lead.current) { el.scrollTop = first.current; from.current = el.scrollTop; } });
    el.addEventListener('scroll', s, { passive: true });
    return () => { bodies.delete(el); el.removeEventListener('scroll', s); };
  }, []);
  return (
    <div class={'grid n' + n} role="group" aria-label={n === 1 ? f(start, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : undefined}>
      {n > 1 && <div class="ghead">
        <span class="gut kw">{n === 7 ? `${t('kw')} ${weekNo(start)}` : ''}</span>
        {days.map((d) => <DayName key={d} d={d} td={td} />)}
      </div>}
      <div class="allday" style={{ height: px(rows * 24 + 5) }}>
        <span class="gut">{rows > 0 && <small>{t('allDay')}</small>}</span>
        <div class="adbox">
          {days.map((d) => <div key={d} class={'adc' + (wd(d) > 4 ? ' we' : '')} data-day={d} onClick={() => !justDragged() && tapSlot({ start: d, end: d + DAY, allDay: true })} />)}
          {top.map((x) => {
            const st = { left: `calc(${(x.a / n) * 100}% + 1px)`, width: `calc(${((x.b - x.a + 1) / n) * 100}% - 4px)`, top: px(x.lane * 24 + 1) };
            return x.occ ? <button type="button" key={x.occ.key} class={`chip ${colorOf(x.occ)}${x.cutL ? ' cl' : ''}${x.cutR ? ' cr' : ''}${ghost?.key === x.occ.key ? ' drag' : ''}`} style={st} aria-label={label(x.occ)} onClick={open(x.occ)} onPointerDown={drag(x.occ, 'move', false)}><Ic o={x.occ} s={14} />{x.occ.ev.title || t('untitled')}</button> : <div key={'h' + x.a} class={'chip ' + holColor()} style={st} title={x.hol}>{x.hol}</div>;
          })}
        </div>
      </div>
      <div class="gscroll" ref={ref}>
        <div class="gbody" style={{ height: px(24 * HH) }} onClickCapture={letGo}>
          {menu()}
          <Hours HH={HH} />
          {days.map((d) => column(d))}
        </div>
      </div>
    </div>
  );
}

/**
 * Two or three days on phones: one long row of days that slides under the finger and rests on any day. A single box
 * scrolls both ways, so the hours and the days never drift apart; the names of the days and the hours stick to its edges.
 */
const SPAN_MID = 400, AHEAD = 4;
function Slide({ date, n }: { date: number; n: number }) {
  const ref = useRef<HTMLDivElement>(null), [, W] = useSize(ref), HH = ui.hour, anchor = useRef(date), no = (d: number) => SPAN_MID + (d - anchor.current) / DAY;
  if (Math.abs(no(date) - SPAN_MID) > SPAN_MID - 30) anchor.current = date;
  // Whole pixels for a day, so that every resting place is exact. What is left over goes to the hours.
  const k = no(date), dw = Math.floor((W - 46) / n), gut = W - dw * n, dayAt = (i: number) => anchor.current + (i - SPAN_MID) * DAY;
  const [at] = useEndless({ ref, axis: 'x', size: W ? dw : 0, first: k, base: anchor.current, jump: ui.jump, near: n, onUser: (pos) => {
    const p = Math.round(pos);
    if (p !== no(ui.date)) { moved = true; keepScroll = ref.current!.scrollTop; set({ date: dayAt(p) }); }
    return p;
  } });
  // Bars keep their line while the days slide, so they are laid out for whole weeks around the visible days.
  const a0 = monday(dayAt(at - AHEAD)), days = Array.from({ length: Math.ceil((dayAt(at + n + AHEAD) - a0) / DAY / 7 + 0.01) * 7 }, (_, i) => a0 + i * DAY);
  const { base, occs, ghost, setSel, td, drag, menu, letGo, column } = useDays({ ref, days, n, wide: false, HH });
  const from = at - AHEAD, shown = Array.from({ length: n + 2 * AHEAD }, (_, i) => from + i), off = (i: number) => i < k || i >= k + n, place = (i: number, l = 1) => ({ left: px(gut + i * dw), width: px(l * dw) });
  const shift = no(a0), all = bars(days, sortDay(occs.filter(long))).map((x) => ({ ...x, a: x.a + shift, b: x.b + shift })), rows = Math.max(0, ...all.filter((x) => x.b >= at && x.a < Math.max(at, k) + n).map((x) => x.lane + 1));
  const early = base.some((o) => !long(o) && Array.from({ length: n }, (_, i) => date + i * DAY).some((d) => o.end > d && o.start < d + 6 * HOUR)), rest = useRef(0);
  const opened = useRef(false);
  useLayoutEffect(() => {
    // Left alone once the hours were chosen by hand: setting them would stop a swipe that is still running.
    const el = ref.current!, to = moved ? keepScroll : early ? 0 : 6 * HH - 10, x = k * dw, way = Math.abs(el.scrollLeft - x);
    if (!W || (moved && opened.current)) return;
    opened.current = true; rest.current = to;
    if (Math.abs(el.scrollTop - to) < 1) return;
    // On the way to another day, both directions go together, or the one would stop the other.
    if (way > 1 && way <= n * dw + 1 && !still()) el.scrollTo({ left: x, top: to, behavior: 'smooth' }); else el.scrollTop = to;
  }, [W > 0, early, ui.jump]);
  const was = useRef(HH);
  useLayoutEffect(() => { if (was.current === HH) return; was.current = HH; const el = ref.current!; el.scrollTop = grip.hour * HH - grip.y; moved = true; keepScroll = el.scrollTop; }, [HH]);
  useEffect(() => { const el = ref.current!, s = () => { if (moved || Math.abs(el.scrollTop - rest.current) >= 2) { moved = true; keepScroll = el.scrollTop; } }; el.addEventListener('scroll', s, { passive: true }); return () => el.removeEventListener('scroll', s); }, []);
  useEffect(() => setSel(''), [date]);
  // Days come to rest only after a swipe sideways. With the resting places on, Chrome also goes on by a day when the hours are swiped.
  useEffect(() => {
    const el = ref.current!;
    let p: [number, number] | null = null, timer = 0, down = false;
    const on = () => { clearTimeout(timer); el.style.scrollSnapType = ''; }, later = () => { clearTimeout(timer); if (!down && el.style.scrollSnapType) timer = window.setTimeout(on, 160); };
    const upright = (dx: number, dy: number) => { if (Math.abs(dy) > Math.abs(dx)) { clearTimeout(timer); el.style.scrollSnapType = 'none'; } else on(); };
    const start = (e: TouchEvent) => { down = true; clearTimeout(timer); p = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; };
    const move = (e: TouchEvent) => { if (!p) return; const dx = e.touches[0].clientX - p[0], dy = e.touches[0].clientY - p[1]; if (Math.hypot(dx, dy) < 4) return; p = null; upright(dx, dy); };
    const end = (e: TouchEvent) => { down = e.touches.length > 0; later(); }, wheel = (e: WheelEvent) => { upright(e.deltaX, e.deltaY); later(); };
    const list: [string, (e: never) => void][] = [['touchstart', start], ['touchmove', move], ['touchend', end], ['touchcancel', end], ['wheel', wheel], ['scroll', later]];
    for (const [k, f] of list) el.addEventListener(k, f as EventListener, { passive: true });
    return () => { clearTimeout(timer); for (const [k, f] of list) el.removeEventListener(k, f as EventListener); };
  }, []);
  return (
    <div class="pages gscroll slide" ref={ref} style={{ '--gut': px(gut) }}>{W > 0 && <div class="broad" style={{ width: px(gut + 2 * SPAN_MID * dw) }}>
      <Stops from={0} to={2 * SPAN_MID - n + 1} w={dw} />
      <div class="shead">
        <div class="ghead"><span class="gut" />{shown.map((i) => <DayName key={dayAt(i)} d={dayAt(i)} td={td} at={place(i)} off={off(i)} />)}</div>
        <div class="allday" style={{ height: px(rows * 24 + 5) }}>
          <span class="gut">{rows > 0 && <small>{t('allDay')}</small>}</span>
          {shown.map((i) => { const d = dayAt(i); return <div key={d} class={'adc' + (wd(d) > 4 ? ' we' : '')} data-day={d} style={place(i)} onClick={() => !justDragged() && tapSlot({ start: d, end: d + DAY, allDay: true })} />; })}
          {all.filter((x) => x.b >= from && x.a < from + shown.length).map((x) => {
            // The title of a long event stays in view: its bar begins at the first visible day.
            const a = x.b >= at ? Math.max(x.a, at) : x.a, cl = x.cutL || a > x.a, st = { left: px(gut + a * dw + 1), width: px((x.b - a + 1) * dw - 4), top: px(x.lane * 24 + 1) };
            return x.occ ? <button type="button" key={x.occ.key} inert={x.b < k || x.a >= k + n} class={`chip ${colorOf(x.occ)}${cl ? ' cl' : ''}${x.cutR ? ' cr' : ''}${ghost?.key === x.occ.key ? ' drag' : ''}`} style={st} aria-label={label(x.occ)} onClick={open(x.occ)} onPointerDown={drag(x.occ, 'move', false)}><Ic o={x.occ} s={14} />{x.occ.ev.title || t('untitled')}</button> : <div key={'h' + x.a} class={'chip ' + holColor()} style={st} title={x.hol}>{x.hol}</div>;
          })}
        </div>
      </div>
      <div class="gbody" style={{ height: px(24 * HH) }} onClickCapture={letGo}>
        <Hours HH={HH} />
        {menu({ left: px(k * dw), right: 'auto', width: px(W) })}
        {shown.map((i) => column(dayAt(i), place(i), off(i)))}
      </div>
    </div>}</div>
  );
}

export function MiniMonth({ month, sel, busy, onDay, title, min = -Infinity, rows: fixed }: { month: number; sel?: number; busy?: Map<number, number>; onDay: (d: number) => void; title?: string; min?: number; rows?: number }) {
  const start = monday(month), rows = fixed ?? Math.ceil((wd(month) + (month1(month, 1) - month) / DAY) / 7), td = today();
  return (
    <div class="mini">
      {title && <button type="button" class="mt" onClick={() => set({ date: month, view: 'month' })}>{title}</button>}
      <div class="mg">
        {Array.from({ length: 7 }, (_, i) => <span key={i} class="mw" aria-hidden="true">{f(start + i * DAY, { weekday: 'narrow' })}</span>)}
        {Array.from({ length: rows * 7 }, (_, i) => {
          const d = start + i * DAY, out = month1(d) !== month, k = busy && !out ? Math.min(2, busy.get(d) ?? 0) : 0;
          if (out && busy) return <span key={d} class="md" />;
          return <button type="button" key={d} disabled={d < min} class={`md h${k}${out ? ' out' : ''}${d === td ? ' now' : ''}${d === sel ? ' sel' : ''}${holidayOn(d) ? holText() : ''}`} aria-label={f(d, { day: 'numeric', month: 'long', year: 'numeric' }) + (busy?.get(d) ? `, ${busy.get(d)}` : '')} onClick={() => onDay(d)}>{new Date(d).getUTCDate()}</button>;
        })}
      </div>
    </div>
  );
}
const Y0 = 1950, YEARS = 150;
export function Year({ date }: { date: number }) {
  const y = new Date(date).getUTCFullYear(), ref = useRef<HTMLDivElement>(null), [h, setH] = useState(0);
  // Every year is drawn with the same height, so one measured block gives the place of all the others.
  useLayoutEffect(() => { const el = ref.current!, m = () => setH((el.querySelector('.year') as HTMLElement)?.offsetHeight ?? 0), r = new ResizeObserver(m); r.observe(el); m(); return () => r.disconnect(); }, []);
  const [at] = useEndless({ ref, axis: 'y', size: h, first: y - Y0, jump: ui.jump, near: 1.5, onUser: (pos) => {
    const n = Y0 + Math.floor(pos + (ref.current!.clientHeight * 0.45) / h), c = new Date(ui.date).getUTCFullYear();
    if (n !== c) set({ date: inside(Date.UTC(n, 0, 1), Date.UTC(n + 1, 0, 1)) });
    return n - Y0;
  } });
  // On a phone a year is taller than the screen: open it at the current month.
  useLayoutEffect(() => { const el = ref.current!, m = el.querySelector(`[data-year="${y}"]`)?.querySelectorAll<HTMLElement>('.mini')[new Date(date).getUTCMonth()]; if (h && m && m.offsetTop + m.offsetHeight > el.clientHeight) el.scrollTop += m.offsetTop - 60; }, [h > 0]);
  const list = h ? Array.from({ length: Math.ceil((ref.current?.clientHeight ?? 0) / h) + 2 }, (_, i) => at - 1 + i).filter((k) => k >= 0 && k < YEARS) : [y - Y0];
  return <div class="years" ref={ref}><div class="tall" style={{ height: px(YEARS * h) }}>{list.map((k) => <YearBlock key={k} y={Y0 + k} top={k * h} />)}</div></div>;
}
function YearBlock({ y, top }: { y: number; top: number }) {
  const v = store.version;
  const busy = useMemo(() => {
    const m = new Map<number, number>(), a = Date.UTC(y, 0, 1), b = Date.UTC(y + 1, 0, 1);
    for (const o of store.occurrences(a, b)) for (let d = Math.max(a, dayOf(o.start)); d <= Math.min(b - DAY, lastDay(o)); d += DAY) m.set(d, (m.get(d) ?? 0) + 1);
    return m;
  }, [y, v]);
  return <section class="year" data-year={y} style={{ top: px(top) }}><h2>{y}</h2>{Array.from({ length: 12 }, (_, i) => { const m = Date.UTC(y, i, 1); return <MiniMonth key={m} month={m} busy={busy} rows={6} title={f(m, { month: 'long' })} onDay={(d) => set({ date: d, view: 'day' })} />; })}</section>;
}
