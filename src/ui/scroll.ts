// Long lists of weeks, days or years. Only the visible part exists; everything has a fixed place, so nothing jumps.
import { type RefObject } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';

/**
 * `first` is the index the chosen date belongs to and `size` the pixels per item. A change of `first` from outside
 * scrolls there. Scrolling by hand calls `onUser`, which updates the date and returns the index that goes with it.
 */
export function useEndless({ ref, axis, size, first, base = 0, jump, near, onUser }: { ref: RefObject<HTMLElement | null>; axis: 'x' | 'y'; size: number; first: number; base?: number; jump: number; near: number; onUser: (pos: number) => number }) {
  const [at, setAt] = useState(first), last = useRef({ first: NaN, size: 0, base, jump }), target = useRef<number | null>(null), timer = useRef(0), cb = useRef(onUser);
  cb.current = onUser;
  const prop = axis === 'x' ? 'scrollLeft' : 'scrollTop';
  useLayoutEffect(() => {
    const el = ref.current, l = last.current;
    if (!el || !size) return;
    last.current = { first, size, base, jump };
    if (l.size && l.size !== size && l.first === first && l.base === base) { el[prop] = (el[prop] / l.size) * size; return; }
    if (l.first === first && l.size === size && l.base === base && l.jump === jump) return;
    const to = first * size, smooth = l.size === size && l.base === base && Math.abs(el[prop] - to) <= near * size + 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (Math.abs(el[prop] - to) < 1) return;
    clearTimeout(timer.current); el.style.scrollSnapType = '';
    if (smooth) { target.current = to; timer.current = window.setTimeout(() => { target.current = null; }, 1200); el.scrollTo({ [axis === 'x' ? 'left' : 'top']: to, behavior: 'smooth' }); }
    else {
      // Only the old pages exist until the next paint. Safari would snap to the outermost of them, which looks like a
      // scroll by hand and never ends, so snapping waits until the new pages are there.
      target.current = to; el.style.scrollSnapType = 'none'; el[prop] = to; setAt(first);
      timer.current = window.setTimeout(() => { if (Math.abs(el[prop] - to) >= 1 && target.current !== null) el[prop] = to; el.style.scrollSnapType = ''; timer.current = window.setTimeout(() => { target.current = null; }, 60); }, 90);
    }
  }, [first, size, base, jump]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !size) return;
    const scroll = () => {
      const x = el[prop];
      setAt(Math.floor(x / size + 0.001));
      if (target.current !== null) { if (Math.abs(x - target.current) < 2) target.current = null; return; }
      last.current.first = cb.current(x / size);
    };
    const free = () => { target.current = null; };
    el.addEventListener('scroll', scroll, { passive: true }); el.addEventListener('wheel', free, { passive: true }); el.addEventListener('touchstart', free, { passive: true });
    return () => { el.removeEventListener('scroll', scroll); el.removeEventListener('wheel', free); el.removeEventListener('touchstart', free); };
  }, [size]);
  return at;
}
