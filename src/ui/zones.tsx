// Time zones: switching between them, and choosing the standard one and the others.
import { useEffect, useState } from 'preact/hooks';
import { utcToWall, wallToUtc } from '../../supabase/functions/_shared/recurrence.ts';
import { f, fDay, fTime, t } from '../lib/i18n.ts';
import { store } from '../lib/store.ts';
import type { Occ } from '../lib/types.ts';
import { DAY, dayOf, fold, fromYmd, now, ymd, zone } from '../lib/util.ts';
import { diffText, searchZones, zoneName } from '../lib/zones.ts';
import { Dialog, Icon, IconBtn, Switch } from './bits.tsx';
import { DateField } from './menu.tsx';
import { pop, push } from './state.ts';

export const away = () => zone() !== store.home;
/** Every zone to switch between, the standard one first. */
const list = () => [...new Set([store.home, ...store.settings.tzMore, zone()])];
const clock = (tz: string) => fTime(utcToWall(Date.now(), tz));
const line = (tz: string) => [clock(tz), diffText(tz, store.home)].filter(Boolean).join(' · ');

export function useZone(tz: string) {
  const s = store.settings, home = store.home;
  // The standard zone is written down at the first switch: a phone that travels would otherwise change it by itself.
  return store.setSettings(tz === home ? { tzNow: '', tzUntil: '' } : { tzHome: home, tzNow: tz, tzUntil: '', tzMore: s.tzMore.includes(tz) ? s.tzMore : [...s.tzMore, tz] });
}
const addZone = () => push({ k: 'zonepick', title: t('zAdd'), pick: (tz) => { const s = store.settings; if (tz !== store.home && !s.tzMore.includes(tz)) void store.setSettings({ tzHome: store.home, tzMore: [...s.tzMore, tz] }); } });

/** In the header, once there is more than one zone. */
/** Only people who use more than one time zone see the button. */
export const zoneShown = () => store.settings.tzMore.length > 0 || away();
export function ZoneButton({ wide }: { wide: boolean }) {
  if (!zoneShown()) return null;
  const lab = `${t('zone')}: ${zoneName(zone())}`, go = () => push({ k: 'zones' });
  return wide ? <button type="button" class={'zbtn' + (away() ? ' away' : '')} aria-label={lab} title={lab} onClick={go}><Icon n="globe" s={18} />{zoneName(zone())}</button> : <IconBtn n="globe" s={24} cls={away() ? 'away' : ''} label={lab} onClick={go} />;
}
/** Says on every view that times are not in the standard zone. */
export function ZoneBar() {
  if (!away()) return null;
  const u = store.settings.tzUntil;
  return <button type="button" class="zbar" onClick={() => push({ k: 'zones' })}><Icon n="globe" s={16} /><span class="grow el">{t('zBar', zoneName(zone()))}{diffText(zone(), store.home) && ` (${diffText(zone(), store.home)})`}{u && ` · ${t('zBack', f(fromYmd(u), { day: 'numeric', month: 'short' }))}`}</span></button>;
}
function useClock() { const [, set] = useState(0); useEffect(() => { const i = setInterval(() => set((x) => x + 1), 10000); return () => clearInterval(i); }, []); }

export function ZoneDialog() {
  useClock();
  const s = store.settings, cur = zone(), tomorrow = dayOf(now()) + DAY;
  return (
    <Dialog title={t('zone')} size="small" onClose={pop}>
      <div role="radiogroup" aria-label={t('zone')}>{list().map((tz) => <button type="button" role="radio" aria-checked={tz === cur} class="row zrow" key={tz} onClick={() => { void useZone(tz); if (tz === store.home) pop(); }}><i class="radio" /><span class="grow">{zoneName(tz)}{tz === store.home && <small>{t('zHome')}</small>}</span><span class="sub">{line(tz)}</span></button>)}</div>
      {away() && <div class="zback"><Switch on={!!s.tzUntil} label={t('zAuto', zoneName(store.home))} sub={t('zAutoSub')} onChange={(on) => void store.setSettings({ tzUntil: on ? ymd(dayOf(now()) + 7 * DAY) : '' })} />
        {s.tzUntil && <div class="line"><span>{t('zFrom')}</span><DateField label={t('zFrom')} value={fromYmd(s.tzUntil)} min={tomorrow} onPick={(d) => void store.setSettings({ tzUntil: ymd(d) })} /></div>}</div>}
      <button type="button" class="link" onClick={addZone}><Icon n="plus" s={20} />{t('zAdd')}</button>
    </Dialog>
  );
}
export function ZoneSettings() {
  const s = store.settings;
  return (
    <>
      <h3>{t('zones')}</h3>
      <div class="srow"><span>{t('zHome')}</span><button type="button" class="pick inp short" aria-label={`${t('zHome')}: ${zoneName(store.home)}`} onClick={() => push({ k: 'zonepick', title: t('zHome'), pick: (tz) => void store.setSettings({ tzHome: tz, tzMore: s.tzMore.filter((x) => x !== tz), ...(s.tzNow === tz ? { tzNow: '', tzUntil: '' } : {}) }) })}><span class="grow el">{zoneName(store.home)}</span><Icon n="down" s={18} /></button></div>
      {s.tzMore.map((tz) => <div class="calrow" key={tz}><span class="grow">{zoneName(tz)} <span class="sub">{line(tz)}</span></span><IconBtn n="x" s={18} label={`${t('remove')}: ${zoneName(tz)}`} onClick={() => void store.setSettings({ tzMore: s.tzMore.filter((x) => x !== tz), ...(s.tzNow === tz ? { tzNow: '', tzUntil: '' } : {}) })} /></div>)}
      <button type="button" class="link" onClick={addZone}><Icon n="plus" s={20} />{t('zAdd')}</button>
    </>
  );
}
export function ZonePicker({ title, pick }: { title: string; pick: (tz: string) => void }) {
  const [q, setQ] = useState(''), l = searchZones(q);
  return (
    <Dialog title={title} size="small" onClose={pop}>
      <div class="sbar"><Icon n="search" s={20} /><input class="inp" type="search" autofocus aria-label={t('zSearch')} placeholder={t('zSearch')} value={q} onInput={(e) => setQ(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter' && q && l[0]) { e.preventDefault(); pop(); pick(l[0]); } }} /></div>
      <div class="zlist">{l.map((tz) => <button type="button" class="row" key={tz} onClick={() => { pop(); pick(tz); }}><span class="grow">{zoneName(tz)}{fold(zoneName(tz)) !== fold(tz.split('/').pop()!.replace(/_/g, ' ')) || tz.split('/').length > 2 ? <small>{tz.replace(/_/g, ' ')}</small> : null}</span><span class="sub">{line(tz)}</span></button>)}</div>
      {!l.length && <p class="sub">{t('zNone')}</p>}
    </Dialog>
  );
}

/** The same time in the standard zone, in the zone the event was made in and in the one in use, where those differ from the zone the times are given in. */
export function OtherTimes({ occ, start, end, from = zone() }: { occ?: Occ; start: number; end: number; from?: string }) {
  const utc = wallToUtc(start, from), out: string[] = [];
  for (const tz of new Set([store.home, occ?.ev.tz ?? store.home, zone()])) {
    if (tz === from || !diffText(tz, from, utc)) continue;
    const a = utcToWall(utc, tz), b = a + end - start;
    out.push(t('zIn', zoneName(tz), `${dayOf(a) === dayOf(start) ? '' : fDay(a) + ', '}${fTime(a)} – ${fTime(b)}`));
  }
  return out.length ? <>{out.map((x) => <span key={x} class="ztime">{x}</span>)}</> : null;
}
