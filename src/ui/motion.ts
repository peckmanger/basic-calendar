// Movement between views on phones: a day opens out of its week, and pinching goes from day to three days to month.
import { stopDrag } from './drag.ts';
import { set, SPAN, ui, type View } from './state.ts';

const EASE = 'cubic-bezier(.32,.72,0,1)';
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches || !Element.prototype.animate;
const SCROLLERS = '.weeks, .pages, .gscroll, .allday';
/** What the next view does when it appears; called once it is in the page. */
let enter: ((main: HTMLElement) => void) | null = null;
export function entered(main: HTMLElement | null) { const f = enter; enter = null; if (main && f) f(main); }

/** A picture of the current view that stays on top while the next one appears below it. */
function picture(main: HTMLElement, clip = '') {
  const r = main.getBoundingClientRect(), box = document.createElement('div'), copy = main.cloneNode(true) as HTMLElement;
  box.className = 'phone ghost';
  box.inert = true;
  box.setAttribute('aria-hidden', 'true');
  Object.assign(box.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  copy.style.cssText = `position:absolute;inset:0;${clip && `clip-path:${clip};`}`;
  copy.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id'));
  box.append(copy);
  document.body.append(box);
  const now = main.querySelectorAll<HTMLElement>(SCROLLERS);
  copy.querySelectorAll<HTMLElement>(SCROLLERS).forEach((x, i) => { x.style.scrollSnapType = 'none'; x.scrollTop = now[i].scrollTop; x.scrollLeft = now[i].scrollLeft; });
  return { copy, gone: () => box.remove() };
}
const play = (el: Element | null | undefined, from: Keyframe, to: Keyframe, ms: number) => el?.animate([from, to], { duration: ms, easing: EASE, fill: 'backwards' });
const last = (el: Element, from: Keyframe, to: Keyframe, ms: number, done: () => void) => { el.animate([from, to], { duration: ms, easing: EASE, fill: 'forwards' }).onfinish = done; setTimeout(done, ms + 200); };

/** Opens a day from the month: its week moves to the top, what was above and below makes way. */
export function openDay(date: number, el: Element | null) {
  const main = document.querySelector<HTMLElement>('main'), row = el?.closest('.wk');
  if (!main || !row || innerWidth >= 900 || still()) return set({ date, view: 'day' });
  const m = main.getBoundingClientRect(), y = Math.max(0, Math.min(m.height - 60, row.getBoundingClientRect().top - m.top)), ms = 380;
  const above = picture(main, `inset(0 0 ${m.height - y}px 0)`), below = picture(main, `inset(${y}px 0 0 0)`);
  last(above.copy, { transform: 'none' }, { transform: `translateY(${-y}px)` }, ms, above.gone);
  last(below.copy, { transform: 'none', opacity: 1 }, { transform: `translateY(${Math.round((m.height - y) * 0.6)}px)`, opacity: 0 }, ms, below.gone);
  enter = (next) => {
    play(next.querySelector('.strip'), { transform: `translateY(${y}px)` }, { transform: 'none' }, ms);
    play(next.querySelector('.pages'), { transform: `translateY(${y}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }, ms);
  };
  set({ date, view: 'day' });
}

/** Set while a view opens that should show the same hours as the one before. */
export const hours = { keep: false };
/** Goes to a view with more days, starting from the size the fingers have given the current one. */
function zoomOut(view: View, size: number) {
  const main = document.querySelector<HTMLElement>('main'), a = SPAN[ui.view], b = SPAN[view];
  hours.keep = !!b;
  if (!main || still()) return set({ view });
  const p = picture(main), ms = 320, begin = size === 1 ? 'none' : `scale(${size})`;
  main.style.transform = '';
  if (b) {
    // The day keeps its left edge beside the hours and gets narrower.
    p.copy.style.transformOrigin = '46px 0';
    last(p.copy, { transform: begin, opacity: 1 }, { transform: `scaleX(${a / b})`, opacity: 0 }, ms, p.gone);
  } else last(p.copy, { transform: begin, opacity: 1 }, { transform: 'scale(.8)', opacity: 0 }, ms, p.gone);
  enter = (next) => { next.style.transformOrigin = b ? '46px 0' : '50% 40%'; play(next, { transform: b ? 'scaleX(1.6)' : 'scale(1.15)', opacity: 0 }, { transform: 'none', opacity: 1 }, ms); };
  set({ view });
}

/** Two fingers together: from the day to three days, and from there to the month. */
export function pinch(body: HTMLElement): () => void {
  let from = 0, size = 1;
  const gap = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
  const main = () => body.querySelector<HTMLElement>('main');
  const start = (e: TouchEvent) => {
    if (e.touches.length !== 2 || innerWidth >= 900 || !SPAN[ui.view]) { from = 0; return; }
    e.preventDefault();
    stopDrag();
    from = gap(e); size = 1;
  };
  const move = (e: TouchEvent) => {
    if (!from || e.touches.length !== 2) return;
    e.preventDefault();
    const r = gap(e) / from, m = main();
    size = 1 - Math.max(0, Math.min(0.12, (1 - r) * 0.35));
    if (m && !still()) { m.style.transformOrigin = '50% 40%'; m.style.transform = size === 1 ? '' : `scale(${size})`; }
    if (r < 0.72) { from = 0; zoomOut(ui.view === 'd3' ? 'month' : 'd3', size); }
  };
  const end = () => {
    if (!from) return;
    from = 0;
    const m = main();
    if (m && size !== 1) { m.style.transform = ''; if (!still()) play(m, { transform: `scale(${size})` }, { transform: 'none' }, 200); }
  };
  const no = (e: Event) => e.preventDefault();
  body.addEventListener('touchstart', start, { passive: false }); body.addEventListener('touchmove', move, { passive: false }); body.addEventListener('touchend', end); body.addEventListener('touchcancel', end);
  body.addEventListener('gesturestart', no);
  return () => { body.removeEventListener('touchstart', start); body.removeEventListener('touchmove', move); body.removeEventListener('touchend', end); body.removeEventListener('touchcancel', end); body.removeEventListener('gesturestart', no); };
}
