import { useEffect, useMemo, useState } from 'preact/hooks';
import { CLOUD } from '../lib/config.ts';
import { f, fTime, t } from '../lib/i18n.ts';
import { STATES } from '../lib/holidays.ts';
import { exportIcs } from '../lib/ics.ts';
import { readFiles } from '../lib/importer.ts';
import { disablePush, enablePush, pushState, type PushState, refreshPush } from '../lib/push.ts';
import { saugerCal } from '../lib/sauger.ts';
import { COLORS, store } from '../lib/store.ts';
import { supa, sync } from '../lib/sync.ts';
import type { Calendar, CalSet, Occ } from '../lib/types.ts';
import { DAY, dayOf, fold, today, uid } from '../lib/util.ts';
import { iconOf } from '../lib/icons.ts';
import { allSeries, countText, freqOf, type Series } from '../lib/glance.ts';
import { describe } from '../lib/rule.ts';
import { Dialog, EvIcon, Icon, IconBtn, Segs, Switch } from './bits.tsx';
import { Reminders } from './event.tsx';
import { Select } from './menu.tsx';
import { SaugerSettings } from './sauger.tsx';
import { ZoneSettings } from './zones.tsx';
import { closeAll, colorOf, holColor, newSeries, pop, push, run, set, snack, ui } from './state.ts';

const flip = <T,>(l: T[], x: T) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]);

export function CalendarList() {
  const s = store.settings, mine = store.cals.filter((c) => store.role(c) === 'owner'), shared = store.cals.filter((c) => store.role(c) !== 'owner');
  const row = (c: Calendar) => {
    const on = !s.hidden.includes(c.id);
    return (
      <div class="calrow" key={c.id}>
        <button type="button" role="switch" aria-checked={on} class="row" onClick={() => void store.setSettings({ hidden: flip(s.hidden, c.id) })}><i class={`box c-${store.color(c)}${on ? ' on' : ''}`}>{on && <Icon n="check" s={14} w={3.4} />}</i><span class="grow el">{c.name}</span>{c.id === saugerCal() && <span class="sub mark"><EvIcon n="edelweiss" s={19} /></span>}{store.members.some((m) => m.calendar_id === c.id) && <span class="sub mark"><Icon n="people" s={17} /></span>}</button>
        <IconBtn n="dots" s={18} label={`${t('editCal')}: ${c.name}`} onClick={() => { set({ drawer: false }); push({ k: 'calendar', cal: c }); }} />
      </div>
    );
  };
  return (
    <div class="callist">
      <div class="sech"><h2>{t('sets')}</h2><IconBtn n="plus" s={18} label={t('newSet')} onClick={() => { set({ drawer: false }); push({ k: 'set', set: null }); }} /></div>
      {s.sets.length === 0 ? <p class="sub hint">{t('setHint')}</p> : <div class="sets">{s.sets.map((g) => {
        const ids = g.cals.filter((id) => store.calendars.get(id) && !store.calendars.get(id)!.deleted), on = ids.length > 0 && ids.every((id) => !s.hidden.includes(id));
        return <span class={'set' + (on ? ' on' : '')} key={g.id}><button type="button" aria-pressed={on} onClick={() => void store.setSettings({ hidden: on ? [...new Set([...s.hidden, ...ids])] : s.hidden.filter((x) => !ids.includes(x)) })}>{g.name}</button><button type="button" class="se" aria-label={`${t('editSet')}: ${g.name}`} onClick={() => { set({ drawer: false }); push({ k: 'set', set: g }); }}><Icon n="dots" s={15} /></button></span>;
      })}</div>}
      <div class="sech"><h2>{t('cals')}</h2><IconBtn n="plus" s={18} label={t('newCal')} onClick={() => { set({ drawer: false }); push({ k: 'calendar', cal: null }); }} /></div>
      {mine.map(row)}
      <div class="calrow"><button type="button" role="switch" aria-checked={s.holidays} class="row" onClick={() => void store.setSettings({ holidays: !s.holidays })}><i class={`box ${holColor()}${s.holidays ? ' on' : ''}`}>{s.holidays && <Icon n="check" s={14} w={3.4} />}</i><span class="grow el">{t('hols')}</span></button><IconBtn n="dots" s={18} label={`${t('edit')}: ${t('hols')}`} onClick={() => { set({ drawer: false }); push({ k: 'holidays' }); }} /></div>
      {shared.length > 0 && <><div class="sech"><h2>{t('sharedCals')}</h2></div>{shared.map(row)}</>}
      <div class="sech"><h2>{t('series')}</h2><IconBtn n="plus" s={18} label={t('newSeries')} onClick={() => { set({ drawer: false }); newSeries(); }} /></div>
      <button type="button" class="row" onClick={() => { set({ drawer: false }); push({ k: 'series' }); }}><Icon n="repeat" /><span class="grow">{t('seriesAll')}</span></button>
      <button type="button" class="row flbtn" onClick={() => { set({ drawer: false }); push({ k: 'flight', occ: null }); }}><EvIcon n="plane" s={22} /><span class="grow">{t('flAdd')}</span></button>
      <button type="button" class="row setbtn" onClick={() => { set({ drawer: false }); push({ k: 'settings' }); }}><Icon n="sliders" /><span class="grow">{t('settings')}</span></button>
      <SyncLine />
    </div>
  );
}
function SyncLine() {
  const m = !CLOUD ? t('localMode') : !store.online ? t('offline') : store.syncState === 'error' ? t('syncErr') : '';
  return m ? <p class="syncline" role="status"><Icon n="cloud" s={18} />{m}</p> : null;
}

