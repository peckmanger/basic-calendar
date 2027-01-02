import { Countdowns, CountStrip, ShareDialog } from './glance.tsx';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { f, t } from '../lib/i18n.ts';
import { CLOUD } from '../lib/config.ts';
import { store } from '../lib/store.ts';
import { sync } from '../lib/sync.ts';
import { applyTheme } from '../lib/theme.ts';
import { addMonths, dayOf, DAY, HOUR, month1, now, today, weekNo } from '../lib/util.ts';
import { Auth } from './auth.tsx';
import { Icon, IconBtn, Logo, Segs, useMedia, useStore } from './bits.tsx';
import { Details, Editor, ScopeDialog } from './event.tsx';
import { CalendarDialog, CalendarList, HolidayDialog, SearchDialog, SeriesDialog, SetDialog, SettingsDialog } from './panels.tsx';
import { ImportDialog } from './import.tsx';
import { SaugerDialog } from './sauger.tsx';
import { FlightDialog } from './flights.tsx';
import { ZoneBar, ZoneButton, ZoneDialog, ZonePicker, zoneShown } from './zones.tsx';
import { onUi, push, set, SPAN, ui, undo, type View } from './state.ts';
import { entered, pinch } from './motion.ts';
import { MiniMonth, Month, Pages, resetHours, Strip, Year } from './views.tsx';

function go(n: number) {
  const v = ui.view;
  set({ jump: ui.jump + 1, date: v === 'month' ? addMonths(ui.date, n) : v === 'year' ? addMonths(ui.date, n * 12) : ui.date + n * SPAN[v] * DAY });
}
const newEv = () => { const h = Math.min(22, Math.ceil((now() - today()) / HOUR)) * HOUR; push({ k: 'editor', occ: null, draft: { start: ui.date + h, end: ui.date + h + HOUR, allDay: false } }); };

export function App() {
  useStore();
  const [, tick] = useState(0), wide = useMedia('(min-width: 900px)'), s = store.settings;
  useEffect(() => onUi(() => tick((x) => x + 1)), []);
  useEffect(() => { const c = () => store.checkZone(), i = setInterval(c, 30000); document.addEventListener('visibilitychange', c); return () => { clearInterval(i); document.removeEventListener('visibilitychange', c); }; }, []);
  useEffect(() => { if (store.ready) applyTheme(store.settings.theme); }, [s.theme, store.ready]);
  useEffect(() => { document.documentElement.lang = s.lang; document.documentElement.dataset.look = s.look; document.title = t('app'); }, [s.lang, s.look]);
  if (!store.ready || !sync.checked && !sync.showApp) return <div class="boot"><Logo s={64} /></div>;
  if (!sync.showApp) return <Auth />;
  return <Main wide={wide} glass={s.look === 'glass'} />;
}

