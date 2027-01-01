// Adding a flight, and the card that shows one.
import { useEffect, useRef, useState } from 'preact/hooks';
import { fDay, fTime, t } from '../lib/i18n.ts';
import { CLOUD } from '../lib/config.ts';
import { findFlights, type Flight, flightEvent, flightLength, flightOf, flightTimes, type Found, landing, loadPorts, type LookupError, type Port, readNo, searchPorts, tripOf } from '../lib/flights.ts';
import { type Item, newEvent } from '../lib/series.ts';
import { store } from '../lib/store.ts';
import type { Ev, Occ } from '../lib/types.ts';
import { DAY, dayOf, hashId, toMs, ymd } from '../lib/util.ts';
import { Dialog, EvIcon, Icon } from './bits.tsx';
import { DateField, Select, TimeField } from './menu.tsx';
import { closeAll, pop, push, replace, run, set, ui, withTrips } from './state.ts';

const Credit = () => <p class="credit">{t('flData')} <a href="https://aerodatabox.com" target="_blank" rel="noopener">AeroDataBox</a></p>;
const lengthText = (m: number) => t('flLen', Math.floor(m / 60), m % 60);
const plusDays = (dep: number, arr: number) => { const d = (dayOf(arr) - dayOf(dep)) / DAY; return d ? <sup>{d > 0 ? '+' : '−'}{Math.abs(d)}</sup> : null; };

export function FlightCard({ e, fl }: { e: Ev; fl: Flight }) {
  const { dep, arr } = flightTimes(e, fl);
  const side = (p: Port, at: number, base: number) => <div class="fside"><b class="fcode">{p.iata}</b><span class="ftime">{fTime(at)}{plusDays(base, at)}</span><span class="el">{p.city}</span>{p.terminal && <small>Terminal {p.terminal}</small>}</div>;
  return (
    <div class="fcard">
      <div class="froute">{side(fl.from, dep, dep)}<div class="fmid"><EvIcon n="plane" s={20} /><small>{lengthText(flightLength(fl, dep, arr))}</small></div>{side(fl.to, arr, dep)}</div>
      <p class="credit">{t('flLocal')}{fl.airline && ` · ${fl.airline}`}</p>
      {fl.by && <Credit />}
    </div>
  );
}

function PortField({ value, onPick, label }: { value: Port | null; onPick: (p: Port | null) => void; label: string }) {
  const [txt, setTxt] = useState<string | null>(null), [act, setAct] = useState(0), id = 'pt-' + label, inp = useRef<HTMLInputElement>(null);
  const list = txt ? searchPorts(txt) : [], pick = (p: Port) => { setTxt(null); onPick(p); };
  return (
    <div class="grow locbox">
      <input ref={inp} class="inp" role="combobox" aria-expanded={list.length > 0} aria-controls={id} aria-autocomplete="list" aria-activedescendant={list.length ? `${id}-${act}` : undefined} aria-label={label} placeholder={t('flPort')} autocomplete="off" value={txt ?? (value ? `${value.city} (${value.iata})` : '')} onFocus={(e) => e.currentTarget.select()} onInput={(e) => { setTxt(e.currentTarget.value); setAct(0); }}
        onBlur={() => { if (txt === null) return; if (!txt.trim()) onPick(null); else if (list[act]) pick(list[act]); setTxt(null); }}
        onKeyDown={(e) => { if (!list.length) return; if (e.key === 'ArrowDown') { e.preventDefault(); setAct((act + 1) % list.length); } else if (e.key === 'ArrowUp') { e.preventDefault(); setAct((act - 1 + list.length) % list.length); } else if (e.key === 'Enter') { e.preventDefault(); pick(list[act]); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setTxt(null); } }} />
      {txt !== null && txt.trim() && <div class="places"><div id={id} role="listbox" aria-label={label}>{list.map((p, i) => <button type="button" role="option" id={`${id}-${i}`} aria-selected={i === act} tabIndex={-1} key={p.iata} onPointerDown={(e) => e.preventDefault()} onClick={() => { pick(p); inp.current?.blur(); }}><b class="fcode">{p.iata}</b><span>{p.city}<small>{p.name}</small></span></button>)}</div>{!list.length && <p class="sub note">{t('flNoPort')}</p>}</div>}
    </div>
  );
}

