import type { Occ } from '../lib/types.ts';
import { DAY, dayOf, MIN } from '../lib/util.ts';

export interface Ghost { key: string; start: number; end: number }
interface Opts {
  occ: Occ; el: HTMLElement; e: PointerEvent; /** `start` and `resize` move one end. */ mode: 'move' | 'start' | 'resize'; scroller: HTMLElement | null;
  /** Minutes per pixel; 0 when only the day can change. */
  perPx: number;
  onGhost: (g: Ghost | null) => void; onDrop: (g: Ghost) => void;
  /** Starts at once also by touch, for the handles. */
  now?: boolean;
  /** A finger has held the event long enough. */
  onHold?: () => void;
}
let lastDrag = 0, stop: (() => void) | null = null;
/** A second finger ends a drag. */
export const stopDrag = () => stop?.();
export let dragging = false;
/** The click that follows a drag must not open the event. */
export const justDragged = () => Date.now() - lastDrag < 200;

/** The height of what sticks to the top of a scrolling box. */
export const headOf = (el: Element | null | undefined) => el?.querySelector<HTMLElement>('.shead')?.offsetHeight ?? 0;

/** Mouse drags start at once; touch needs a short hold, so that scrolling keeps working. */
export function startDrag({ occ, el, e, mode, scroller, perPx, onGhost, onDrop, now, onHold }: Opts) {
  if (e.button !== 0 || dragging) return;
  const touch = e.pointerType === 'touch', x0 = e.clientX, y0 = e.clientY, top0 = scroller?.scrollTop ?? 0;
  const dayAt = (x: number, y: number) => {
    for (const n of document.elementsFromPoint(x, y)) { if (n.classList.contains('gut')) return null; const d = (n as HTMLElement).dataset?.day; if (d) return +d; }
    return null;
  };
  const grab = dayAt(x0, y0) ?? dayOf(occ.start);
  let live = false, x = x0, y = y0, raf = 0, ghost: Ghost | null = null, hold = 0;

  const update = () => {
    const dMin = perPx ? Math.round(((y - y0 + ((scroller?.scrollTop ?? 0) - top0)) * perPx) / 15) * 15 : 0;
    if (mode === 'start') ghost = { key: occ.key, start: Math.max(dayOf(occ.start), Math.min(occ.start + dMin * MIN, occ.end - 15 * MIN)), end: occ.end };
    else if (mode === 'resize') ghost = { key: occ.key, start: occ.start, end: Math.max(occ.start + 15 * MIN, Math.min(occ.end + dMin * MIN, dayOf(occ.start) + DAY)) };
    else {
      const shift = (dayAt(x, y) ?? (ghost ? dayOf(ghost.start) - dayOf(occ.start) + grab : grab)) - grab;
      let s = occ.start + dMin * MIN;
      const lo = dayOf(occ.start), hi = lo + DAY - 15 * MIN;
      if (perPx) s = Math.max(lo, Math.min(hi, s));
      ghost = { key: occ.key, start: s + shift, end: s + shift + occ.end - occ.start };
    }
    onGhost(ghost);
  };
  const loop = () => {
    if (!live || !scroller) return;
    const r = scroller.getBoundingClientRect(), v = y < r.top + headOf(scroller) + 36 && y < y0 ? -5 : y > r.bottom - 44 && y > y0 ? 5 : 0;
    if (v) { scroller.scrollTop += v; update(); }
    raf = requestAnimationFrame(loop);
  };
  const begin = () => { live = dragging = true; if (touch && !now) onHold?.(); if (touch) navigator.vibrate?.(12); try { el.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } update(); raf = requestAnimationFrame(loop); };
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return;
    x = ev.clientX; y = ev.clientY;
    if (live) { ev.preventDefault(); update(); return; }
    if (Math.hypot(x - x0, y - y0) > (touch ? 9 : 4)) { if (touch) end(); else begin(); }
  };
  const stopScroll = (ev: TouchEvent) => { if (live) ev.preventDefault(); };
  const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape') end(); };
  const end = () => {
    clearTimeout(hold); cancelAnimationFrame(raf); stop = null;
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', end);
    removeEventListener('keydown', esc); document.removeEventListener('touchmove', stopScroll); el.removeEventListener('touchmove', stopScroll);
    if (live) lastDrag = Date.now();
    live = dragging = false;
    onGhost(null);
  };
  const up = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return;
    const g = live ? ghost : null;
    end();
    if (g && (g.start !== occ.start || g.end !== occ.end)) onDrop(g);
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', end);
  addEventListener('keydown', esc);
  document.addEventListener('touchmove', stopScroll, { passive: false });
  // On its way to another day the event is drawn anew. From then on its touches only reach the old element.
  el.addEventListener('touchmove', stopScroll, { passive: false });
  stop = end;
  if (touch && now) begin(); else if (touch) hold = window.setTimeout(begin, 320);
}
