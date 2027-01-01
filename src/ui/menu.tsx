// Menus, date and time pickers in the app's own look, instead of the ones the device brings.
import type { ComponentChildren, RefObject } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { f, fTime, t } from '../lib/i18n.ts';
import { DAY, dayOf, HOUR, MIN, month1, now } from '../lib/util.ts';
import { Icon, IconBtn, useMedia } from './bits.tsx';
import { MiniMonth } from './views.tsx';

/** A small window next to a field. It sits in the top layer, so it also shows above dialogs. */
export function Pop({ anchor, onClose, children, cls = '', fit = false }: { anchor: RefObject<HTMLElement | null>; onClose: () => void; children: ComponentChildren; cls?: string; fit?: boolean }) {
  const ref = useRef<HTMLDivElement>(null), close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showPopover?.();
    const place = () => {
      const a = anchor.current?.getBoundingClientRect();
      if (!a) return;
      if (fit) el.style.minWidth = `${a.width}px`;
      el.style.maxHeight = 'none';
      const h = el.offsetHeight, w = el.offsetWidth, below = innerHeight - a.bottom - 14, above = a.top - 14, up = h > below && above > below, room = Math.min(fit ? 380 : 480, up ? above : below);
      el.style.maxHeight = `${room}px`;
      el.style.left = `${Math.max(8, Math.min(a.left, innerWidth - w - 8))}px`;
      el.style.top = `${up ? a.top - Math.min(h, room) - 6 : a.bottom + 6}px`;
    };
    place();
    el.querySelectorAll<HTMLElement>('[aria-selected="true"]').forEach((x) => { const p = x.closest<HTMLElement>('[data-scroll]'); if (p) p.scrollTop = x.offsetTop - p.clientHeight / 2 + x.offsetHeight / 2; });
    const down = (e: PointerEvent) => {
      const n = e.target as HTMLElement;
      if (el.contains(n) || anchor.current?.contains(n)) return;
      if (n.tagName === 'DIALOG') e.stopPropagation(); // the first tap outside closes only the menu
      close.current();
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close.current(); anchor.current?.focus(); } };
    const scroll = (e: Event) => { if (!el.contains(e.target as Node)) place(); };
    addEventListener('pointerdown', down, true); addEventListener('keydown', key, true); addEventListener('scroll', scroll, true); addEventListener('resize', place);
    return () => { removeEventListener('pointerdown', down, true); removeEventListener('keydown', key, true); removeEventListener('scroll', scroll, true); removeEventListener('resize', place); };
  }, []);
  return <div ref={ref} popover="manual" class={'pop ' + cls}>{children}</div>;
}

export interface Opt { v: string; l: string; c?: string }
let ids = 0;
export function Select({ value, items, onPick, label, cls = 'inp', face, disabled }: { value: string; items: Opt[]; onPick: (v: string) => void; label: string; cls?: string; face?: string; disabled?: boolean }) {
  const btn = useRef<HTMLButtonElement>(null), [open, setOpen] = useState(false), [act, setAct] = useState(-1), [id] = useState(() => 'm' + ++ids), typed = useRef({ s: '', at: 0 });
  const sel = items.findIndex((x) => x.v === value), cur = items[sel];
  const show = () => { setAct(Math.max(0, sel)); setOpen(true); };
  const pick = (i: number) => { setOpen(false); if (items[i]) onPick(items[i].v); };
  const move = (i: number) => { setAct(i); document.getElementById(`${id}-${i}`)?.scrollIntoView({ block: 'nearest' }); };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Tab') { setOpen(false); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!open) show(); else move((act + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length); }
    else if (open && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pick(act); }
    else if (e.key.length === 1 && e.key !== ' ' && !e.metaKey && !e.ctrlKey) {
      const n = Date.now(), s = (typed.current = { s: (n - typed.current.at < 700 ? typed.current.s : '') + e.key.toLowerCase(), at: n }).s, i = items.findIndex((x) => x.l.toLowerCase().startsWith(s));
      if (i >= 0) { if (!open) setOpen(true); setTimeout(() => move(i)); }
    }
  };
  return (
    <>
      <button ref={btn} type="button" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={id} aria-activedescendant={open && act >= 0 ? `${id}-${act}` : undefined} aria-label={face ? label : `${label}: ${cur?.l ?? ''}`} disabled={disabled} class={'pick ' + cls} onClick={() => (open ? setOpen(false) : show())} onKeyDown={key}>
        <span class="grow el">{face ?? cur?.l}</span>{!face && <Icon n="down" s={18} />}
      </button>
      {open && <Pop anchor={btn} onClose={() => setOpen(false)} fit><div id={id} class="list" data-scroll role="listbox" aria-label={label}>{items.map((x, i) => (
        <div key={x.v} id={`${id}-${i}`} role="option" aria-selected={i === sel} class={'opt' + (i === act ? ' act' : '')} onPointerDown={(e) => e.preventDefault()} onPointerMove={(e) => { if (e.pointerType === 'mouse' && i !== act) setAct(i); }} onClick={() => pick(i)}>{x.c && <i class={'dot c-' + x.c} />}<span class="grow">{x.l}</span>{i === sel && <Icon n="check" s={18} w={2.6} />}</div>
      ))}</div></Pop>}
    </>
  );
}

