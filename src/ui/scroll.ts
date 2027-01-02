// Long lists of weeks, days or years. Only the visible part exists; everything has a fixed place, so nothing jumps.
import { type RefObject } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';

/**
 * `first` is the index the chosen date belongs to and `size` the pixels per item. A change of `first` from outside
 * scrolls there. Scrolling by hand calls `onUser`, which updates the date and returns the index that goes with it.
 * Once it has come to a stop, `rest` may name an index close by where the list should stand instead.
 */
export function useEndless({ ref, axis, size, first, base = 0, jump, near, onUser, rest }: { ref: RefObject<HTMLElement | null>; axis: 'x' | 'y'; size: number; first: number; base?: number; jump: number; near: number; onUser: (pos: number) => number; /** Gets where the list stands and where it stood before. */ rest?: (pos: number, from: number) => number | null }) {
  const [at, setAt] = useState(first), last = useRef({ first: NaN, size: 0, base, jump }), cb = useRef(onUser), calm = useRef(rest), drawn = useRef(at);
  cb.current = onUser; calm.current = rest; drawn.current = at;
  // `pos` is where the list stands and `goal` where it is being sent, both in items. They outlive a change of size, which
  // the browser's own scroll position doesn't. `held` means that nothing but the person may move the list.
  const pos = useRef(first), goal = useRef<number | null>(null), held = useRef(false), box = useRef(''), timer = useRef(0);
  const prop = axis === 'x' ? 'scrollLeft' : 'scrollTop';
  const measure = (el: HTMLElement) => `${el.clientWidth} ${el.clientHeight}`;

  /**
   * Puts the list at an item and keeps it there until the items around it are drawn. Until then Safari would snap to the
   * outermost old page. That looks like a scroll by hand, which brings new pages, and so on without end.
   */
  const place = (el: HTMLElement, to: number) => {
    clearTimeout(timer.current);
    pos.current = goal.current = to; held.current = axis === 'x';
    if (held.current) el.style.scrollSnapType = 'none';
    el[prop] = to * last.current.size; setAt(Math.floor(to + 0.001));
    const settle = () => {
      const { size } = last.current;
      if (held.current && goal.current !== null) {
        if (Math.abs(el[prop] - goal.current * size) >= 1) el[prop] = goal.current * size;
        if (drawn.current !== Math.floor(goal.current + 0.001)) { timer.current = window.setTimeout(settle, 30); return; }
      } else if (goal.current !== null) pos.current = el[prop] / size;
      el.style.scrollSnapType = '';
      timer.current = window.setTimeout(() => { goal.current = null; held.current = false; }, 60);
    };
    timer.current = window.setTimeout(settle, 90);
  };

  const glide = (el: HTMLElement, to: number) => {
    clearTimeout(timer.current); el.style.scrollSnapType = ''; goal.current = to;
    timer.current = window.setTimeout(() => { goal.current = null; pos.current = el[prop] / last.current.size; }, 1200);
    el.scrollTo({ [axis === 'x' ? 'left' : 'top']: to * last.current.size, behavior: 'smooth' });
  };

  useLayoutEffect(() => {
    const el = ref.current, l = last.current;
    if (!el || !size) return;
    last.current = { first, size, base, jump };
    if (l.size && l.size !== size && l.first === first && l.base === base) { const to = goal.current ?? pos.current; place(el, axis === 'x' ? Math.round(to) : to); return; }
    if (l.first === first && l.size === size && l.base === base && l.jump === jump) return;
    const to = first * size, smooth = l.size === size && l.base === base && !held.current && Math.abs(el[prop] - to) <= near * size + 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!smooth) place(el, first);
    else if (Math.abs(el[prop] - to) >= 1) glide(el, first);
  }, [first, size, base, jump]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !size) return;
    // Scrolling by hand has stopped when nothing has moved for a moment and no finger is down.
    let wait = 0, from: number | null = null, down = false;
    const stopped = () => {
      wait = 0;
      if (down) return;
      const began = from;
      from = null;
      if (began === null || goal.current !== null || !calm.current) return;
      const to = calm.current(pos.current, began);
      if (to === null || Math.abs(el[prop] - to * size) < 1) return;
      last.current.first = cb.current(to);
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) place(el, to); else glide(el, to);
    };
    const later = () => { clearTimeout(wait); wait = window.setTimeout(stopped, 160); };
    const scroll = () => {
      // The space has changed and the list not yet: this is the browser moving things, not the person.
      if (measure(el) !== box.current) return;
      const x = el[prop], g = goal.current;
      if (g !== null && held.current) { if (Math.abs(x - g * size) >= 1) el[prop] = g * size; return; }
      if (g === null) { from ??= pos.current; later(); }
      setAt(Math.floor(x / size + 0.001)); pos.current = x / size;
      if (g !== null) { if (Math.abs(x - g * size) < 2) { goal.current = null; pos.current = g; } return; }
      last.current.first = cb.current(x / size);
    };
    const resized = new ResizeObserver(() => {
      const b = measure(el), was = box.current;
      box.current = b;
      // Also when the size of an item stays the same, for example if only the height changes, Safari snaps again.
      if (was && was !== b && axis === 'x') place(el, Math.round(goal.current ?? pos.current));
    });
    box.current = measure(el); resized.observe(el);
    const free = () => { goal.current = null; held.current = false; };
    const touch = (e: TouchEvent) => { down = e.touches.length > 0; if (!down && from !== null) later(); };
    const touches = ['touchstart', 'touchend', 'touchcancel'] as const;
    for (const n of touches) el.addEventListener(n, touch, { passive: true });
    el.addEventListener('scroll', scroll, { passive: true }); el.addEventListener('wheel', free, { passive: true }); el.addEventListener('touchstart', free, { passive: true });
    return () => { clearTimeout(wait); for (const n of touches) el.removeEventListener(n, touch); resized.disconnect(); el.removeEventListener('scroll', scroll); el.removeEventListener('wheel', free); el.removeEventListener('touchstart', free); };
  }, [size]);
  useLayoutEffect(() => () => clearTimeout(timer.current), []);
  return [at, (to: number) => { if (ref.current && !held.current) place(ref.current, to); }] as const;
}
