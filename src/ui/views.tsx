import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { f, fTime, fWd, t } from '../lib/i18n.ts';
import { store } from '../lib/store.ts';
import type { Occ } from '../lib/types.ts';
import { DAY, dayOf, HOUR, MIN, monday, month1, now, today, wd, weekNo } from '../lib/util.ts';
import { type Ghost, justDragged, startDrag } from './drag.ts';
import { colorOf, holidayOn, moveOcc, push, set, tapSlot, ui } from './state.ts';

const px = (n: number) => n + 'px';
const open = (occ: Occ) => () => { if (!justDragged()) push({ k: 'details', occ }); };
const label = (o: Occ) => `${o.ev.title || t('untitled')}, ${f(o.start, { weekday: 'long', day: 'numeric', month: 'long' })}${o.allDay ? ', ' + t('allDay') : `, ${fTime(o.start)} – ${fTime(o.end)}`}`;
const can = (o: Occ) => store.canEdit(o.ev.calendar_id);
const long = (o: Occ) => o.allDay || o.end - o.start >= DAY;
const lastDay = (o: Occ) => Math.max(dayOf(o.start), dayOf(o.end - 1));
const withGhost = (l: Occ[], g: Ghost | null) => (g ? l.map((o) => (o.key === g.key ? { ...o, start: g.start, end: g.end } : o)) : l);

function useNow() {
  const [n, setN] = useState(now);
  useEffect(() => { const i = setInterval(() => setN(now()), 20000); return () => clearInterval(i); }, []);
  return n;
}

interface Bar { occ: Occ | null; hol?: string; a: number; b: number; lane: number; cutL: boolean; cutR: boolean }
/** Packs day-spanning events and holidays of a row of days into lanes. */
function bars(days: number[], occs: Occ[]): Bar[] {
  const from = days[0], n = days.length, out: Bar[] = [], used: boolean[][] = [];
  const place = (a: number, b: number) => { let l = 0; for (;; l++) { used[l] ??= []; let free = true; for (let i = a; i <= b; i++) if (used[l][i]) free = false; if (free) { for (let i = a; i <= b; i++) used[l][i] = true; return l; } } };
  days.forEach((d, i) => { const h = holidayOn(d); if (h) out.push({ occ: null, hol: h, a: i, b: i, lane: place(i, i), cutL: false, cutR: false }); });
  for (const o of occs) {
    const a = Math.round((dayOf(o.start) - from) / DAY), b = Math.round((lastDay(o) - from) / DAY);
    if (b < 0 || a >= n) continue;
    const x = Math.max(0, a), y = Math.min(n - 1, b);
    out.push({ occ: o, a: x, b: y, lane: place(x, y), cutL: a < 0, cutR: b >= n });
  }
  return out;
}
const sortDay = (l: Occ[]) => [...l].sort((a, b) => +long(b) - +long(a) || (long(a) ? b.end - b.start - (a.end - a.start) : 0) || a.start - b.start);

