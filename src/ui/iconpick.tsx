// Choosing an icon for an event. Nothing is set without the person: the title only leads to an offer.
import { useRef, useState } from 'preact/hooks';
import { getLang, t } from '../lib/i18n.ts';
import { findIcons, GROUPS, ICONS, NO_ICON, suggestIcons } from '../lib/icons.ts';
import { EvIcon, Icon } from './bits.tsx';
import { Pop } from './menu.tsx';

const nameOf = (k: string) => ICONS[k][getLang() === 'de' ? 1 : 2].split(',')[0];
/** `own` is the icon the event has without a choice, as flights do. */
export function IconField({ value, own, title, cls, onPick }: { value: string; own: string; title: string; cls: string; onPick: (v: string) => void }) {
  const btn = useRef<HTMLButtonElement>(null), [open, setOpen] = useState(false), [q, setQ] = useState('');
  const cur = ICONS[value || own] ? value || own : '', hits = q.trim() ? findIcons(q) : null, offer = cur || value ? [] : suggestIcons(title);
  const pick = (k: string) => { setOpen(false); setQ(''); onPick(k === own || (k === NO_ICON && !own) ? '' : k); };
  const grid = (l: string[]) => <div class="icgrid">{l.map((k) => <button type="button" key={k} aria-pressed={k === cur} aria-label={nameOf(k)} title={nameOf(k)} onClick={() => pick(k)}><EvIcon n={k} s={24} w={1.9} /></button>)}</div>;
  return (
    <div class={'icrow ' + cls}>
      <button ref={btn} type="button" class="pick inp" aria-haspopup="dialog" aria-expanded={open} aria-label={`${t('icon')}: ${cur ? nameOf(cur) : t('icNone')}`} onClick={() => setOpen(!open)}>{cur ? <><i class="sq"><EvIcon n={cur} s={15} w={2.2} /></i><span class="grow el">{nameOf(cur)}</span></> : <span class="grow el">{t('icAdd')}</span>}<Icon n="down" s={18} /></button>
      {offer.length > 0 && <div class="offer" role="group" aria-label={t('icOffer')}>{offer.map((k) => <button type="button" key={k} aria-label={`${t('icon')}: ${nameOf(k)}`} title={nameOf(k)} onClick={() => pick(k)}><EvIcon n={k} s={21} w={1.9} /></button>)}</div>}
      {open && <Pop anchor={btn} onClose={() => setOpen(false)} cls="icons"><div class="icbox" role="dialog" aria-label={t('icon')}>
        <div class="ictop"><input class="inp grow" type="search" aria-label={t('icFind')} placeholder={t('icFind')} value={q} onInput={(e) => setQ(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (hits?.length) pick(hits[0]); } }} />{cur && <button type="button" class="link" onClick={() => pick(NO_ICON)}>{t('icNone')}</button>}</div>
        <div class="iclist">{hits ? (hits.length ? grid(hits) : <p class="sub">{t('icMiss')}</p>) : GROUPS.map((g) => <section key={g.en}><h4>{g[getLang()]}</h4>{grid(Object.keys(g.icons))}</section>)}</div>
      </div></Pop>}
    </div>
  );
}