function Colors({ value, onPick, first }: { value: string; onPick: (c: string) => void; first?: string }) {
  const names = t('colors').split(',');
  return <fieldset class="colors"><legend>{t('color')}</legend>{[...(first ? [first] : []), ...COLORS].map((x) => { const n = names[COLORS.indexOf(x)] ?? t('standard'); return <button type="button" key={x} class={'c-' + x} aria-pressed={x === value} aria-label={n} title={n} onClick={() => onPick(x)}>{x === value && <Icon n="check" s={18} w={3} />}</button>; })}</fieldset>;
}
export function HolidayDialog() {
  const s = store.settings;
  return (
    <Dialog title={t('hols')} size="small" onClose={pop}>
      <Colors first="hol" value={s.holidayColor} onPick={(holidayColor) => void store.setSettings({ holidayColor })} />
      <HolidayState />
    </Dialog>
  );
}
const HolidayState = () => <><div class="fl">{t('germany')}<Select label={t('hols')} value={store.settings.state} items={[{ v: '', l: t('nationwide') }, ...Object.entries(STATES).map(([v, l]) => ({ v, l }))]} onPick={(state) => void store.setSettings({ state })} /></div><Switch on={store.settings.holidayFlag} label={t('holFlag')} sub={t('holFlagSub')} onChange={(holidayFlag) => void store.setSettings({ holidayFlag })} /></>;

