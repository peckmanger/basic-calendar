import { useState } from 'preact/hooks';
import { clashes, countdowns, countText, daysTo, type Send, shareIcs, shareText } from '../lib/glance.ts';
import { f, fTime, t } from '../lib/i18n.ts';
import { iconOf } from '../lib/icons.ts';
import type { Occ } from '../lib/types.ts';
import { Dialog, EvIcon, Icon, Segs, Switch } from './bits.tsx';
import { colorOf, pop, push, set, snack } from './state.ts';

const show = (o: Occ) => { set({ drawer: false }); push({ k: 'details', occ: o }); };
const Sign = ({ o }: { o: Occ }) => <i class="cdi">{iconOf(o.ev) ? <EvIcon n={iconOf(o.ev)!} s={18} /> : <Icon n="hour" s={17} />}</i>;

/** The next countdowns, at the top of the sidebar. */
export function Countdowns() {
  const l = countdowns();
  if (!l.length) return null;
  return <div class="cds" role="group" aria-label={t('countdown')}>{l.slice(0, 4).map((o) => {
    const d = daysTo(o), many = d > 1;
    return <button type="button" key={o.key} class={'cd ' + colorOf(o)} aria-label={`${o.ev.title || t('untitled')}, ${countText(o)}`} onClick={() => show(o)}>
      <Sign o={o} /><span class="grow"><b>{o.ev.title || t('untitled')}</b><small>{f(o.start, { weekday: 'short', day: 'numeric', month: 'short' })}</small></span>
      <span class={'cdn' + (many ? '' : ' w')}>{many ? <><b>{d}</b><small>{t('cdDays')}</small></> : <b>{countText(o)}</b>}</span>
    </button>;
  })}</div>;
}
/** On phones: one line above the month. */
export function CountStrip() {
  const l = countdowns();
  if (!l.length) return null;
  return <div class="cdstrip" role="group" aria-label={t('countdown')}>{l.slice(0, 8).map((o) => <button type="button" key={o.key} class={colorOf(o)} onClick={() => show(o)}><Sign o={o} /><b>{o.ev.title || t('untitled')}</b><span>{countText(o)}</span></button>)}</div>;
}

/** Says quietly that something else is on at that time. */
export function Clash({ x, self }: { x: Parameters<typeof clashes>[0]; self?: Occ | null }) {
  const l = clashes(x, self);
  if (!l.length) return null;
  const o = l[0], name = `${o.ev.title || t('untitled')}, ${fTime(o.start)} – ${fTime(o.end)}`;
  return <p class="clash" role="status"><Icon n="clock" s={15} /><span>{l.length > 1 ? t('clashMore', name, l.length - 1) : t('clash', name)}</span></p>;
}

/** Shows exactly what will be sent before anything leaves the calendar. */
export function ShareDialog({ occ }: { occ: Occ }) {
  const e = occ.ev, [w, setW] = useState<Send>({ series: false, place: true, notes: false, video: true, links: true }), up = (p: Partial<Send>) => setW({ ...w, ...p });
  const text = shareText(occ, w), name = `${(e.title || t('untitled')).replace(/[\\/:*?"<>|\n]+/g, ' ').trim().slice(0, 60) || 'Event'}.ics`;
  const file = () => new File([shareIcs(occ, w)], name, { type: 'text/calendar' });
  const save = () => { const l = document.createElement('a'); l.href = URL.createObjectURL(file()); l.download = name; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 60000); snack(t('fileSaved')); };
  const copy = () => navigator.clipboard.writeText(text).then(() => snack(t('textCopied')), () => snack(t('copyFail')));
  const send = async () => {
    const x = { files: [file()], title: e.title, text };
    // Some browsers don't pass on calendar files. They share the text, and the file can be saved.
    const tries = navigator.canShare?.(x) ? [x, { title: e.title, text }] : [{ title: e.title, text }];
    for (const d of tries) try { await navigator.share(d); pop(); return; } catch (err) { if ((err as Error).name === 'AbortError') return; }
    void copy();
  };
  const withFile = 'share' in navigator && !!navigator.canShare?.({ files: [new File(['x'], 'x.ics', { type: 'text/calendar' })] });
  const opts: [keyof Send, string, boolean][] = [['place', t('loc'), !!e.location], ['video', t('video'), !!e.video_url], ['links', t('linksT'), e.links.length > 0], ['notes', t('notes'), !!e.notes.trim()]];
  return (
    <Dialog title={t('sendEv')} size="small" onClose={pop} down={{ run: pop, hint: t('pullClose') }}>
      {occ.masterId && <Segs label={t('sendEv')} value={w.series ? 'all' : 'one'} items={[['one', t('sendOne')], ['all', t('sendAll')]]} onPick={(v) => up({ series: v === 'all' })} />}
      <h3>{t('sendGet')}</h3>
      <p class={'sendbox pre ' + colorOf(occ)}>{text}</p>
      {opts.some((o) => o[2]) && <div>{opts.filter((o) => o[2]).map(([k, l]) => <Switch key={k} on={w[k]} label={l} onChange={(v) => up({ [k]: v })} />)}</div>}
      <p class="sub hint">{t('sendFile')} {t('sendNot')}</p>
      {'share' in navigator && <button type="button" class="prim big" onClick={() => void send()}><Icon n="share" s={19} />{t('share')}</button>}
      <div class="sendalt"><button type="button" class="link" onClick={copy}><Icon n="copy" />{t('sendText')}</button>{!withFile && <button type="button" class="link" onClick={save}><Icon n="cal" />{t('sendSave')}</button>}</div>
    </Dialog>
  );
}
export const clashOf = (o: Occ) => ({ start: o.start, end: o.end, allDay: o.allDay, cal: o.ev.calendar_id, title: o.ev.title });