const ERR: Record<LookupError, 'flSetup' | 'flLimit' | 'flFailed'> = { setup: 'flSetup', limit: 'flLimit', failed: 'flFailed' };
/** `back` starts with the way back of a flight that was just saved. */
export function FlightDialog({ occ, back }: { occ: Occ | null; back?: { from: Port; to: Port; day: number; cal: string } }) {
  const editable = store.cals.filter((c) => store.canEdit(c.id)), old = occ && flightOf(occ.ev), at = old && flightTimes(occ.ev, old);
  const usual = (editable.find((c) => c.id === localStorage.getItem('basic-calendar:cal')) ?? editable.find((c) => c.id === hashId(store.user + 'private')) ?? editable[0])?.id ?? '';
  const [s, setS] = useState(() => ({ no: old?.no ?? '', airline: old?.airline ?? '', by: old?.by ?? '', day: at ? dayOf(at.dep) : back?.day ?? ui.date, from: old?.from ?? back?.from ?? null, to: old?.to ?? back?.to ?? null, dep: at ? at.dep - dayOf(at.dep) : null as number | null, arr: at ? at.arr - dayOf(at.arr) : null as number | null, t1: old?.from.terminal ?? '', t2: old?.to.terminal ?? '', cal: occ?.ev.calendar_id ?? back?.cal ?? '' }));
  const [found, setFound] = useState<Found[] | LookupError | 'busy' | null>(null), [err, setErr] = useState(''), [, ready] = useState(false), turn = useRef(0);
  useEffect(() => { loadPorts().then(() => ready(true)).catch(() => setErr(t('needOnline'))); return () => { turn.current++; }; }, []);
  // Anything typed by hand is no longer the answer of the service.
  const up = (p: Partial<typeof s>) => { setErr(''); setS((x) => ({ ...x, by: '', airline: p.no !== undefined ? '' : x.airline, ...p })); };
  const no = readNo(s.no), cal = s.cal || usual, both = s.from && s.to, can = !!no || (!s.no.trim() && !!both);
  const dep = s.dep === null ? null : s.day + s.dep, arr = both && dep !== null && s.arr !== null ? landing(s.from!, s.to!, dep, s.arr) : null;

  const search = async () => {
    const n = ++turn.current;
    setFound('busy');
    const r = !navigator.onLine ? 'failed' : await findFlights(no ? { day: ymd(s.day), no: no.replace(' ', '') } : { day: ymd(s.day), from: s.from!.iata, to: s.to!.iata }).catch((): LookupError => 'failed');
    if (n !== turn.current) return;
    if (Array.isArray(r) && r.length === 1) take(r[0]); else setFound(r);
  };
  const take = (x: Found) => {
    const d = toMs(x.dep + ':00'), a = x.arr ? toMs(x.arr + ':00') : null;
    setFound([]); setErr('');
    setS((o) => ({ ...o, no: x.no, airline: x.airline, by: x.by, day: dayOf(d), from: x.from, to: x.to, dep: d - dayOf(d), arr: a === null ? null : a - dayOf(a), t1: x.from.terminal, t2: x.to.terminal }));
  };
  const save = (again: boolean) => {
    if (s.no.trim() && !no) return setErr(t('flBadNo'));
    if (!both || s.from!.iata === s.to!.iata) return setErr(t('flNeedPorts'));
    if (dep === null || arr === null) return setErr(t('flNeedTimes'));
    if (!cal) return;
    const from = { ...s.from!, terminal: s.t1.trim() }, to = { ...s.to!, terminal: s.t2.trim() }, fl: Flight = { no: no ?? '', airline: s.airline, from, to, by: s.by };
    const p = flightEvent(fl, dep, arr), items: Item[] = [];
    if (occ) {
      const was = occ.ev, mine = flightEvent(old!, at!.dep, at!.arr), moved = was.calendar_id !== cal;
      // A title or place written by hand stays.
      const next: Ev = { ...was, ...p, title: was.title === mine.title ? p.title : was.title, ...(was.location === mine.location ? {} : { location: was.location, lat: was.lat, lng: was.lng }), calendar_id: cal };
      // The same as in series.ts: an event that leaves a calendar is deleted there and made anew.
      if (moved) { const id = crypto.randomUUID(); items.push({ table: 'events', after: { ...was, deleted: true } }, { table: 'events', after: { ...next, id } }, ...store.files(was).map((a) => ({ table: 'attachments' as const, after: { ...a, id: crypto.randomUUID(), event_id: id, calendar_id: cal } }))); }
      else items.push({ table: 'events', after: next });
    } else {
      items.push({ table: 'events', after: { ...newEvent({ calendar_id: cal, start: 0, end: 0 }), ...p, reminders: [180] } });
      localStorage.setItem('basic-calendar:cal', cal);
      const hid = store.settings.hidden;
      if (hid.includes(cal)) void store.setSettings({ hidden: hid.filter((x) => x !== cal) });
    }
    const trip = withTrips(items).map((i) => i.after as Ev).find((e) => !e.deleted && tripOf(e) && !store.events.has(e.id));
    closeAll();
    set({ date: s.day });
    void run(items, trip ? t('flTrip', trip.title) : t('saved'));
    if (again) push({ k: 'flight', occ: null, back: { from: to, to: from, day: dayOf(arr) + 7 * DAY, cal } });
  };
  const term = (v: string, on: (v: string) => void, lab: string) => <input class="inp term" aria-label={`Terminal, ${lab}`} placeholder="Terminal" maxLength={20} autocomplete="off" value={v} onInput={(e) => on(e.currentTarget.value)} />;
  return (
    <Dialog title={occ ? t('flEdit') : back ? t('flBack') : t('flAdd')} size="full" onClose={pop} head={<button type="submit" form="fl" class="prim">{t('save')}</button>}>
      <form id="fl" onSubmit={(e) => { e.preventDefault(); save(false); }}>
        <div class="line dates"><span>{t('flNo')}</span><input class="inp" aria-label={t('flNo')} placeholder="LH 1234" value={s.no} maxLength={12} autofocus={!occ} autocomplete="off" autocapitalize="characters" spellcheck={false} onInput={(e) => up({ no: e.currentTarget.value })} onKeyDown={(e) => { if (e.key === 'Enter' && CLOUD && can) { e.preventDefault(); void search(); } }} /><DateField label={t('flDay')} value={s.day} onPick={(day) => up({ day })} /></div>
        <div class="line dates"><span>{t('flFrom')}</span><PortField label={t('flFrom')} value={s.from} onPick={(from) => up({ from, t1: '' })} /></div>
        <div class="line dates"><span>{t('flTo')}</span><PortField label={t('flTo')} value={s.to} onPick={(to) => up({ to, t2: '' })} /></div>
        {CLOUD ? <><button type="button" class="outl fsearch" disabled={!can || found === 'busy'} onClick={() => void search()}><Icon n="search" s={18} />{t(found === 'busy' ? 'flBusy' : 'flFind')}</button>{found === null && <p class="sub hint">{t('flHint')}</p>}</> : <p class="sub hint">{t('flManual')}</p>}
        <div role="status">
          {typeof found === 'string' && found !== 'busy' && <p class="sub">{t(ERR[found])}</p>}
          {Array.isArray(found) && !s.by && (found.length ? <div class="flist">{found.map((x) => <button type="button" class="row" key={x.no + x.dep + x.from.iata} onClick={() => take(x)}><span class="grow"><b>{x.no}</b> {x.from.iata} → {x.to.iata}{x.airline && <small>{x.airline}</small>}</span><span class="sub">{fTime(toMs(x.dep + ':00'))}{x.arr && ` – ${fTime(toMs(x.arr + ':00'))}`}</span></button>)}<Credit /></div> : <p class="sub">{t('flNone')}</p>)}
        </div>
        <div class="line dates"><span>{t('flDep')}</span><TimeField label={t('flDep')} value={s.day + (s.dep ?? 0)} empty={s.dep === null} onPick={(dep) => up({ dep })} />{term(s.t1, (t1) => up({ t1 }), t('flDep'))}</div>
        <div class="line dates"><span>{t('flArr')}</span><TimeField label={t('flArr')} value={s.day + (s.arr ?? 0)} empty={s.arr === null} onPick={(a) => up({ arr: a })} />{term(s.t2, (t2) => up({ t2 }), t('flArr'))}</div>
        <p class="sub hint">{arr !== null && dep !== null ? `${lengthText(flightLength({ from: s.from!, to: s.to! } as Flight, dep, arr))}${dayOf(arr) !== dayOf(dep) ? ` · ${t('flLands', fDay(arr))}` : ''} · ${t('flLocal')}` : t('flLocal')}</p>
        {s.by && <Credit />}
        {err && <p class="err" role="alert">{err}</p>}
        <div class="fr"><i class={'sq c-' + (store.calendars.get(cal) ? store.color(store.calendars.get(cal)!) : 'blue')} /><Select cls="inp grow" label={t('cal')} value={cal} items={editable.map((c) => ({ v: c.id, l: c.name, c: store.color(c) }))} onPick={(x) => setS((o) => ({ ...o, cal: x }))} /></div>
        {!occ && !back && <button type="button" class="link" onClick={() => save(true)}><EvIcon n="plane" s={20} />{t('flThenBack')}</button>}
        {occ && <button type="button" class="link" onClick={() => replace({ k: 'editor', occ })}><Icon n="edit" s={20} />{t('flMore')}</button>}
      </form>
    </Dialog>
  );
}
