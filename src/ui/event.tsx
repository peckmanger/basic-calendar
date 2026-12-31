import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { fDay, f, fTime, t } from '../lib/i18n.ts';
import { knownPlaces, mapUrl, type Place, placeText, searchPlaces } from '../lib/places.ts';
import { quickAdd } from '../lib/quickadd.ts';
import { describe, type Freq, isLast, nthOf, parseRule, type Rule, ruleText, WD } from '../lib/rule.ts';
import { editEvent, newEvent, type Item, type Patch } from '../lib/series.ts';
import { store } from '../lib/store.ts';
import type { Occ } from '../lib/types.ts';
import { DAY, dayOf, fromYmd, hashId, hm, HOUR, MIN, now, wd, ymd } from '../lib/util.ts';
import { Dialog, Icon, IconBtn, Switch } from './bits.tsx';
import { FileRow, type NewFile, takeFiles } from './files.tsx';
import { closeAll, colorOf, type Draft, pop, push, removeOcc, run, set, snack, ui, withScope } from './state.ts';

export function remText(m: number, allDay: boolean): string {
  if (allDay) return m === -540 ? t('ad0') : m === 900 ? t('ad1') : m === 9540 ? t('ad7') : t('hB', Math.round(m / 60));
  return m === 0 ? t('at0') : m === 10080 ? t('wB') : m % 1440 === 0 ? t('dB', m / 1440) : m % 60 === 0 ? t('hB', m / 60) : t('minB', m);
}
export const REM = { timed: [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080], all: [-540, 900, 9540] };

export function Reminders({ value, allDay, onChange }: { value: number[]; allDay: boolean; onChange: (v: number[]) => void }) {
  const opts = (allDay ? REM.all : REM.timed).filter((m) => !value.includes(m));
  return (
    <div class="chips">
      {value.length === 0 && <span class="sub">{t('remNone')}</span>}
      {value.map((m) => <span class="tag" key={m}>{remText(m, allDay)}<button type="button" aria-label={`${t('remove')}: ${remText(m, allDay)}`} onClick={() => onChange(value.filter((x) => x !== m))}><Icon n="x" s={15} /></button></span>)}
      {value.length < 5 && <select class="tag add" aria-label={t('remAdd')} value="" onChange={(e) => { const v = e.currentTarget.value; e.currentTarget.value = ''; if (v) onChange([...value, +v].sort((a, b) => a - b)); }}><option value="">+ {t('remind')}</option>{opts.map((m) => <option key={m} value={m}>{remText(m, allDay)}</option>)}</select>}
    </div>
  );
}

