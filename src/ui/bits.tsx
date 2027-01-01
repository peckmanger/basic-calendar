import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { SHAPES, UI } from '../lib/iconshapes.ts';
import { type Pull, slideOut, usePull } from './sheet.ts';
import { t } from '../lib/i18n.ts';
import { store } from '../lib/store.ts';

const P: Record<string, string> = {
  refresh: 'M20 11a8 8 0 0 0-14.300-4L3.500 9.500M3.500 4v5.500H9M4 13a8 8 0 0 0 14.300 4l2.200-2.500M20.500 20v-5.500H15',
  menu: 'M4 6.5h16M4 12h16M4 17.5h16', search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M15.5 15.5 21 21', plus: 'M12 5v14M5 12h14', l: 'M15 5l-7 7 7 7', r: 'M9 5l7 7-7 7', x: 'M6 6l12 12M18 6 6 18', check: 'M5 12.5l4.5 4.5L19 7.5',
  pin: 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21M12 7.5a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6', bell: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 20.5h4', repeat: 'M4 11V9.5A3.5 3.5 0 0 1 7.5 6H19M16 3l3 3-3 3M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H5M8 21l-3-3 3-3',
  video: 'M4 6.5h9.500a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H4a1.500 1.500 0 0 1-1.500-1.500V8A1.500 1.500 0 0 1 4 6.500M15.500 11l6-3.500v9l-6-3.500', link: 'M10 14a4.500 4.500 0 0 0 6.500.3l3-3a4.500 4.500 0 0 0-6.400-6.400l-1.400 1.400M14 10a4.500 4.500 0 0 0-6.500-.3l-3 3a4.500 4.500 0 0 0 6.400 6.400l1.400-1.400', globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c2.800 2.600 4 5.600 4 9s-1.200 6.400-4 9c-2.800-2.600-4-5.600-4-9s1.200-6.400 4-9',
  share: 'M12 15V4M8 7.500L12 3.500l4 4M8 11H6.500v9h11v-9H16', hour: 'M7 4h10M7 20h10M8.500 4v3.500L12 12l3.500-4.500V4M8.500 20v-3.500L12 12l3.500 4.500V20', notes: 'M5 6h14M5 11h14M5 16h9', clip: 'M20 11.5l-8 8a5 5 0 0 1-7-7l8.5-8.5a3.4 3.4 0 0 1 4.8 4.8L10 17a1.7 1.7 0 0 1-2.4-2.4l7.4-7.4', copy: 'M9 9h11v11H9zM15 9V4H4v11h5', trash: 'M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13', edit: 'M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19z', dots: 'M12 5h.01M12 12h.01M12 19h.01', down: 'M7 10l5 5 5-5', sliders: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M8 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5', people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5M16 4.5a3.3 3.3 0 0 1 0 6.4M18.5 15c2 .8 3 2.5 3 5', clock: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17M12 7.5V12l3 2', cal: 'M5 6h14v14H5zM5 10.5h14M8.5 3.5V7M15.500 3.500V7', cloud: 'M3 3l18 18M9 6.2A6 6 0 0 1 17.5 10a4 4 0 0 1 3 5.5M6.5 9.5A4.5 4.5 0 0 0 7.5 18H16',
};
/** Line icons; in Glass the ones that stand for a thing are filled shapes, like the icons of events. */
export const Icon = ({ n, s = 22, w = 2 }: { n: string; s?: number; w?: number }) => (UI[n] && document.documentElement.dataset.look === 'glass' ? <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={UI[n]} /></svg> :
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={n === 'dots' ? 3.2 : w} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={P[n]} /></svg>
);
/** One of the icons for events. */
export const EvIcon = ({ n, s = 14 }: { n: string; s?: number }) => <svg class="evi" width={s} height={s} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={SHAPES[n]} /></svg>;
export const IconBtn = ({ n, label, onClick, cls = '', s }: { n: string; label: string; onClick: (e: MouseEvent) => void; cls?: string; s?: number }) => (
  <button type="button" class={'ib ' + cls} aria-label={label} title={label} onClick={onClick}><Icon n={n} s={s} /></button>
);
/** The app icon, drawn here so that it follows the theme chosen in the settings. The files in public/ are the same drawing. */
export const Logo = ({ s = 34 }) => (
  <svg class="logo" width={s} height={s} viewBox="0 0 512 512" aria-hidden="true">
    <defs><linearGradient id="logo-b" x1="0" y1="0" x2="0" y2="1"><stop class="lb1" offset="0" /><stop class="lb2" offset="1" /></linearGradient><linearGradient id="logo-s" gradientUnits="userSpaceOnUse" x1="0" y1="90" x2="0" y2="410"><stop class="ls1" offset="0" /><stop class="ls2" offset="1" /></linearGradient></defs>
    <rect width="512" height="512" rx="115" fill="url(#logo-b)" /><path d="M106 212v-30a62 62 0 0 1 62-62h176a62 62 0 0 1 62 62v30z" fill="url(#logo-s)" />
    <g fill="none" stroke="url(#logo-s)" stroke-linecap="round"><rect x="106" y="120" width="300" height="286" rx="62" stroke-width="26" /><path d="M184 90v44M328 90v44" stroke-width="28" /><path d="M230 268h.01M282 268h.01M334 268h.01M178 336h.01M230 336h.01M282 336h.01" stroke-width="34" /></g>
  </svg>
);