export function Month({ date, wide }: { date: number; wide: boolean }) {
  const first = month1(date), start = monday(first), rows = Math.ceil((wd(first) + (month1(date, 1) - first) / DAY) / 7);
  const ref = useRef<HTMLDivElement>(null), [h, setH] = useState(0), [ghost, setGhost] = useState<Ghost | null>(null);
  useLayoutEffect(() => { const el = ref.current!, r = new ResizeObserver(() => setH(el.clientHeight)); r.observe(el); setH(el.clientHeight); return () => r.disconnect(); }, []);
  const occs = sortDay(withGhost(store.occurrences(start, start + rows * 7 * DAY), ghost));
  const lane = wide ? 21 : 18, head = wide ? 32 : 29, max = Math.max(1, Math.floor((h / rows - head - 2) / lane)), td = today();
  return (
    <div class="month">
      <div class="wds" aria-hidden="true">{Array.from({ length: 7 }, (_, i) => <span key={i}>{wide ? fWd(start + i * DAY) : f(start + i * DAY, { weekday: 'narrow' })}</span>)}</div>
      <div class="weeks" ref={ref}>
        {Array.from({ length: rows }, (_, r) => {
          const days = Array.from({ length: 7 }, (_, i) => start + (r * 7 + i) * DAY), b = bars(days, occs);
          const count = days.map((_, i) => b.filter((x) => x.a <= i && x.b >= i).length);
          const limit = days.map((_, i) => (count[i] > max || b.some((x) => x.a <= i && x.b >= i && x.lane >= max) ? max - 1 : max));
          return (
            <div class="wk" key={r}>
              {days.map((d, i) => {
                const out = month1(d) !== first, hidden = b.filter((x) => x.a <= i && x.b >= i && x.lane >= limit[i]).length;
                return (
                  <div key={d} data-day={d} class={'cell' + (out ? ' out' : '') + (d === td ? ' now' : '') + (holidayOn(d) ? ' hol' : '')} onClick={() => { if (justDragged()) return; if (ui.clip) tapSlot({ start: d, end: d + DAY, allDay: true }); else if (wide) tapSlot({ start: d, end: d + DAY, allDay: true }); else set({ date: d, view: 'day' }); }}>
                    <button type="button" class="dn" aria-label={f(d, { weekday: 'long', day: 'numeric', month: 'long' })} onClick={(e) => { if (ui.clip) return; e.stopPropagation(); set({ date: d, view: 'day' }); }}>{new Date(d).getUTCDate()}</button>
                    {hidden > 0 && <button type="button" class="more" style={{ top: px(head + (max - 1) * lane) }} aria-label={t('moreAria', hidden)} onClick={(e) => { e.stopPropagation(); set({ date: d, view: 'day' }); }}>{t('more', hidden)}</button>}
                  </div>
                );
              })}
              {b.filter((x) => { for (let i = x.a; i <= x.b; i++) if (x.lane >= limit[i]) return false; return true; }).map((x) => {
                const o = x.occ, st = { left: `calc(${(x.a / 7) * 100}% + 2px)`, width: `calc(${((x.b - x.a + 1) / 7) * 100}% - 4px)`, top: px(head + x.lane * lane), height: px(lane - 2) };
                if (!o) return <div key={'h' + x.a} class="chip c-hol" style={st} title={x.hol}>{x.hol}</div>;
                const timed = wide && !long(o);
                return (
                  <button type="button" key={o.key + x.a} class={`chip ${colorOf(o)}${timed ? ' timed' : ''}${x.cutL ? ' cl' : ''}${x.cutR ? ' cr' : ''}${ghost?.key === o.key ? ' drag' : ''}`} style={st} aria-label={label(o)} onClick={open(o)}
                    onPointerDown={(e) => can(o) && startDrag({ occ: store.occurrences(start, start + rows * 7 * DAY).find((z) => z.key === o.key) ?? o, el: e.currentTarget, e, mode: 'move', scroller: null, perPx: 0, onGhost: setGhost, onDrop: (g) => moveOcc(o, g) })}>
                    {timed && <i class="dot" />}{timed && <span class="tm">{fTime(o.start)}</span>}{o.ev.title || t('untitled')}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface Box { o: Occ; s: number; e: number; col: number; of: number }
function layout(list: Occ[], day: number): Box[] {
  const l = list.map((o) => ({ o, s: Math.max(0, (o.start - day) / MIN), e: Math.min(1440, Math.max((o.end - day) / MIN, (o.start - day) / MIN + 20)), col: 0, of: 1 })).sort((a, b) => a.s - b.s || b.e - a.e);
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

let keepScroll: number | null = null;
export function Grid({ date, n, wide }: { date: number; n: number; wide: boolean }) {
  const start = n === 7 ? monday(date) : dayOf(date), days = Array.from({ length: n }, (_, i) => start + i * DAY), HH = wide ? 54 : 58;
  const ref = useRef<HTMLDivElement>(null), [ghost, setGhost] = useState<Ghost | null>(null), tick = useNow(), td = dayOf(tick);
  const base = store.occurrences(start, start + n * DAY), occs = withGhost(base, ghost);
  const top = bars(days, sortDay(occs.filter(long))), rows = Math.max(0, ...top.map((x) => x.lane + 1));
  useLayoutEffect(() => {
    const el = ref.current!;
    el.scrollTop = keepScroll ?? Math.max(0, (days.includes(today()) ? Math.min(((now() - today()) / HOUR) - 2, 16) : 7.6) * HH);
    const s = () => { keepScroll = el.scrollTop; };
    el.addEventListener('scroll', s, { passive: true });
    return () => el.removeEventListener('scroll', s);
  }, []);
  const drag = (o: Occ, mode: 'move' | 'resize', inGrid: boolean) => (e: PointerEvent) => {
    if (!can(o)) return;
    if (mode === 'resize') e.stopPropagation();
    startDrag({ occ: base.find((z) => z.key === o.key) ?? o, el: e.currentTarget as HTMLElement, e, mode, scroller: ref.current, perPx: inGrid ? 60 / HH : 0, onGhost: setGhost, onDrop: (g) => moveOcc(o, g) });
  };
  return (
    <div class={'grid n' + n}>
      <div class="ghead">
        <span class="gut kw">{n === 7 ? `${t('kw')} ${weekNo(start)}` : ''}</span>
        {days.map((d) => (
          <button type="button" key={d} class={'gd' + (d === td ? ' now' : '') + (holidayOn(d) ? ' hol' : '')} aria-label={f(d, { weekday: 'long', day: 'numeric', month: 'long' })} onClick={() => set({ date: d, view: 'day' })}><small>{fWd(d)}</small><b>{new Date(d).getUTCDate()}</b></button>
        ))}
      </div>
      <div class="allday" style={{ height: px(rows * 24 + 5) }}>
        <span class="gut">{rows > 0 && <small>{t('allDay')}</small>}</span>
        <div class="adbox">
          {days.map((d) => <div key={d} class="adc" data-day={d} onClick={() => !justDragged() && tapSlot({ start: d, end: d + DAY, allDay: true })} />)}
          {top.map((x) => {
            const st = { left: `calc(${(x.a / n) * 100}% + 1px)`, width: `calc(${((x.b - x.a + 1) / n) * 100}% - 4px)`, top: px(x.lane * 24 + 1) };
            return x.occ ? <button type="button" key={x.occ.key} class={`chip ${colorOf(x.occ)}${x.cutL ? ' cl' : ''}${x.cutR ? ' cr' : ''}${ghost?.key === x.occ.key ? ' drag' : ''}`} style={st} aria-label={label(x.occ)} onClick={open(x.occ)} onPointerDown={drag(x.occ, 'move', false)}>{x.occ.ev.title || t('untitled')}</button> : <div key={'h' + x.a} class="chip c-hol" style={st} title={x.hol}>{x.hol}</div>;
          })}
        </div>
      </div>
      <div class="gscroll" ref={ref}>
        <div class="gbody" style={{ height: px(24 * HH) }}>
          <div class="gut">{Array.from({ length: 23 }, (_, i) => <span key={i} style={{ top: px((i + 1) * HH) }}>{String(i + 1).padStart(2, '0')}:00</span>)}</div>
          {days.map((d) => (
            <div key={d} class={'col' + (d === td ? ' now' : '')} data-day={d} style={{ backgroundSize: `100% ${HH}px` }}
              onClick={(e) => { if (justDragged()) return; const y = e.clientY - e.currentTarget.getBoundingClientRect().top, s = d + Math.max(0, Math.min(23 * 60, Math.floor((y / HH) * 2) * 30)) * MIN; tapSlot({ start: s, end: s + HOUR, allDay: false }); }}>
              {layout(occs.filter((o) => !long(o) && o.start < d + DAY && (o.end > d || o.start >= d)), d).map(({ o, s, e, col, of }) => {
                const h = ((e - s) / 60) * HH - 2;
                return (
                  <button type="button" key={o.key} class={`ev ${colorOf(o)}${ghost?.key === o.key ? ' drag' : ''}${h < 34 ? ' tiny' : ''}${n === 1 ? ' big' : ''}`} style={{ top: px((s / 60) * HH + 1), height: px(h), left: `${(col / of) * 100}%`, width: `calc(${100 / of}% - 3px)` }} aria-label={label(o)}
                    onClick={(ev) => { ev.stopPropagation(); open(o)(); }} onPointerDown={drag(o, 'move', true)} onContextMenu={(ev) => ev.preventDefault()}>
                    <b>{o.ev.title || t('untitled')}</b>
                    {(h > 34 || of === 1) && <span>{ghost?.key === o.key || n === 1 || wide ? `${fTime(o.start)} – ${fTime(o.end)}` : fTime(o.start)}</span>}
                    {h > 54 && o.ev.location && <span class="lo">{o.ev.location}</span>}
                    {can(o) && o.end <= d + DAY && h > 20 && <i class="rs" onPointerDown={drag(o, 'resize', true)} />}
                  </button>
                );
              })}
              {d === td && <div class="nowline" style={{ top: px(((tick - d) / HOUR) * HH) }} />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function MiniMonth({ month, sel, busy, onDay, title }: { month: number; sel?: number; busy?: Map<number, number>; onDay: (d: number) => void; title?: string }) {
  const start = monday(month), rows = Math.ceil((wd(month) + (month1(month, 1) - month) / DAY) / 7), td = today();
  return (
    <div class="mini">
      {title && <button type="button" class="mt" onClick={() => set({ date: month, view: 'month' })}>{title}</button>}
      <div class="mg">
        {Array.from({ length: 7 }, (_, i) => <span key={i} class="mw" aria-hidden="true">{f(start + i * DAY, { weekday: 'narrow' })}</span>)}
        {Array.from({ length: rows * 7 }, (_, i) => {
          const d = start + i * DAY, out = month1(d) !== month, k = busy && !out ? Math.min(2, busy.get(d) ?? 0) : 0;
          if (out && busy) return <span key={d} />;
          return <button type="button" key={d} class={`md h${k}${out ? ' out' : ''}${d === td ? ' now' : ''}${d === sel ? ' sel' : ''}${holidayOn(d) ? ' hol' : ''}`} aria-label={f(d, { day: 'numeric', month: 'long', year: 'numeric' }) + (busy?.get(d) ? `, ${busy.get(d)}` : '')} onClick={() => onDay(d)}>{new Date(d).getUTCDate()}</button>;
        })}
      </div>
    </div>
  );
}
export function Year({ date }: { date: number }) {
  const y = new Date(date).getUTCFullYear(), v = store.version, ref = useRef<HTMLDivElement>(null);
  const busy = useMemo(() => {
    const m = new Map<number, number>(), a = Date.UTC(y, 0, 1), b = Date.UTC(y + 1, 0, 1);
    for (const o of store.occurrences(a, b)) for (let d = Math.max(a, dayOf(o.start)); d <= Math.min(b - DAY, lastDay(o)); d += DAY) m.set(d, (m.get(d) ?? 0) + 1);
    return m;
  }, [y, v]);
  useLayoutEffect(() => { ref.current?.children[new Date(date).getUTCMonth()]?.scrollIntoView({ block: 'nearest' }); }, []);
  return <div class="year" ref={ref}>{Array.from({ length: 12 }, (_, i) => { const m = Date.UTC(y, i, 1); return <MiniMonth key={m} month={m} busy={busy} title={f(m, { month: 'long' })} onDay={(d) => set({ date: d, view: 'day' })} />; })}</div>;
}