export function whenText(o: Occ): string {
  const full = (x: number) => f(x, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  if (o.allDay) { const l = o.end - DAY; return l > o.start ? `${fDay(o.start)} – ${full(l)}` : full(o.start); }
  return dayOf(o.start) === dayOf(o.end) ? `${full(o.start)}, ${fTime(o.start)} – ${fTime(o.end)}` : `${fDay(o.start)}, ${fTime(o.start)} – ${fDay(o.end)}, ${fTime(o.end)}`;
}

export function Details({ occ }: { occ: Occ }) {
  const e = occ.ev, cal = store.calendars.get(e.calendar_id), edit = store.canEdit(e.calendar_id), master = occ.masterId ? store.events.get(occ.masterId) : null, files = store.files(e);
  const rem = e.reminders ?? (occ.allDay ? cal?.reminders_all_day : cal?.reminders) ?? [];
  const copy = () => { closeAll(); set({ clip: occ, snack: null }); };
  return (
    <Dialog title="" size="small" onClose={pop} head={<span class="acts">
      <IconBtn n="copy" label={t('copy')} onClick={copy} />
      {edit && <IconBtn n="trash" label={t('del')} onClick={() => removeOcc(occ)} />}
      {edit && <IconBtn n="edit" label={t('edit')} onClick={() => push({ k: 'editor', occ })} />}
    </span>}>
      <div class={'dt ' + colorOf(occ)}><i class="sq" /><div><h3>{e.title || t('untitled')}</h3><p>{whenText(occ)}</p>{master?.rrule && <p class="sub">{describe(master.rrule)}</p>}</div></div>
      {e.location && <a class="row" href={mapUrl(e.location, e.lat, e.lng)} target="_blank" rel="noopener" aria-label={`${e.location}, ${t('openMap')}`}><Icon n="pin" /><span class="grow">{e.location}</span></a>}
      {e.notes && <div class="row top"><Icon n="notes" /><p class="grow pre">{e.notes}</p></div>}
      {rem.length > 0 && <div class="row"><Icon n="bell" /><span class="grow">{rem.map((m) => remText(m, occ.allDay)).join(', ')}</span></div>}
      {files.length > 0 && <div class="row top"><Icon n="clip" /><div class="grow">{files.map((a) => <FileRow key={a.id} a={a} />)}</div></div>}
      <div class="row"><Icon n="clock" /><span class="grow">{cal?.name}{!edit && <small>{t('readOnly')}</small>}</span></div>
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
      <select class="inp" aria-label={t('repeat')} value={cur} onChange={(e) => { const v = e.currentTarget.value; if (v === 'c') { setCustom(true); if (!value) onChange(mk({ byday: [wd(start)] })); } else { setCustom(false); onChange(presets.find((p) => p[0] === v)![1]); } }}>
        {presets.map((p) => <option key={p[0]} value={p[0]}>{p[2]}</option>)}<option value="c">{value && !hit ? describe(value) : t('rCustom')}</option>
      </select>
      {cur === 'c' && r && (
        <div class="custom">
          <div class="line"><span>{t('every')}</span><input class="inp num" type="number" min={1} max={99} aria-label={t('every')} value={r.interval} onChange={(e) => up({ interval: Math.max(1, Math.min(99, +e.currentTarget.value || 1)) })} />
            <select class="inp" aria-label={t('repeat')} value={r.freq} onChange={(e) => { const q = e.currentTarget.value as Freq; up({ freq: q, nth: null, byday: q === 'WEEKLY' ? [wd(start)] : [] }); }}>{units.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          {r.freq === 'WEEKLY' && <div class="wdays">{WD.map((_, d) => { const on = r.byday.includes(d) || (!r.byday.length && d === wd(start)); return <button type="button" key={d} aria-pressed={on} aria-label={long(d)} disabled={d === wd(start)} onClick={() => { const s = new Set(r.byday.length ? r.byday : [wd(start)]); if (s.has(d)) s.delete(d); else s.add(d); up({ byday: [...s] }); }}>{long(d).slice(0, 2)}</button>; })}</div>}
          {r.freq === 'MONTHLY' && <select class="inp" aria-label={t('rMonthly')} value={r.nth ?? 0} onChange={(e) => { const v = +e.currentTarget.value; up(v ? { nth: v, byday: [wd(start)] } : { nth: null, byday: [] }); }}><option value={0}>{t('onDay', new Date(start).getUTCDate())}</option>{nths.map((x) => <option key={x} value={x}>{t('onNth', t(x === -1 ? 'nthL' : (`nth${x}` as 'nth1')), long(wd(start)))}</option>)}</select>}
          <div class="line"><span>{t('rEnd')}</span>
            <select class="inp" aria-label={t('rEnd')} value={r.count ? 'c' : r.until ? 'u' : 'n'} onChange={(e) => { const v = e.currentTarget.value; up({ count: v === 'c' ? 10 : null, until: v === 'u' ? ymd(start + 90 * DAY) : null }); }}><option value="n">{t('eNever')}</option><option value="u">{t('eUntil')}</option><option value="c">{t('eCount')}</option></select>
            {r.until && <input class="inp" type="date" aria-label={t('eUntil')} value={r.until} min={ymd(start)} onChange={(e) => e.currentTarget.value && up({ until: e.currentTarget.value, count: null })} />}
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
  const last = localStorage.getItem('basic-calendar:cal');
  const usual = (editable.find((c) => c.id === last && !store.settings.hidden.includes(c.id)) ?? editable.find((c) => c.id === hashId(store.user + 'private')) ?? editable.find((c) => !store.settings.hidden.includes(c.id)) ?? editable[0])?.id ?? '';
  const init = useMemo(() => {
    const base = Math.ceil(now() / HOUR) * HOUR, d = draft ?? { start: ui.date + (base - dayOf(base)), end: ui.date + (base - dayOf(base)) + HOUR, allDay: false };
    return occ
      ? { title: src!.title, allDay: occ.allDay, start: occ.start, end: occ.end, loc: { location: src!.location, lat: src!.lat, lng: src!.lng }, notes: src!.notes, cal: src!.calendar_id, rrule: master?.rrule ?? src!.rrule, rem: src!.reminders }
      : { title: '', allDay: d.allDay, start: d.start, end: d.end, loc: { location: '', lat: null as number | null, lng: null as number | null }, notes: '', cal: '', rrule: null as string | null, rem: null as number[] | null };
  }, []);
  const [raw, setS] = useState(init), [auto, setAuto] = useState(!occ), [files, setFiles] = useState<NewFile[]>(() => (src ? store.files(src) : [])), [removed, setRemoved] = useState<NewFile[]>([]), [err, setErr] = useState('');
  const up = (p: Partial<typeof init>) => { setErr(''); setS((x) => ({ ...x, ...p })); };
  const byHand = (p: Partial<typeof init>) => { setAuto(false); if (q && auto) p = { title: q.title, ...p }; up(p); };
  const q = useMemo(() => (auto && raw.title ? quickAdd(raw.title, now(), dayOf(init.start)) : null), [auto, raw.title]);
  // What will be saved: the recognised text fills in the date, time and repeat until one of them is set by hand.
  // Right after the first sign-in the calendars may still be loading, so the choice is made when needed.
  const s = { ...raw, cal: raw.cal || usual };
  const v = q ? { ...s, title: q.title, start: q.start, end: q.end, allDay: q.allDay, rrule: q.rrule ?? s.rrule, loc: q.location ? { location: q.location, lat: null, lng: null } : s.loc } : s;
  const cal = store.calendars.get(v.cal), rem = v.rem ?? (v.allDay ? cal?.reminders_all_day : cal?.reminders) ?? [];
  const setStart = (x: number) => byHand({ start: x, end: x + (v.end - v.start), allDay: v.allDay, rrule: v.rrule, loc: v.loc });
  const setEnd = (x: number) => byHand({ start: v.start, end: x, allDay: v.allDay, rrule: v.rrule, loc: v.loc });
  const setAll = (on: boolean) => byHand(on ? { allDay: true, start: dayOf(v.start), end: dayOf(Math.max(v.start, v.end - 1)) + DAY, rrule: v.rrule, rem: null } : { allDay: false, start: dayOf(v.start) + 9 * HOUR, end: dayOf(v.end - 1) + 10 * HOUR, rrule: v.rrule, rem: null });

  const save = () => {
    if (v.end < v.start) { setErr(t('endBefore')); return; }
    if (!v.cal) return;
    localStorage.setItem('basic-calendar:cal', v.cal);
    const attach = (id: string, c: string): Item[] => [...files.filter((a) => !('event_id' in a)).map((a) => ({ table: 'attachments' as const, after: { ...a, event_id: id, calendar_id: c } })), ...removed.map((a) => ({ table: 'attachments' as const, after: { ...store.attachments.get(a.id)!, deleted: true } }))];
    if (!occ) {
      const e = newEvent({ title: v.title.trim(), all_day: v.allDay, start: v.start, end: v.end, ...v.loc, notes: v.notes, calendar_id: v.cal, rrule: v.rrule, reminders: v.rem });
      const hid = store.settings.hidden;
      if (hid.includes(v.cal)) void store.setSettings({ hidden: hid.filter((x) => x !== v.cal) });
      closeAll();
      set({ date: dayOf(v.start) });
      void run([{ table: 'events', after: e }, ...attach(e.id, v.cal)], t('saved'));
      return;
    }
    const p: Patch = {}, o = init;
    if (v.title.trim() !== o.title) p.title = v.title.trim();
    if (v.notes !== o.notes) p.notes = v.notes;
    if (v.loc.location !== o.loc.location || v.loc.lat !== o.loc.lat) Object.assign(p, v.loc);
    if (v.cal !== o.cal) p.calendar_id = v.cal;
    if (v.rrule !== o.rrule) p.rrule = v.rrule;
    if (JSON.stringify(v.rem) !== JSON.stringify(o.rem)) p.reminders = v.rem;
    if (v.allDay !== o.allDay) p.all_day = v.allDay;
    if (v.start !== o.start || v.end !== o.end) { p.start = v.start; p.end = v.end; }
    const newFiles = files.some((a) => !('event_id' in a)) || removed.length > 0;
    if (!Object.keys(p).length) { closeAll(); if (newFiles) void run(attach(occ.masterId ?? src!.id, src!.calendar_id), t('saved')); return; }
    const go = (scope: 'one' | 'following' | 'all') => {
      closeAll();
      // Attachment changes come first, so that a split or moved series copies the right ones.
      void (async () => {
        const a = newFiles ? await store.commit(attach(occ.masterId ?? src!.id, src!.calendar_id)) : [];
        snack(t('saved'), [...a, ...(await store.commit(editEvent(store, occ, p, scope)))]);
      })();
    };
    // A new repeat rule cannot apply to one occurrence alone.
    if (occ.masterId && p.rrule === undefined) withScope(occ, t('scopeEdit'), go);
    else if (occ.masterId) push({ k: 'scope', title: t('scopeEdit') + '\u0000', run: go });
    else go('all');
  };
  const dateIn = (x: number, on: (n: number) => void, lab: string, min?: string) => <input class="inp" type="date" required aria-label={lab} value={ymd(x)} min={min} onChange={(e) => e.currentTarget.value && on(fromYmd(e.currentTarget.value))} />;
  const timeIn = (x: number, on: (n: number) => void, lab: string) => <input class="inp tmi" type="time" required aria-label={lab} value={hm(x)} onChange={(e) => { const [h, m] = e.currentTarget.value.split(':').map(Number); if (isFinite(h + m)) on(dayOf(x) + h * HOUR + m * MIN); }} />;
  return (
    <Dialog title={occ ? t('editEv') : t('newEv')} size="full" onClose={pop} head={<button type="submit" form="ev" class="prim" disabled={!v.cal}>{t('save')}</button>}>
      <form id="ev" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <input class="inp title" aria-label={t('title')} placeholder={t(occ ? 'title' : 'titlePh')} value={s.title} maxLength={1000} autofocus={!occ} autocomplete="off" onInput={(e) => up({ title: e.currentTarget.value })} />
        {q && <div class="quick" role="status"><Icon n="check" s={18} /><span class="grow"><b>{q.title || t('untitled')}</b><br />{fDay(q.start)}{q.allDay ? `, ${t('allDay')}` : `, ${fTime(q.start)} – ${fTime(q.end)}`}{q.rrule ? ` · ${describe(q.rrule)}` : ''}</span><button type="button" class="ib" aria-label={t('ignore')} title={t('ignore')} onClick={() => setAuto(false)}><Icon n="x" s={18} /></button></div>}
        <Switch on={v.allDay} label={t('allDay')} onChange={setAll} />
        <div class="line dates"><span>{t('starts')}</span>{dateIn(v.start, (d) => setStart(d + (v.start - dayOf(v.start))), t('starts'))}{!v.allDay && timeIn(v.start, setStart, t('starts'))}</div>
        <div class="line dates"><span>{t('ends')}</span>{dateIn(v.allDay ? v.end - DAY : v.end, (d) => setEnd(v.allDay ? d + DAY : d + (v.end - dayOf(v.end))), t('ends'), ymd(v.start))}{!v.allDay && timeIn(v.end, setEnd, t('ends'))}</div>
        {err && <p class="err" role="alert">{err}</p>}
        <div class="fr"><Icon n="repeat" /><div class="grow"><RepeatEditor value={v.rrule} start={v.start} onChange={(r) => byHand({ start: v.start, end: v.end, allDay: v.allDay, loc: v.loc, rrule: r })} /></div></div>
        <div class="fr"><Icon n="pin" /><LocationField value={v.loc} onChange={(loc) => up({ loc })} /></div>
        <div class="fr"><i class={'sq c-' + (cal ? store.color(cal) : 'blue')} /><select class="inp grow" aria-label={t('cal')} value={v.cal} onChange={(e) => up({ cal: e.currentTarget.value })}>{editable.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div class="fr"><Icon n="bell" /><div class="grow"><Reminders value={rem} allDay={v.allDay} onChange={(r) => up({ rem: r })} />{v.rem && <button type="button" class="link" onClick={() => up({ rem: null })}>{t('remDefault')}</button>}</div></div>
        <div class="fr"><Icon n="notes" /><textarea class="inp grow" rows={3} aria-label={t('notes')} placeholder={t('notes')} value={s.notes} maxLength={20000} onInput={(e) => up({ notes: e.currentTarget.value })} /></div>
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