export function DateField({ value, onPick, label, min }: { value: number; onPick: (d: number) => void; label: string; min?: number }) {
  const btn = useRef<HTMLButtonElement>(null), [open, setOpen] = useState(false), [m, setM] = useState(0);
  const same = new Date(value).getUTCFullYear() === new Date(now()).getUTCFullYear(), full = f(value, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <>
      <button ref={btn} type="button" class="pick inp" aria-haspopup="dialog" aria-expanded={open} aria-label={`${label}: ${full}`} onClick={() => { setM(month1(value)); setOpen(!open); }}><span class="grow el">{f(value, same ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' })}</span></button>
      {open && <Pop anchor={btn} onClose={() => setOpen(false)} cls="cal"><div role="dialog" aria-label={label}>
        <div class="calh"><b class="grow">{f(m, { month: 'long', year: 'numeric' })}</b><IconBtn n="l" s={20} label={t('prev')} onClick={() => setM(month1(m, -1))} /><IconBtn n="r" s={20} label={t('next')} onClick={() => setM(month1(m, 1))} /></div>
        <MiniMonth month={m} sel={dayOf(value)} min={min} rows={6} onDay={(d) => { setOpen(false); onPick(d); btn.current?.focus(); }} />
      </div></Pop>}
    </>
  );
}

/** "9", "930", "9:30" and "09.30" are all understood. */
export function parseTime(s: string): number | null {
  const m = s.trim().match(/^(\d{1,2})(?:[:.\s]?(\d{2}))?$/);
  return m && +m[1] < 24 && +(m[2] ?? 0) < 60 ? +m[1] * HOUR + +(m[2] ?? 0) * MIN : null;
}
/** Typed on a computer, chosen from two lists with a finger. */
export function TimeField({ value, onPick, label, empty = false }: { value: number; onPick: (ms: number) => void; label: string; /** nothing chosen yet */ empty?: boolean }) {
  const inp = useRef<HTMLInputElement>(null), [open, setOpen] = useState(false), [txt, setTxt] = useState<string | null>(null), touch = useMedia('(pointer: coarse)');
  const at = value - dayOf(value), h = Math.floor(at / HOUR), m = Math.round((at % HOUR) / MIN), mins = [...new Set([...Array.from({ length: 12 }, (_, i) => i * 5), m])].sort((a, b) => a - b);
  const done = () => { if (txt !== null) { const x = parseTime(txt); setTxt(null); if (x !== null && (empty || x !== at)) onPick(x); } };
  useEffect(() => { setTxt(null); }, [value]);
  const col = (l: number[], cur: number, lab: string, on: (n: number) => void) => <div class="tcol" data-scroll role="listbox" aria-label={lab}>{l.map((x) => <div key={x} role="option" aria-selected={!empty && x === cur} class="opt" onPointerDown={(e) => e.preventDefault()} onClick={() => { setTxt(null); on(x); }}>{String(x).padStart(2, '0')}</div>)}</div>;
  return (
    <>
      <input ref={inp} class="inp tmi" type="text" inputMode="numeric" autocomplete="off" readOnly={touch} aria-label={label} aria-haspopup="listbox" aria-expanded={open} placeholder="--:--" value={txt ?? (empty ? '' : fTime(value))} onClick={() => setOpen(true)} onFocus={(e) => { if (!touch) e.currentTarget.select(); }} onInput={(e) => setTxt(e.currentTarget.value)} onBlur={() => { done(); setOpen(false); }}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (open || txt !== null) { done(); setOpen(false); } else setOpen(true); } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); onPick((at + (e.key === 'ArrowUp' ? 15 : -15) * MIN + DAY) % DAY); } }} />
      {open && <Pop anchor={inp} onClose={() => { done(); setOpen(false); }} cls="time">{col(Array.from({ length: 24 }, (_, i) => i), h, t('hour'), (x) => onPick(x * HOUR + m * MIN))}<b>:</b>{col(mins, m, t('minute'), (x) => { onPick(h * HOUR + x * MIN); setOpen(false); })}</Pop>}
    </>
  );
}
