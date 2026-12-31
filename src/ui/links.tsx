// Video call and links of an event: fields for the editor, cards for reading.
import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../lib/i18n.ts';
import { fetchPreview, type Link, LINKS_MAX, makeLink, nameFromUrl } from '../lib/links.ts';
import { type Call, findCall, readCall } from '../lib/video.ts';
import { Icon, IconBtn } from './bits.tsx';
import { snack } from './state.ts';

export async function copyText(s: string) {
  try { await navigator.clipboard.writeText(s); snack(t('linkCopied')); } catch { snack(t('copyFail')); }
}
const callName = (c: Call) => c.service || t('video');
export function CallCard({ url }: { url: string }) {
  const c = readCall(url);
  if (!c) return null;
  return <div class="call"><i class="cicon"><Icon n="video" /></i><span class="grow el"><b>{callName(c)}</b><small class="el">{c.id ? `${c.service === 'Zoom' ? 'Meeting-ID' : 'Code'} ${c.id}` : c.host}</small></span>
    <span class="cbtns"><button type="button" class="outl" onClick={() => void copyText(c.url)}><Icon n="copy" s={18} />{t('copy')}</button><a class="prim" href={c.url} target="_blank" rel="noopener noreferrer">{t('join')}</a></span></div>;
}
export function CallField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [txt, setTxt] = useState(value), c = readCall(value), bad = !!txt.trim() && !readCall(txt);
  const take = (s: string) => { const x = findCall(s); setTxt(x ? x.url : s); onChange(x?.url ?? ''); };
  if (value && c && txt === value) return <div class="call edit"><i class="cicon"><Icon n="video" /></i><span class="grow el"><b>{callName(c)}</b><small class="el">{c.id || c.host}</small></span><IconBtn n="copy" s={20} label={t('copyLink')} onClick={() => void copyText(c.url)} /><IconBtn n="x" s={20} label={`${t('remove')}: ${t('video')}`} onClick={() => { setTxt(''); onChange(''); }} /></div>;
  // What was typed counts at once, so that saving straight away keeps it; the card appears on leaving the field.
  return <><input class="inp" type="text" inputMode="url" autocomplete="off" autocapitalize="off" spellcheck={false} maxLength={2000} aria-label={t('video')} aria-invalid={bad} placeholder={t('videoPh')} value={txt} onInput={(e) => { const s = e.currentTarget.value; setTxt(s + ''); const x = findCall(s); onChange(x && x.url !== s ? x.url : x ? s : ''); }}
    onPaste={(e) => { const s = e.clipboardData?.getData('text') ?? ''; if (findCall(s)) { e.preventDefault(); take(s); } }} onBlur={() => { if (txt.trim()) take(txt); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); take(txt); } }} />{bad && <p class="sub note">{t('badLink')}</p>}</>;
}

/** The logo of a site: the one it names, then the usual places, then its first letter. */
function SiteIcon({ l }: { l: Link }) {
  const u = new URL(l.url), list = [...new Set([l.icon, `${u.origin}/apple-touch-icon.png`, `${u.origin}/favicon.ico`])].filter((x) => x.startsWith('https://')), [n, setN] = useState(0);
  return list[n] ? <img class="sicon" src={list[n]} alt="" width={40} height={40} loading="lazy" referrerpolicy="no-referrer" onError={() => setN(n + 1)} onLoad={(e) => { if (e.currentTarget.naturalWidth < 8) setN(n + 1); }} /> : <i class="sicon letter">{u.hostname.replace(/^www\./, '')[0].toUpperCase()}</i>;
}
function LinkCard({ l, end }: { l: Link; end?: JSX.Element }) {
  const [noPic, setNoPic] = useState(false), c = readCall(l.url);
  // Links can come from other people through a shared calendar, so only web addresses are ever opened.
  if (!c) return null;
  const pic = l.image.startsWith('https://') && !noPic;
  return (
    <div class="lcard">
      <a href={c.url} target="_blank" rel="noopener noreferrer">
        {pic && <img class="lpic" src={l.image} alt="" loading="lazy" referrerpolicy="no-referrer" onError={() => setNoPic(true)} />}
        <span class="lrow"><SiteIcon key={l.icon} l={{ ...l, url: c.url }} /><span class="grow"><b>{l.title || nameFromUrl(c.url)}</b>{l.text && <small class="ltext">{l.text}</small>}<small class="lhost">{c.host}</small></span></span>
      </a>{end}
    </div>
  );
}
export function LinkCards({ links }: { links: Link[] }) {
  return <>{links.map((l) => <LinkCard key={l.url} l={l} end={<IconBtn n="copy" s={18} label={`${t('copyLink')}: ${l.url}`} onClick={() => void copyText(l.url)} />} />)}</>;
}
export function LinksField({ value, onChange, onText }: { value: Link[]; onChange: (f: (v: Link[]) => Link[]) => void; onText: (s: string) => void }) {
  const [txt, setTxt] = useState(''), asked = useRef(new Set<string>());
  const add = (s: string) => {
    const l = (s.match(/https?:\/\/[^\s<>"']+/gi) ?? [s]).map((x) => makeLink(x.replace(/[).,;\]]+$/, ''))).filter((x) => x !== null);
    if (!l.length) return false;
    setTxt(''); onText('');
    onChange((v) => [...v, ...l.filter((x, i) => !v.some((y) => y.url === x.url) && l.findIndex((y) => y.url === x.url) === i)].slice(0, LINKS_MAX));
    return true;
  };
  useEffect(() => {
    for (const l of value) if (!l.title && !l.icon && !asked.current.has(l.url)) {
      asked.current.add(l.url);
      void fetchPreview(l).then((p) => p && onChange((v) => v.map((x) => (x.url === p.url ? p : x)))).catch(() => { /* stays a plain link */ });
    }
  }, [value]);
  return (
    <>
      {value.map((l) => <LinkCard key={l.url} l={l} end={<IconBtn n="x" s={18} label={`${t('remove')}: ${l.url}`} onClick={() => onChange((v) => v.filter((x) => x.url !== l.url))} />} />)}
      {value.length < LINKS_MAX && <input class="inp" type="text" inputMode="url" autocomplete="off" autocapitalize="off" spellcheck={false} maxLength={2000} aria-label={t('link')} placeholder={t('linkPh')} value={txt} onInput={(e) => { setTxt(e.currentTarget.value); onText(e.currentTarget.value); }} onPaste={(e) => { const s = e.clipboardData?.getData('text') ?? ''; if (!txt && add(s)) e.preventDefault(); }} onBlur={() => add(txt)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(txt); } }} />}
      {txt.trim() && !makeLink(txt) && txt.includes(' ') && <p class="sub note">{t('badLink')}</p>}
    </>
  );
}
