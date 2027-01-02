import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { fDay, f, fTime, t } from '../lib/i18n.ts';
import { knownPlaces, mapTarget, mapUrl, type Place, placeText, searchPlaces } from '../lib/places.ts';
import { quickAdd } from '../lib/quickadd.ts';
import { describe, type Freq, isLast, nthOf, parseRule, type Rule, ruleText, shiftRule, WD } from '../lib/rule.ts';
import { editEvent, newEvent, type Item, type Patch } from '../lib/series.ts';
import { store } from '../lib/store.ts';
import type { Ev, Occ } from '../lib/types.ts';
import { DAY, dayOf, fromYmd, HOUR, now, wd, ymd, zone } from '../lib/util.ts';
import { Dialog, EvIcon, Icon, IconBtn, Switch } from './bits.tsx';
import { FileRow, type NewFile, takeFiles } from './files.tsx';
import { convert, wallToUtc } from '../../supabase/functions/_shared/recurrence.ts';
import { type Link, LINKS_MAX, makeLink } from '../lib/links.ts';
import { flightOf } from '../lib/flights.ts';
import { readCall } from '../lib/video.ts';
import { diffText, zoneName } from '../lib/zones.ts';
import { CallCard, CallField, LinkCards, LinksField } from './links.tsx';
import { away, OtherTimes } from './zones.tsx';
import { FlightCard } from './flights.tsx';
import { iconOf, ownIcon } from '../lib/icons.ts';
import { IconField } from './iconpick.tsx';
import { MapPreview } from './map.tsx';
import { countId, countText, nextOf, setCount } from '../lib/glance.ts';
import { Clash, clashOf } from './glance.tsx';
import { DateField, Select, TimeField } from './menu.tsx';
import { closeAll, colorOf, type Draft, finish, pop, push, removeOcc, run, set, snack, ui, withScope, withTrips } from './state.ts';

export function remText(m: number, allDay: boolean): string {
  // All-day reminders come at nine in the morning, so a day before is 15 hours before midnight.
  if (allDay) { const d = (m + 540) / 1440; return m === -540 ? t('ad0') : m === 900 ? t('ad1') : m === 9540 ? t('ad7') : Number.isInteger(d) ? t('adB', d) : t('hB', Math.round(m / 60)); }
  return m === 0 ? t('at0') : m === 10080 ? t('wB') : m === 1440 ? t('d1') : m % 1440 === 0 ? t('dB', m / 1440) : m % 60 === 0 ? t('hB', m / 60) : t('minB', m);
}
export const REM = { timed: [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080], all: [-540, 900, 9540] };
const UNIT = { min: 1, h: 60, d: 1440 };
/** The server looks this far ahead. */
const REM_MAX = 30 * 1440;

export function Reminders({ value, allDay, onChange }: { value: number[]; allDay: boolean; onChange: (v: number[]) => void }) {
  const opts = (allDay ? REM.all : REM.timed).filter((m) => !value.includes(m)), [own, setOwn] = useState(false), [n, setN] = useState('2'), [u, setU] = useState<keyof typeof UNIT>('h');
  const add = (m: number) => { setOwn(false); if (!value.includes(m)) onChange([...value, m].sort((a, b) => a - b)); };
  const most = allDay ? 30 : Math.floor(REM_MAX / UNIT[u]), num = Number(n), ok = Number.isInteger(num) && num >= 1 && num <= most, take = () => { if (ok) add(allDay ? num * 1440 - 540 : num * UNIT[u]); };
  return (
    <>
      <div class="chips">
        {value.length === 0 && <span class="sub">{t('remNone')}</span>}
        {value.map((m) => <span class="tag" key={m}>{remText(m, allDay)}<button type="button" aria-label={`${t('remove')}: ${remText(m, allDay)}`} onClick={() => onChange(value.filter((x) => x !== m))}><Icon n="x" s={15} /></button></span>)}
        {value.length < 5 && <Select cls="tag add" face={`+ ${t('remind')}`} label={t('remAdd')} value="" items={[...opts.map((m) => ({ v: String(m), l: remText(m, allDay) })), { v: 'own', l: t('remOwn') }]} onPick={(v) => { if (v === 'own') setOwn(true); else add(+v); }} />}
      </div>
      {own && value.length < 5 && <div class="remown">
        <input class="inp num" type="number" inputMode="numeric" min={1} max={most} autofocus aria-label={t('remOwn')} value={n} onInput={(e) => setN(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); take(); } }} />
        {allDay ? <span>{t('remDays')}</span> : <Select cls="inp short" label={t('remUnit')} value={u} items={[{ v: 'min', l: t('uMin') }, { v: 'h', l: t('uH') }, { v: 'd', l: t('uD') }]} onPick={(v) => setU(v as 'h')} />}
        <button type="button" class="prim" disabled={!ok} onClick={take}>{t('invite')}</button>
      </div>}
    </>
  );
}