export function CalendarDialog({ cal }: { cal: Calendar | null }) {
  const live = cal ? store.calendars.get(cal.id) ?? cal : null, own = !live || store.role(live) === 'owner', s = store.settings;
  const [c, setC] = useState(() => live ?? store.newCalendar('', COLORS[store.cals.length % COLORS.length])), [color, setColor] = useState(live ? store.color(live) : c.color);
  const [email, setEmail] = useState(''), [role, setRole] = useState<'viewer' | 'editor'>('viewer'), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [ask, setAsk] = useState(false);
  const roles = [{ v: 'viewer', l: t('viewer') }, { v: 'editor', l: t('editor') }];
  const members = store.members.filter((m) => m.calendar_id === c.id);
  const save = async (e: Event) => {
    e.preventDefault();
    if (!own) { await store.setSettings({ colors: { ...s.colors, [c.id]: color } }); pop(); return; }
    if (!c.name.trim()) return;
    pop();
    await run([{ table: 'calendars', after: { ...c, name: c.name.trim(), color } }], t('saved'));
  };
  const online = async (fn: () => PromiseLike<{ error: { message: string } | null }>) => {
    if (!navigator.onLine) { setMsg(t('needOnline')); return false; }
    setBusy(true); setMsg('');
    const { error } = await fn();
    setBusy(false);
    if (error) { setMsg(/user_not_found/.test(error.message) ? t('noUser') : /self/.test(error.message) ? t('shareSelf') : t('netErr')); return false; }
    await sync.run();
    return true;
  };
  const share = (mail: string, r: string) => online(async () => { await sync.run(); return supa.rpc('cal_share', { p_calendar: c.id, p_email: mail, p_role: r }); });
  return (
    <Dialog title={live ? (own ? t('editCal') : live.name) : t('newCal')} onClose={pop} head={<button type="submit" form="cal" class="prim">{t('save')}</button>}>
      <form id="cal" onSubmit={save}>
        {own ? <label class="fl">{t('name')}<input class="inp" required maxLength={200} value={c.name} onInput={(e) => setC({ ...c, name: e.currentTarget.value })} /></label> : <p class="sub">{t('ownerIs', live!.owner_email)} · {t(store.role(live!) === 'viewer' ? 'viewer' : 'editor')}</p>}
        <Colors value={color} onPick={setColor} />
        {own && <><h3>{t('remind')}</h3><p class="sub">{t('remTimed')}</p><Reminders allDay={false} value={c.reminders} onChange={(reminders) => setC({ ...c, reminders })} /><p class="sub">{t('remAll')}</p><Reminders allDay value={c.reminders_all_day} onChange={(reminders_all_day) => setC({ ...c, reminders_all_day })} /></>}
        {live && CLOUD && <Switch on={!s.muted.includes(c.id)} label={t('notifyMe')} onChange={() => void store.setSettings({ muted: flip(s.muted, c.id) })} />}
      </form>
      {live && own && <section><h3>{t('share')}</h3>
        {!CLOUD ? <p class="sub">{t('shareOff')}</p> : <>
          {members.map((m) => <div class="calrow" key={m.user_id}><span class="grow el">{m.email}</span><Select cls="inp short" label={m.email} disabled={busy} value={m.role} items={roles} onPick={(r) => void share(m.email, r)} /><IconBtn n="x" s={18} label={`${t('remove')}: ${m.email}`} onClick={() => void online(() => supa.from('cal_members').delete().eq('calendar_id', c.id).eq('user_id', m.user_id))} /></div>)}
          <form class="invite" onSubmit={async (e) => { e.preventDefault(); if (await share(email, role)) setEmail(''); }}><input class="inp grow" type="email" required aria-label={t('email')} placeholder={t('email')} value={email} onInput={(e) => setEmail(e.currentTarget.value)} /><Select cls="inp short" label={t('share')} value={role} items={roles} onPick={(r) => setRole(r as 'viewer')} /><button type="submit" class="prim" disabled={busy}>{t('invite')}</button></form>
          <p class="sub">{t('shareHint')}</p></>}
      </section>}
      {msg && <p class="err" role="alert">{msg}</p>}
      {live && !own && <button type="button" class="link danger" disabled={busy} onClick={async () => { if (await online(() => supa.from('cal_members').delete().eq('calendar_id', c.id).eq('user_id', store.user))) closeAll(); }}>{t('leave')}</button>}
      {live && own && store.cals.filter((x) => store.role(x) === 'owner').length > 1 && (ask
        ? <div class="confirm" role="alert"><p>{t('delCalQ', live.name)}</p><button type="button" class="link" onClick={() => setAsk(false)}>{t('cancel')}</button><button type="button" class="prim red" onClick={() => { closeAll(); void run([{ table: 'calendars', after: { ...live, deleted: true } }], t('deleted')); }}>{t('del')}</button></div>
        : <button type="button" class="link danger" onClick={() => setAsk(true)}><Icon n="trash" />{t('delCal')}</button>)}
    </Dialog>
  );
}

