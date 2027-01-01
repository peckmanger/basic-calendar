// Sheets on phones: they come up from the bottom, follow a finger and go down again.
import { type RefObject } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { still } from './motion.ts';

export interface Pull { run: () => void; hint: string }
const small = () => innerWidth < 700;

/** Swiping down or up on a sheet. What can scroll scrolls first; only a swipe that starts at the end of it moves the sheet. */
export function usePull(ref: RefObject<HTMLDialogElement | null>, down?: Pull, up?: Pull) {
  const now = useRef({ down, up });
  now.current = { down, up };
  useEffect(() => {
    const el = ref.current!.querySelector<HTMLElement>('.dlg-in')!, body = el.querySelector<HTMLElement>('.dlg-b')!, hint = el.querySelector<HTMLElement>('.pullh')!;
    let x0 = 0, y0 = 0, y = 0, at = 0, speed = 0, dir = 0, top = false, bottom = false, live = false;
    const back = () => { hint.classList.remove('on'); el.classList.remove('pulled'); if (!el.style.transform) return; el.style.transition = 'transform .28s cubic-bezier(.32,.72,0,1)'; el.style.transform = ''; };
    const start = (e: TouchEvent) => {
      const t = e.target as HTMLElement;
      if (live) { live = false; back(); }
      if (e.touches.length !== 1 || !small() || t.closest('.pop, .places, textarea')) return;
      const head = !!t.closest('.dlg-h, .grab');
      top = head || body.scrollTop <= 0; bottom = head || body.scrollTop + body.clientHeight >= body.scrollHeight - 1;
      x0 = e.touches[0].clientX; y0 = y = e.touches[0].clientY; at = e.timeStamp; speed = 0; dir = 0; live = true;
    };
    const move = (e: TouchEvent) => {
      if (!live) return;
      const t = e.touches[0], dy = t.clientY - y0, dx = t.clientX - x0;
      if (!dir) {
        if (Math.hypot(dx, dy) < 7) return;
        dir = Math.abs(dx) > Math.abs(dy) ? 0 : dy > 0 && top && now.current.down ? 1 : dy < 0 && bottom && now.current.up ? -1 : 0;
        if (!dir) { live = false; return; }
        el.style.animation = 'none'; el.style.transition = 'none'; el.classList.add('pulled');
        hint.textContent = (dir > 0 ? now.current.down! : now.current.up!).hint;
      }
      if (e.cancelable) e.preventDefault();
      const ms = Math.max(1, e.timeStamp - at);
      speed = 0.6 * ((t.clientY - y) / ms) + 0.4 * speed; y = t.clientY; at = e.timeStamp;
      el.style.transform = `translateY(${dir > 0 ? Math.max(0, dy) : -Math.min(90, Math.max(0, -dy) * 0.5)}px)`;
      hint.classList.toggle('on', dy * dir > (dir > 0 ? 110 : 80));
    };
    const end = (e: TouchEvent) => {
      if (!live) return;
      live = false;
      if (!dir) return;
      const way = (y - y0) * dir, v = e.timeStamp - at > 90 ? 0 : speed * dir, go = (way > (dir > 0 ? 110 : 80) && v > -0.3) || (way > 45 && v > 0.7);
      if (!go || e.type === 'touchcancel') { back(); return; }
      (dir > 0 ? now.current.down : now.current.up)?.run();
      // Still here: something has to be answered or put right first.
      setTimeout(() => { if (el.isConnected) back(); }, 60);
    };
    el.addEventListener('touchstart', start, { passive: true }); el.addEventListener('touchmove', move, { passive: false }); el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
    return () => { el.removeEventListener('touchstart', start); el.removeEventListener('touchmove', move); el.removeEventListener('touchend', end); el.removeEventListener('touchcancel', end); };
  }, []);
}

/** Lets a closing sheet slide out: the window itself is gone at once, a picture of it leaves the screen. */
export function slideOut(d: HTMLDialogElement) {
  const open = [...document.querySelectorAll('dialog[open]')], el = d.querySelector<HTMLElement>('.dlg-in');
  if (!small() || still() || !el || open[open.length - 1] !== d || !('popover' in d)) return;
  const r = el.getBoundingClientRect(), box = document.createElement('div'), copy = el.cloneNode(true) as HTMLElement;
  box.className = 'dlg-ghost'; box.popover = 'manual'; box.inert = true; box.setAttribute('aria-hidden', 'true');
  copy.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id'));
  copy.style.cssText = `position:absolute;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;max-height:none;animation:none;transform:none`;
  box.append(copy);
  document.body.append(box);
  box.showPopover();
  const a = el.querySelector('.dlg-b'), b = copy.querySelector('.dlg-b');
  if (a && b) b.scrollTop = a.scrollTop;
  const o = { duration: 240, easing: 'cubic-bezier(.4,0,.8,.5)', fill: 'forwards' as const }, done = () => box.remove();
  copy.animate([{ transform: 'none' }, { transform: `translateY(${innerHeight - r.top}px)` }], o).onfinish = done;
  box.animate([{ background: open.length > 1 ? 'transparent' : 'rgba(0,0,0,.42)' }, { background: 'transparent' }], o);
  setTimeout(done, 500);
}