const lengthOf = (o: Occ) => { const m = Math.round((o.end - o.start) / 60000), h = Math.floor(m / 60); return !m ? '' : !h ? t('durM', m) : m % 60 ? t('flLen', h, m % 60) : t('durH', h); };
/** Date and time of an event, the time large. */
function When({ occ: o, flight, repeat }: { occ: Occ; flight: boolean; repeat: string }) {
  const full = (x: number) => f(x, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), one = dayOf(o.start) === dayOf(Math.max(o.start, o.end - 1)), days = Math.round((o.end - o.start) / DAY);
  const side = (day: number, big: string) => <div><small>{f(day, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</small>{big && <b>{big}</b>}</div>;
  return (
    <div class="when">
      {o.allDay ? <><b class="wday">{one ? full(o.start) : `${fDay(o.start)} – ${f(o.end - DAY, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}`}</b><small>{t('allDay')}{days > 1 && ` · ${t('durD', days)}`}</small></>
        : flight ? <b class="wday">{full(o.start)}</b>
        : one || dayOf(o.start) === dayOf(o.end) ? <><small>{full(o.start)}</small><p class="wtime"><b>{fTime(o.start)}{o.end > o.start && ` – ${fTime(o.end)}`}</b><span>{lengthOf(o)}</span></p></>
        : <div class="wtwo">{side(o.start, fTime(o.start))}<Icon n="r" s={18} />{side(o.end, fTime(o.end))}</div>}
      {!o.allDay && <OtherTimes occ={o} start={o.start} end={o.end} />}
      {repeat && <p class="wrep"><Icon n="repeat" s={16} />{repeat}</p>}
    </div>
  );
}

export function Details({ occ }: { occ: Occ }) {
  const e = occ.ev, cal = store.calendars.get(e.calendar_id), edit = store.canEdit(e.calendar_id), master = occ.masterId ? store.events.get(occ.masterId) : null, files = store.files(e), fl = occ.masterId ? null : flightOf(e);
  const rem = e.reminders ?? (occ.allDay ? cal?.reminders_all_day : cal?.reminders) ?? [];
  const next = nextOf(countId(occ)), counted = store.settings.count.includes(countId(occ));
  const copy = () => { closeAll(); set({ clip: occ, snack: null }); }, toEdit = () => push(fl ? { k: 'flight', occ } : { k: 'editor', occ });
  return (
    <Dialog title="" size="small" onClose={pop} down={{ run: pop, hint: t('pullClose') }} up={edit ? { run: toEdit, hint: t('edit') } : undefined} head={<span class="acts">
      <IconBtn n="share" label={t('sendEv')} onClick={() => push({ k: 'share', occ })} />
      <IconBtn n="copy" label={t('copy')} onClick={copy} />
      {edit && <IconBtn n="trash" label={t('del')} onClick={() => removeOcc(occ)} />}
      {edit && <IconBtn n="edit" label={t('edit')} onClick={toEdit} />}
    </span>}>
      <div class={'dt ' + colorOf(occ)}>{iconOf(e) ? <i class="sq"><EvIcon n={iconOf(e)!} s={18} /></i> : <i class="sq" />}<h3>{e.title || t('untitled')}</h3></div>
      <When occ={occ} flight={!!fl} repeat={master?.rrule ? describe(master.rrule) : ''} />
      <Clash x={clashOf(occ)} self={occ} />
      {fl && <FlightCard e={e} fl={fl} />}
      <CallCard url={e.video_url} />
      {e.location && <a class="row" href={mapUrl(e.location, e.lat, e.lng)} {...mapTarget} aria-label={`${e.location}, ${t('openMap')}`}><Icon n="pin" /><span class="grow">{e.location}</span></a>}
      <MapPreview location={e.location} lat={e.lat} lng={e.lng} cls={colorOf(occ)} />
      <LinkCards links={e.links} />
      {e.notes && <div class="row tall-row"><Icon n="notes" /><p class="grow pre">{e.notes}</p></div>}
      {rem.length > 0 && <div class="row"><Icon n="bell" /><span class="grow">{rem.map((m) => remText(m, occ.allDay)).join(', ')}</span></div>}
      {files.length > 0 && <div class="row tall-row"><Icon n="clip" /><div class="grow">{files.map((a) => <FileRow key={a.id} a={a} />)}</div></div>}
      <div class={'row ' + colorOf(occ)}><span class="cicol"><Icon n="cal" /></span><span class="grow">{cal?.name}{cal && store.shared(cal) && <small>{t('ownerIs', cal.owner_email)}</small>}{!edit && <small>{t('readOnly')}</small>}</span></div>
      {(next || counted) && <div class="row cdrow"><Icon n="hour" /><Switch on={counted} label={t('countdown')} sub={counted && next ? countText(next) : undefined} onChange={(on) => setCount(countId(occ), on)} /></div>}
    </Dialog>
  );
}

function RepeatEditor({ value, start, onChange }: { value: string | null; start: number; onChange: (r: string | null) => void }) {
  const r = value ? parseRule(value) : null, [custom, setCustom] = useState(false);
  const mk = (p: Partial<Rule>): string => ruleText({ freq: 'WEEKLY', interval: 1, byday: [], nth: null, until: null, count: null, ...p });
  const presets: [string, string | null, string][] = [['none', null, t('rNone')], ['d', mk({ freq: 'DAILY' }), t('rDaily')], ['w', mk({ byday: [wd(start)] }), t('rWeekly')], ['w2', mk({ interval: 2, byday: [wd(start)] }), t('rBiweekly')], ['wd', mk({ byday: [0, 1, 2, 3, 4] }), t('rWeekdays')], ['m', mk({ freq: 'MONTHLY' }), t('rMonthly')], ['y', mk({ freq: 'YEARLY' }), t('rYearly')]];
  const hit = presets.find((p) => p[1] === value || (value && p[1] === value + ';BYDAY=' + WD[wd(start)]));
  const cur = custom || !hit ? 'c' : hit[0], up = (p: Partial<Rule>) => onChange(ruleText({ ...(r ?? parseRule(mk({ byday: [wd(start)] }))!), ...p }));
  const units: [Freq, string][] = [['DAILY', t('uDaily')], ['WEEKLY', t('uWeekly')], ['MONTHLY', t('uMonthly')], ['YEARLY', t('uYearly')]];
  const long = (d: number) => f(Date.UTC(2024, 0, 1 + d), { weekday: 'long' });
  const nths = [nthOf(start), ...(isLast(start) && nthOf(start) !== -1 ? [-1] : [])];
  return (
    <>
      <Select label={t('repeat')} value={cur} items={[...presets.map((p) => ({ v: p[0], l: p[2] })), { v: 'c', l: value && !hit ? describe(value) : t('rCustom') }]} onPick={(v) => { if (v === 'c') { setCustom(true); if (!value) onChange(mk({ byday: [wd(start)] })); } else { setCustom(false); onChange(presets.find((p) => p[0] === v)![1]); } }} />
      {cur === 'c' && r && (
        <div class="custom">
          <div class="line"><span>{t('every')}</span><input class="inp num" type="number" min={1} max={99} aria-label={t('every')} value={r.interval} onChange={(e) => up({ interval: Math.max(1, Math.min(99, +e.currentTarget.value || 1)) })} />
            <Select label={t('repeat')} value={r.freq} items={units.map(([v, l]) => ({ v, l }))} onPick={(v) => { const q = v as Freq; up({ freq: q, nth: null, byday: q === 'WEEKLY' ? [wd(start)] : [] }); }} /></div>
          {r.freq === 'WEEKLY' && <div class="wdays">{WD.map((_, d) => { const on = r.byday.includes(d) || (!r.byday.length && d === wd(start)); return <button type="button" key={d} aria-pressed={on} aria-label={long(d)} disabled={d === wd(start)} onClick={() => { const s = new Set(r.byday.length ? r.byday : [wd(start)]); if (s.has(d)) s.delete(d); else s.add(d); up({ byday: [...s] }); }}>{long(d).slice(0, 2)}</button>; })}</div>}
          {r.freq === 'MONTHLY' && <Select label={t('rMonthly')} value={String(r.nth ?? 0)} items={[{ v: '0', l: t('onDay', new Date(start).getUTCDate()) }, ...nths.map((x) => ({ v: String(x), l: t('onNth', t(x === -1 ? 'nthL' : (`nth${x}` as 'nth1')), long(wd(start))) }))]} onPick={(v) => up(+v ? { nth: +v, byday: [wd(start)] } : { nth: null, byday: [] })} />}
          <div class="line"><span>{t('rEnd')}</span>
            <Select label={t('rEnd')} value={r.count ? 'c' : r.until ? 'u' : 'n'} items={[{ v: 'n', l: t('eNever') }, { v: 'u', l: t('eUntil') }, { v: 'c', l: t('eCount') }]} onPick={(v) => up({ count: v === 'c' ? 10 : null, until: v === 'u' ? ymd(start + 90 * DAY) : null })} />
            {r.until && <DateField label={t('eUntil')} value={fromYmd(r.until)} min={dayOf(start)} onPick={(d) => up({ until: ymd(d), count: null })} />}
            {r.count && <><input class="inp num" type="number" min={1} max={999} aria-label={t('eCount')} value={r.count} onChange={(e) => up({ count: Math.max(1, Math.min(999, +e.currentTarget.value || 1)), until: null })} /><span>{t('times')}</span></>}</div>
        </div>
      )}
    </>
  );
}

function LocationField({ value, onChange }: { value: { location: string; lat: number | null; lng: number | null }; onChange: (v: { location: string; lat: number | null; lng: number | null }) => void }) {
  const [list, setList] = useState<Place[]>([]), [act, setAct] = useState(-1), ac = useRef<AbortController | null>(null), tm = useRef(0);
  const stop = () => { clearTimeout(tm.current); ac.current?.abort(); };
  useEffect(() => stop, []);
  const type = (q: string) => {
    onChange({ location: q, lat: null, lng: null });
    stop(); setAct(-1);
    const known = knownPlaces(q);
    setList(known);
    if (q.trim().length < 3 || !navigator.onLine) return;
    tm.current = window.setTimeout(() => {
      const c = (ac.current = new AbortController());
      searchPlaces(q, c.signal).then((r) => !c.signal.aborted && setList([...known, ...r.filter((p) => !known.some((k) => k.name === placeText(p)))].slice(0, 7))).catch(() => { /* typing a place by hand always works */ });
    }, 450);
  };
  const pick = (p: Place) => { stop(); setList([]); onChange({ location: placeText(p), lat: p.lat, lng: p.lng }); };
  return (
    <div class="grow locbox">
      <input class="inp" role="combobox" aria-expanded={list.length > 0} aria-controls="places" aria-autocomplete="list" aria-activedescendant={act >= 0 ? 'pl' + act : undefined} aria-label={t('loc')} placeholder={t('locPh')} autocomplete="off" value={value.location} maxLength={1000} onInput={(e) => type(e.currentTarget.value)}
        onKeyDown={(e) => { if (!list.length) return; if (e.key === 'ArrowDown') { e.preventDefault(); setAct((act + 1) % list.length); } else if (e.key === 'ArrowUp') { e.preventDefault(); setAct((act - 1 + list.length) % list.length); } else if (e.key === 'Enter' && act >= 0) { e.preventDefault(); pick(list[act]); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setList([]); } }} onBlur={() => setTimeout(() => setList([]), 200)} />
      {list.length > 0 && <div class="places"><div id="places" role="listbox" aria-label={t('loc')}>{list.map((p, i) => <button type="button" role="option" id={'pl' + i} aria-selected={i === act} tabIndex={-1} key={placeText(p)} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(p)}><Icon n={p.known ? 'clock' : 'pin'} s={18} /><span>{p.name}<small>{p.known ? t('prevUsed') : p.detail}</small></span></button>)}</div><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a></div>}
    </div>
  );
}

export function Editor({ occ, draft }: { occ: Occ | null; draft?: Draft }) {
  const editable = store.cals.filter((c) => store.canEdit(c.id)), src = occ?.ev, master = occ?.masterId ? store.events.get(occ.masterId) : null;
  // Weekdays of a rule count in the event's own zone; on screen they follow the zone in use.
  const toShown = (r: string | null) => (r && occ && !occ.allDay ? shiftRule(r, convert(occ.start, zone(), src!.tz), occ.start) : r);
  const init = useMemo(() => {
    const base = Math.ceil(now() / HOUR) * HOUR, d: Draft = draft ?? { start: ui.date + (base - dayOf(base)), end: ui.date + (base - dayOf(base)) + HOUR, allDay: false };
    return occ
      ? { title: src!.title, allDay: occ.allDay, start: occ.start, end: occ.end, loc: { location: src!.location, lat: src!.lat, lng: src!.lng }, notes: src!.notes, video: src!.video_url, icon: src!.icon ?? '', links: src!.links, cal: src!.calendar_id, rrule: toShown(master?.rrule ?? src!.rrule), rem: src!.reminders }
      : { title: '', allDay: d.allDay, start: d.start, end: d.end, loc: { location: '', lat: null as number | null, lng: null as number | null }, notes: '', video: '', icon: '', links: [] as Link[], cal: '', rrule: d.rrule ?? null as string | null, rem: null as number[] | null };
  }, []);
  const [raw, setS] = useState(init), [auto, setAuto] = useState(!occ), [files, setFiles] = useState<NewFile[]>(() => (src ? store.files(src) : [])), [removed, setRemoved] = useState<NewFile[]>([]), [err, setErr] = useState(''), had = !!occ && store.settings.count.includes(countId(occ)), [count, setCnt] = useState(had), linkText = useRef(''), [atHome, setAtHome] = useState(false), [rule0, setRule0] = useState(init.rrule);
  const up = (p: Partial<typeof init>) => { setErr(''); setS((x) => ({ ...x, ...p })); };
  const byHand = (p: Partial<typeof init>) => { setAuto(false); if (q && auto) p = { title: q.title, ...p }; up(p); };
  const q = useMemo(() => (auto && raw.title ? quickAdd(raw.title, now(), dayOf(init.start)) : null), [auto, raw.title]);
  // What will be saved: the recognised text fills in the date, time and repeat until one of them is set by hand.
  // Right after the first sign-in the calendars may still be loading, so the choice is made when needed.
  const s = { ...raw, cal: raw.cal || store.newCal };
  const v = q ? { ...s, title: q.title, start: q.start, end: q.end, allDay: q.allDay, rrule: q.rrule ?? s.rrule, loc: q.location ? { location: q.location, lat: null, lng: null } : s.loc } : s;
  const cal = store.calendars.get(v.cal), rem = v.rem ?? (v.allDay ? cal?.reminders_all_day : cal?.reminders) ?? [];
  // The times in the fields can be meant in the standard zone instead of the one in use. Everything outside the form needs them in the one in use.
  const tz = atHome && !v.allDay ? store.home : zone(), start = convert(v.start, tz, zone()), end = start + (v.end - v.start);
  // Typed times keep their digits. An event that exists and was not moved stays at its moment, so its times are converted.
  const flip = () => {
    if (occ && start === init.start && end === init.end) {
      const x = convert(start, zone(), atHome ? zone() : store.home), turn = (r: string | null) => r && shiftRule(r, v.start, x);
      up({ start: x, end: x + (v.end - v.start), rrule: turn(v.rrule) }); setRule0(turn(rule0));
    }
    setAtHome(!atHome);
  };
  const setStart = (x: number) => byHand({ start: x, end: x + (v.end - v.start), allDay: v.allDay, rrule: v.rrule, loc: v.loc });
  const setEnd = (x: number) => byHand({ start: v.start, end: x, allDay: v.allDay, rrule: v.rrule, loc: v.loc });
  const setAll = (on: boolean) => byHand(on ? { allDay: true, start: dayOf(v.start), end: dayOf(Math.max(v.start, v.end - 1)) + DAY, rrule: v.rrule, rem: null } : { allDay: false, start: dayOf(v.start) + 9 * HOUR, end: dayOf(v.end - 1) + 10 * HOUR, rrule: v.rrule, rem: null });

  const save = () => {
    if (v.end < v.start) { setErr(t('endBefore')); return; }
    if (!v.cal) return;
    // A link still standing in its field counts too, and a call link in the wrong field finds its place.
    const typed = linkText.current ? makeLink(linkText.current) : null;
    let links = typed && !v.links.some((l) => l.url === typed.url) ? [...v.links, typed].slice(0, LINKS_MAX) : v.links, video = readCall(v.video)?.url ?? '';
    const call = video ? undefined : links.find((l) => !(occ && init.links.includes(l)) && readCall(l.url)?.service && readCall(l.url)?.id);
    if (call) { video = call.url; links = links.filter((l) => l !== call); }
    localStorage.setItem('basic-calendar:cal', v.cal);
    const attach = (id: string, c: string): Item[] => [...files.filter((a) => !('event_id' in a)).map((a) => ({ table: 'attachments' as const, after: { ...a, event_id: id, calendar_id: c } })), ...removed.map((a) => ({ table: 'attachments' as const, after: { ...store.attachments.get(a.id)!, deleted: true } }))];
    if (!occ) {
      const e = newEvent({ title: v.title.trim(), all_day: v.allDay, tz, start: v.start, end: v.end, ...v.loc, notes: v.notes, video_url: video, links, icon: v.icon, calendar_id: v.cal, rrule: v.rrule, reminders: v.rem });
      const hid = store.settings.hidden;
      if (hid.includes(v.cal)) void store.setSettings({ hidden: hid.filter((x) => x !== v.cal) });
      finish();
      if (count) setCount(e.id, true);
      set({ date: dayOf(start) });
      void run([{ table: 'events', after: e }, ...attach(e.id, v.cal)], t('saved'));
      return;
    }
    if (count !== had) setCount(countId(occ), count);
    const p: Patch = {}, o = init;
    if (v.title.trim() !== o.title) p.title = v.title.trim();
    if (v.notes !== o.notes) p.notes = v.notes;
    if (v.loc.location !== o.loc.location || v.loc.lat !== o.loc.lat) Object.assign(p, v.loc);
    if (v.cal !== o.cal) p.calendar_id = v.cal;
    // A series stays in its own zone: its changed and skipped days are kept in that one.
    const moved = tz !== zone() && !occ.masterId && tz !== src!.tz;
    if (moved) p.tz = tz;
    if (v.rrule !== rule0) p.rrule = v.rrule && !v.allDay && !occ.allDay ? shiftRule(v.rrule, v.start, convert(v.start, tz, p.tz ?? src!.tz)) : v.rrule;
    if (v.icon !== o.icon) p.icon = v.icon;
    if (video !== o.video) p.video_url = video;
    if (links !== o.links) p.links = links;
    if (JSON.stringify(v.rem) !== JSON.stringify(o.rem)) p.reminders = v.rem;
    if (v.allDay !== o.allDay) p.all_day = v.allDay;
    if (moved || start !== o.start || end !== o.end) { p.start = start; p.end = end; }
    const newFiles = files.some((a) => !('event_id' in a)) || removed.length > 0;
    if (!Object.keys(p).length) { finish(); if (newFiles) void run(attach(occ.masterId ?? src!.id, src!.calendar_id), t('saved')); return; }
    const go = (scope: 'one' | 'following' | 'all') => {
      finish();
      // Attachment changes come first, so that a split or moved series copies the right ones.
      void (async () => {
        const a = newFiles ? await store.commit(attach(occ.masterId ?? src!.id, src!.calendar_id)) : [];
        const items = editEvent(store, occ, p, scope), born = items.find((i) => i.table === 'events' && !(i.after as Ev).master_id && !store.events.has(i.after.id));
        snack(t('saved'), [...a, ...(await store.commit(withTrips(items)))]);
        // A series that was split or moved goes on under a new id, and its countdown with it.
        if (count && born && scope !== 'one') setCount(born.after.id, true);
      })();
    };
    // A new repeat rule cannot apply to one occurrence alone.
    if (occ.masterId && p.rrule === undefined) withScope(occ, t('scopeEdit'), go);
    else if (occ.masterId) push({ k: 'scope', title: t('scopeEdit') + '\u0000', run: go });
    else go('all');
  };
  const dateIn = (x: number, on: (n: number) => void, lab: string, min?: number) => <DateField label={lab} value={x} min={min} onPick={on} />;
  const timeIn = (x: number, on: (n: number) => void, lab: string) => <TimeField label={lab} value={x} onPick={(ms) => on(dayOf(x) + ms)} />;
  return (
    <Dialog title={occ ? t('editEv') : t(draft?.rrule ? 'newSeries' : 'newEv')} size="full" onClose={pop} cancel={t('cancel')} down={{ run: () => { if (!occ && raw === init && !files.length && !linkText.current && !count && !atHome) pop(); else save(); }, hint: t('pullSave') }} head={<button type="submit" form="ev" class="prim" disabled={!v.cal}>{t('save')}</button>}>
      <form id="ev" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <input class="inp title" aria-label={t('title')} placeholder={t(occ ? 'title' : 'titlePh')} value={s.title} maxLength={1000} autofocus={!occ} autocomplete="off" onInput={(e) => up({ title: e.currentTarget.value })} />
        {q && <div class="quick" role="status"><Icon n="check" s={18} /><span class="grow"><b>{q.title || t('untitled')}</b><br />{fDay(q.start)}{q.allDay ? `, ${t('allDay')}` : `, ${fTime(q.start)} – ${fTime(q.end)}`}{q.rrule ? ` · ${describe(q.rrule)}` : ''}</span><button type="button" class="ib" aria-label={t('ignore')} title={t('ignore')} onClick={() => setAuto(false)}><Icon n="x" s={18} /></button></div>}
        <IconField value={v.icon} own={src ? ownIcon(src) : ''} title={v.title} cls={'c-' + (cal ? store.color(cal) : 'blue')} onPick={(icon) => up({ icon })} />
        <Switch on={v.allDay} label={t('allDay')} onChange={setAll} />
        <div class="line dates"><span>{t('starts')}</span>{dateIn(v.start, (d) => setStart(d + (v.start - dayOf(v.start))), t('starts'))}{!v.allDay && timeIn(v.start, setStart, t('starts'))}</div>
        <div class="line dates"><span>{t('ends')}</span>{dateIn(v.allDay ? v.end - DAY : v.end, (d) => setEnd(v.allDay ? d + DAY : d + (v.end - dayOf(v.end))), t('ends'), dayOf(v.start))}{!v.allDay && timeIn(v.end, setEnd, t('ends'))}</div>
        {!v.allDay && away() && <p class="znote"><Icon n="globe" s={16} /><span class="grow">{t(atHome ? 'zUsed' : 'zNote', zoneName(tz))} <OtherTimes start={v.start} end={v.end} from={tz} /></span>
          {(atHome || diffText(store.home, zone(), wallToUtc(v.start, zone()))) && <button type="button" class="tag" aria-pressed={atHome} onClick={flip}>{t('zUse', zoneName(store.home))}</button>}</p>}
        {err && <p class="err" role="alert">{err}</p>}
        <Clash x={{ start, end, allDay: v.allDay, cal: v.cal, title: v.title }} self={occ} />
        <div class="fr"><Icon n="repeat" /><div class="grow"><RepeatEditor value={v.rrule} start={v.start} onChange={(r) => byHand({ start: v.start, end: v.end, allDay: v.allDay, loc: v.loc, rrule: r })} /></div></div>
        <div class="fr"><Icon n="pin" /><div class="grow"><LocationField value={v.loc} onChange={(loc) => up({ loc })} /><MapPreview {...v.loc} cls={'c-' + (cal ? store.color(cal) : 'blue')} /></div></div>
        <div class="fr"><Icon n="video" /><div class="grow"><CallField value={s.video} onChange={(video) => up({ video })} /></div></div>
        <div class="fr"><i class={'sq c-' + (cal ? store.color(cal) : 'blue')} /><Select cls="inp grow" label={t('cal')} value={v.cal} items={editable.map((c) => ({ v: c.id, l: c.name, c: store.color(c) }))} onPick={(x) => up({ cal: x })} /></div>
        <div class="fr"><Icon n="bell" /><div class="grow"><Reminders value={rem} allDay={v.allDay} onChange={(r) => up({ rem: r })} />{v.rem && <button type="button" class="link" onClick={() => up({ rem: null })}>{t('remDefault')}</button>}</div></div>
        <div class="fr"><Icon n="hour" /><div class="grow"><Switch on={count} label={t('countdown')} sub={t('cdHint')} onChange={setCnt} /></div></div>
        <div class="fr"><Icon n="notes" /><textarea class="inp grow" rows={3} aria-label={t('notes')} placeholder={t('notes')} value={s.notes} maxLength={20000} onInput={(e) => up({ notes: e.currentTarget.value })} /></div>
        <div class="fr"><Icon n="link" /><div class="grow"><LinksField value={s.links} onChange={(fn) => setS((x) => ({ ...x, links: fn(x.links) }))} onText={(x) => { linkText.current = x; }} /></div></div>
        <div class="fr"><Icon n="clip" /><div class="grow">
          {files.map((a) => <FileRow key={a.id} a={a} onRemove={() => { setFiles(files.filter((x) => x !== a)); if ('event_id' in a) setRemoved([...removed, a]); }} />)}
          <label class="filebtn">{t('addFile')}<input type="file" multiple onChange={async (e) => { const el = e.currentTarget, n = await takeFiles([...(el.files ?? [])]); el.value = ''; setFiles((x) => [...x, ...n]); }} /></label></div></div>
      </form>
      {occ && <div class="ebtns"><button type="button" class="link" onClick={() => { closeAll(); set({ clip: occ, snack: null }); }}><Icon n="copy" />{t('copy')}</button><button type="button" class="link danger" onClick={() => removeOcc(occ)}><Icon n="trash" />{t('del')}</button></div>}
    </Dialog>
  );
}

export function ScopeDialog({ title, run }: { title: string; run: (s: 'one' | 'following' | 'all') => void }) {
  const noOne = title.endsWith('\u0000');
  return (
    <Dialog title={title.replace('\u0000', '')} size="small" onClose={pop}>
      <div class="scope">{([['one', t('one')], ['following', t('following')], ['all', t('all')]] as const).filter((x) => !noOne || x[0] !== 'one').map(([k, l]) => <button type="button" key={k} onClick={() => run(k)}>{l}</button>)}</div>
    </Dialog>
  );
}