export function SetDialog({ set: g }: { set: CalSet | null }) {
  const [name, setName] = useState(g?.name ?? ''), [ids, setIds] = useState<string[]>(g?.cals ?? []), all = store.settings.sets;
  return (
    <Dialog title={g ? t('editSet') : t('newSet')} size="small" onClose={pop} head={<button type="submit" form="set" class="prim" disabled={!name.trim() || !ids.length}>{t('save')}</button>}>
      <form id="set" onSubmit={(e) => { e.preventDefault(); const n = { id: g?.id ?? uid(), name: name.trim(), cals: ids }; pop(); void store.setSettings({ sets: g ? all.map((x) => (x.id === g.id ? n : x)) : [...all, n] }); }}>
        <p class="sub">{t('setHint')}</p>
        <label class="fl">{t('name')}<input class="inp" required maxLength={60} value={name} onInput={(e) => setName(e.currentTarget.value)} /></label>
        {store.cals.map((c) => { const on = ids.includes(c.id); return <button type="button" role="checkbox" aria-checked={on} class="row" key={c.id} onClick={() => setIds(flip(ids, c.id))}><i class={`box c-${store.color(c)}${on ? ' on' : ''}`}>{on && <Icon n="check" s={14} w={3.4} />}</i><span class="grow el">{c.name}</span></button>; })}
        {g && <button type="button" class="link danger" onClick={() => { pop(); void store.setSettings({ sets: all.filter((x) => x.id !== g.id) }); }}><Icon n="trash" />{t('del')}</button>}
      </form>
    </Dialog>
  );
}