function Main({ wide, glass }: { wide: boolean; glass: boolean }) {
  let view = ui.view;
  if (wide && (view === 'd3' || view === 'd2')) view = 'week';
  if (!wide && view === 'week') view = 'd3';
  if (view !== ui.view) ui.view = view;
  const date = ui.date;
  const views: [View, string][] = wide ? [['year', t('year')], ['month', t('month')], ['week', t('week')], ['day', t('day')]] : [['year', t('year')], ['month', t('month')], ['d3', t('d3')], ['d2', t('d2')], ['day', t('day')]];
  const mon = f(date, { month: 'long' }), yr = String(new Date(date).getUTCFullYear()), same = yr === String(new Date(now()).getUTCFullYear());
  // The day view has no row of day names: on wide screens its date stands in the title, on phones the week is above it.
  const dayT = f(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const segs = <Segs label={t('cals')} items={views} value={view} onPick={(v) => set({ view: v })} />;
  const isNow = view === 'month' ? month1(date) === month1(today()) : view === 'year' ? same : date === today();
  const tight = CLOUD || glass && zoneShown(); // many buttons beside the title
  // A long date beside many buttons gets smaller letters instead of being cut off.
  const title = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const el = title.current;
    if (!el) return;
    const fit = () => { el.style.fontSize = ''; for (let i = 0; i < 3 && el.scrollWidth > el.clientWidth; i++) el.style.fontSize = `${Math.max(14, Math.floor((parseFloat(getComputedStyle(el).fontSize) * el.clientWidth) / el.scrollWidth * 2) / 2)}px`; };
    const r = new ResizeObserver(fit);
    r.observe(el.parentElement!);
    fit();
    return () => r.disconnect();
  }, [wide, glass, view, date, store.version]);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => pinch(body.current!), []);
  useLayoutEffect(() => entered(body.current!.querySelector('main')), [view]);
  const toToday = () => { resetHours(); set({ date: today(), jump: ui.jump + 1 }); };
  return (
    <div class={'app' + (wide ? ' wide' : ' phone')}>
      {wide ? (
        <header class="top">
          <IconBtn n="menu" s={24} label={t('menu')} onClick={() => set({ side: !ui.side })} /><button type="button" class="create" onClick={newEv}><Icon n="plus" s={20} />{t('create')}</button>
          <button type="button" class="outl" onClick={toToday}>{t('today')}</button><IconBtn n="l" label={t('prev')} onClick={() => go(-1)} /><IconBtn n="r" label={t('next')} onClick={() => go(1)} />
          <h1>{view === 'year' ? yr : view === 'day' ? dayT : `${mon} ${yr}`}</h1>{view !== 'year' && view !== 'month' && <span class="kwb">{t('kw')} {weekNo(date)}</span>}<ZoneButton wide /><Refresh s={22} />
          <button type="button" class="sfield" onClick={() => push({ k: 'search' })}><Icon n="search" s={20} />{t('search')}</button>{segs}
        </header>
      ) : (
        <>
          <header class="top">
            {!glass && <IconBtn n="menu" s={24} label={t('cals')} onClick={() => set({ drawer: true })} />}
            <h1 ref={title}><button type="button" onClick={() => set({ view: view === 'month' ? 'year' : 'month' })}>{view === 'day' && <Icon n="l" s={glass ? 26 : 22} w={2.6} />}{view === 'year' ? yr : tight && (!same || glass && zoneShown()) ? f(date, { month: 'short' }) : mon}{view !== 'year' && (!same || glass && !tight) ? <span class="y"> {yr}</span> : null}{!glass && view !== 'day' && <Icon n="down" s={20} />}</button></h1>
            <div class="tbtns"><ZoneButton wide={false} /><Refresh s={23} /><IconBtn n="search" s={24} label={t('search')} onClick={() => push({ k: 'search' })} />{glass && <IconBtn n="sliders" label={t('cals')} onClick={() => set({ drawer: true })} />}
              <button type="button" class={'ib tod' + (isNow ? '' : ' away')} aria-label={t('today')} onClick={toToday}><i>{new Date(today()).getUTCDate()}</i></button></div>
          </header>
          {!glass && <div class="vbar">{segs}</div>}
        </>
      )}
      <ZoneBar />
      {!wide && view === 'month' && <CountStrip />}
      <div class="body" ref={body}>
        {wide && ui.side && <aside aria-label={t('cals')}><Countdowns /><MiniMonth month={month1(date)} sel={date} title={`${mon} ${yr}`} onDay={(d) => { resetHours(); set({ date: d }); }} /><CalendarList /></aside>}
        <main key={view} class={'v-' + view}>
          {view === 'year' ? <Year date={date} /> : view === 'month' ? <Month date={date} wide={wide} /> : <>{!wide && view === 'day' && <Strip date={date} />}<Pages date={date} n={SPAN[view]} wide={wide} /></>}
        </main>
      </div>
      {!wide && (glass ? <nav class="float">{segs}<button type="button" class="fab" aria-label={t('newEv')} onClick={newEv}><Icon n="plus" s={26} w={2.4} /></button></nav> : <button type="button" class="fab" aria-label={t('newEv')} onClick={newEv}><Icon n="plus" s={28} w={2.4} /></button>)}
      {!wide && ui.drawer && <Drawer />}
      {ui.panels.map((p, i) => p.k === 'share' ? <ShareDialog key={i} occ={p.occ} /> : p.k === 'details' ? <Details key={i + p.occ.key} occ={p.occ} /> : p.k === 'editor' ? <Editor key={i} occ={p.occ} draft={p.draft} /> : p.k === 'scope' ? <ScopeDialog key={i} title={p.title} run={p.run} /> : p.k === 'calendar' ? <CalendarDialog key={i} cal={p.cal} /> : p.k === 'set' ? <SetDialog key={i} set={p.set} /> : p.k === 'zones' ? <ZoneDialog key={i} /> : p.k === 'zonepick' ? <ZonePicker key={i} title={p.title} pick={p.pick} /> : p.k === 'holidays' ? <HolidayDialog key={i} /> : p.k === 'flight' ? <FlightDialog key={i + (p.back ? 'b' : '')} occ={p.occ} back={p.back} /> : p.k === 'import' ? <ImportDialog key={i} sources={p.sources} /> : p.k === 'sauger' ? <SaugerDialog key={i} /> : p.k === 'settings' ? <SettingsDialog key={i} /> : p.k === 'series' ? <SeriesDialog key={i} /> : <SearchDialog key={i} />)}
      <Bars />
    </div>
  );
}
/** Fetches the newest state from the cloud at once. Without an account there is nothing to fetch. */
function Refresh({ s }: { s: number }) {
  const [busy, setBusy] = useState(false);
  return CLOUD ? <IconBtn n="refresh" s={s} cls={busy ? 'busy' : ''} label={t('refresh')} onClick={() => { if (busy) return; setBusy(true); void sync.refresh().finally(() => setBusy(false)); }} /> : null;
}
function Drawer() {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} class="drawer" aria-label={t('cals')} onCancel={(e) => { e.preventDefault(); set({ drawer: false }); }} onPointerDown={(e) => { if (e.target === ref.current) set({ drawer: false }); }}><div class="dr-in"><header class="dlg-h"><h2>{t('app')}</h2><IconBtn n="x" label={t('close')} onClick={() => set({ drawer: false })} /></header><Countdowns /><CalendarList /></div></dialog>;
}
/** Undo and paste bars sit in the top layer, above open dialogs. */
function Bars() {
  const { snack: s, clip } = ui, ref = useRef<HTMLDivElement>(null);
  const on = !!(s || clip);
  useEffect(() => { const el = ref.current; if (!el?.showPopover) return; if (el.matches(':popover-open')) el.hidePopover(); if (on) el.showPopover(); }, [on, s?.id, ui.panels.length]);
  return (
    <div class="bars" ref={ref} popover="manual" role="status">
      {clip && <div class="bar2"><span class="grow"><b>{t('copied', clip.ev.title || t('untitled'))}</b><br />{t('pasteHint')}</span><button type="button" onClick={() => set({ clip: null })}>{t('done')}</button></div>}
      {s && <div class="bar2"><span class="grow">{s.text}</span>{s.undo && <button type="button" onClick={() => void undo()}>{t('undo')}</button>}{s.action && <button type="button" onClick={s.action.run}>{s.action.label}</button>}<button type="button" class="ib" aria-label={t('close')} onClick={() => set({ snack: null })}><Icon n="x" s={18} /></button></div>}
    </div>
  );
}
export { dayOf };