export function useStore() {
  const [seen, set] = useState(store.version);
  useEffect(() => {
    // Data may have arrived between the first paint and this subscription.
    if (seen !== store.version) set(store.version);
    return store.subscribe(() => set(store.version));
  }, []);
  return store;
}
export function useMedia(q: string) {
  const [m, set] = useState(() => matchMedia(q).matches);
  useEffect(() => { const x = matchMedia(q), f = () => set(x.matches); x.addEventListener('change', f); return () => x.removeEventListener('change', f); }, [q]);
  return m;
}

/** Modal window: a centred card on wide screens, a sheet from the bottom on phones. */
export function Dialog({ title, onClose, children, foot, size = '', head, cancel, down, up }: { title: string; onClose: () => void; children: ComponentChildren; foot?: ComponentChildren; size?: 'small' | 'full' | ''; head?: ComponentChildren; /** A word instead of the cross. */ cancel?: string; /** What swiping down or up does on phones. */ down?: Pull; up?: Pull }) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    // Without a field to type in, the window itself gets the focus, not its first button.
    if (!(document.activeElement instanceof HTMLInputElement)) d.focus();
    return () => { slideOut(d); d.close(); };
  }, []);
  usePull(ref, down, up);
  return (
    <dialog ref={ref} tabIndex={-1} class={'dlg ' + size} aria-label={title} onCancel={(e) => { if (e.target !== ref.current) return; e.preventDefault(); close.current(); }} onPointerDown={(e) => { if (e.target === ref.current) close.current(); }}>
      <div class="dlg-in">
        <span class="pullh" aria-hidden="true" />
        {(down || up) && <i class="grab" />}
        <header class="dlg-h">{cancel ? <button type="button" class="link cancel" onClick={onClose}>{cancel}</button> : <IconBtn n="x" label={t('close')} onClick={onClose} />}<h2>{title}</h2>{head}</header>
        <div class="dlg-b">{children}</div>
        {foot && <footer class="dlg-f">{foot}</footer>}
      </div>
    </dialog>
  );
}
export const Switch = ({ on, label, sub, onChange }: { on: boolean; label: string; sub?: string; onChange: (v: boolean) => void }) => (
  <button type="button" role="switch" aria-checked={on} class="row sw" onClick={() => onChange(!on)}><span class="grow">{label}{sub && <small>{sub}</small>}</span><i class="track"><i /></i></button>
);
export function Segs<T extends string>({ items, value, onPick, label }: { items: [T, string][]; value: T; onPick: (v: T) => void; label: string }) {
  return <div class="segs" role="group" aria-label={label}>{items.map(([v, l]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => onPick(v)}>{l}</button>)}</div>;
}