export function SettingsDialog() {
  const s = store.settings, [ps, setPs] = useState<PushState | null>(null), [msg, setMsg] = useState(''), [ask, setAsk] = useState(false), edit = store.cals.filter((c) => store.canEdit(c.id));
  useEffect(() => { void pushState().then(setPs); }, []);
  const doImport = async (files: File[]) => {
    if (!files.length) return;
    setMsg('');
    const sources = await readFiles(files).catch((e) => { console.warn('import', e); return []; });
    if (sources.length) push({ k: 'import', sources }); else setMsg(t('importNone'));
  };
  const doExport = () => {
    const l = document.createElement('a');
    l.href = URL.createObjectURL(new Blob([exportIcs([...store.events.values()], store.cals)], { type: 'text/calendar' }));
    l.download = `kalender-${new Date().toISOString().slice(0, 10)}.ics`;
    l.click();
    setTimeout(() => URL.revokeObjectURL(l.href), 60000);
  };
  const toggle = async () => {
    setMsg('');
    try { if (ps === 'on') await disablePush(); else if (!(await enablePush())) setMsg(t('notifServer')); } catch { setMsg(t('netErr')); }
    setPs(await pushState());
  };
  const out = async () => { if (store.dirty.size) await sync.run(); if (store.dirty.size && !ask) { setAsk(true); return; } closeAll(); await disablePush().catch(() => {}); await sync.signOut(); };
  return (
    <Dialog title={t('settings')} onClose={pop}>
      <div class="srow"><span>{t('lang')}</span><Segs label={t('lang')} items={[['de', 'Deutsch'], ['en', 'English']]} value={s.lang} onPick={(lang) => void store.setSettings({ lang }).then(refreshPush)} /></div>
      <div class="srow"><span>{t('look')}</span><Segs label={t('look')} items={[['classic', 'Classic'], ['glass', 'Glass']]} value={s.look} onPick={(look) => void store.setSettings({ look })} /></div>
      <div class="srow"><span>{t('dark')}</span><Segs label={t('dark')} items={[['auto', t('dAuto')], ['light', t('dOff')], ['dark', t('dOn')]]} value={s.theme} onPick={(theme) => void store.setSettings({ theme })} /></div>
      <div class="srow"><span>{t('monthDir')}</span><Segs label={t('monthDir')} items={[['y', t('dirY')], ['x', t('dirX')]]} value={s.monthScroll} onPick={(monthScroll) => void store.setSettings({ monthScroll })} /></div>
      <div class="srow"><span>{t('defCal')}<small class="sub">{t('defCalHint')}</small></span><Select cls="inp short" label={t('defCal')} value={edit.some((c) => c.id === s.defCal) ? s.defCal : ''} items={[{ v: '', l: t('defCalLast') }, ...edit.map((c) => ({ v: c.id, l: c.name, c: store.color(c) }))]} onPick={(defCal) => void store.setSettings({ defCal })} /></div>
      <Switch on={s.holidays} label={t('hols')} sub={t('germany')} onChange={(holidays) => void store.setSettings({ holidays })} />
      {s.holidays && <HolidayState />}
      <ZoneSettings />
      <SaugerSettings />
      <h3>{t('notif')}</h3>
      {(ps === 'on' || ps === 'off') ? <div class="srow"><span>{ps === 'on' ? t('notifOn') : t('remind')}</span><button type="button" class={ps === 'on' ? 'link' : 'prim'} onClick={toggle}>{ps === 'on' ? t('notifDisable') : t('notifOff')}</button></div>
        : ps && <p class="sub">{t(({ denied: 'notifDenied', install: 'notifIos', unsupported: 'notifNo', local: 'notifLocal' } as const)[ps])}</p>}
      <p class="sub">{t('remTimed')}</p><Reminders allDay={false} value={s.remind} onChange={(remind) => void store.setReminders({ remind })} />
      <p class="sub">{t('remAll')}</p><Reminders allDay value={s.remindAll} onChange={(remindAll) => void store.setReminders({ remindAll })} />
      <p class="sub">{t('remHint')}</p>
      <h3>{t('impExp')}</h3>
      <label class="filebtn">{t('import')}<input type="file" multiple accept=".ics,.zip,text/calendar,application/zip" onChange={(e) => { const x = [...e.currentTarget.files ?? []]; e.currentTarget.value = ''; void doImport(x); }} /></label>
      <p class="sub">{t('impHow')}</p>
      <button type="button" class="filebtn" onClick={doExport}>{t('export')}</button>
      {msg && <p class="err" role="alert">{msg}</p>}
      {CLOUD && <><h3>{t('account')}</h3><div class="srow"><span class="el">{store.email}</span>{!ask && <button type="button" class="link" onClick={out}>{t('out')}</button>}</div>
        {ask && <div class="confirm" role="alert"><p>{t('outQ', store.dirty.size)}</p><button type="button" class="link" onClick={() => setAsk(false)}>{t('cancel')}</button><button type="button" class="prim red" onClick={out}>{t('out')}</button></div>}</>}
    </Dialog>
  );
}

/** One line per event; a series appears once, with its next date. */
export function search(q: string, cal: string): { up: Occ[]; past: Occ[] } {
  const words = fold(q).split(/\s+/).filter(Boolean), td = today(), all = store.occurrences(td - 5 * 365 * DAY, td + 2 * 365 * DAY, true);
  const hit = all.filter((o) => {
    if (cal && o.ev.calendar_id !== cal) return false;
    const c = store.calendars.get(o.ev.calendar_id), hay = fold(`${o.ev.title} ${o.ev.location} ${o.ev.notes} ${o.ev.video_url} ${o.ev.links.map((l) => `${l.title} ${l.url}`).join(' ')} ${c?.name} ${store.files(o.ev).map((a) => a.file_name).join(' ')} ${f(o.start, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`);
    return words.every((w) => hay.includes(w));
  });
  const once = (l: Occ[], seen: Set<string>) => l.filter((o) => { const k = o.masterId ?? o.ev.id; if (seen.has(k)) return false; seen.add(k); return true; });
  const seen = new Set<string>(), up = once(hit.filter((o) => o.end > td), seen);
  return { up, past: words.length ? once(hit.filter((o) => o.end <= td).reverse(), seen) : [] };
}
export function SearchDialog() {
  const [q, setQ] = useState(''), [cal, setCal] = useState(''), r = useMemo(() => search(q, cal), [q, cal, store.version]), n = r.up.length + r.past.length;
  const row = (o: Occ) => (
    <button type="button" class="hit" key={o.key} onClick={() => { set({ date: dayOf(o.start) }); push({ k: 'details', occ: o }); }}>
      <span class="hd"><b>{new Date(o.start).getUTCDate()}</b><small>{f(o.start, { month: 'short', year: '2-digit' })}</small></span><i class={'bar ' + colorOf(o)} /><span class="grow el">{iconOf(o.ev) && <EvIcon n={iconOf(o.ev)!} s={16} />}{o.ev.title || t('untitled')}<small>{f(o.start, { weekday: 'short' })} {o.allDay ? t('allDay') : `${fTime(o.start)} – ${fTime(o.end)}`}{o.ev.location ? ` · ${o.ev.location}` : ''}</small></span>{o.masterId && <Icon n="repeat" s={16} />}
    </button>
  );
  return (
    <Dialog title={t('search')} size="full" onClose={pop}>
      <div class="sbar"><Icon n="search" s={20} /><input class="inp" type="search" autofocus aria-label={t('search')} placeholder={t('searchPh')} value={q} onInput={(e) => setQ(e.currentTarget.value)} /></div>
      <div class="chips"><button type="button" class="tag" aria-pressed={!cal} onClick={() => setCal('')}>{t('allCals')}</button>{store.cals.map((c) => <button type="button" class="tag" key={c.id} aria-pressed={cal === c.id} onClick={() => setCal(c.id)}>{c.name}</button>)}</div>
      <p class="sub" role="status">{q ? (n ? `${n} ${t('results')}` : t('noRes')) : t('upcoming')}</p>
      {r.up.slice(0, q ? 100 : 15).map(row)}
      {r.past.length > 0 && <hr />}
      {r.past.slice(0, 100).map(row)}
    </Dialog>
  );
}
const FREQ = [['DAILY', 'rDaily'], ['WEEKLY', 'rWeekly'], ['MONTHLY', 'rMonthly'], ['YEARLY', 'rYearly'], ['', 'rCustom']] as const;
/** Every recurring event once, by how often it repeats, with its next date. */
export function SeriesDialog() {
  const { now: on, ended } = useMemo(allSeries, [store.version, today()]);
  const row = ({ e, o }: Series, over = false) => {
    const c = store.calendars.get(e.calendar_id);
    return (
      <button type="button" class="hit" key={e.id} onClick={() => { set({ date: dayOf(o.start) }); push({ k: 'details', occ: o }); }}>
        <span class="hd"><b>{new Date(o.start).getUTCDate()}</b><small>{f(o.start, over ? { month: 'short', year: '2-digit' } : { month: 'short' })}</small></span><i class={'bar ' + colorOf(o)} />
        <span class="grow el">{iconOf(e) && <EvIcon n={iconOf(e)!} s={16} />}{e.title || t('untitled')}<small>{describe(e.rrule!)} · {o.allDay ? t('allDay') : `${fTime(o.start)} – ${fTime(o.end)}`}</small><small>{c?.name}{over ? '' : ` · ${countText(o)}`}</small></span>
      </button>
    );
  };
  return (
    <Dialog title={t('series')} onClose={pop} head={<button type="button" class="prim" onClick={newSeries}>{t('newShort')}</button>}>
      {on.length + ended.length === 0 && <p class="sub">{t('seriesNone')}</p>}
      {FREQ.map(([k, l]) => { const list = on.filter((x) => freqOf(x.e) === k); return list.length > 0 && <section class="sers" key={k} aria-label={t(l)}><h3>{t(l)}</h3>{list.map((x) => row(x))}</section>; })}
      {ended.length > 0 && <details class="sers"><summary>{t('seriesOver', ended.length)}</summary>{ended.map((x) => row(x, true))}</details>}
    </Dialog>
  );
}
export { ui, snack };
