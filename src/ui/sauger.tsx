import { useState } from 'preact/hooks';
import { f, t } from '../lib/i18n.ts';
import { connectSauger, disconnectSauger, SaugerError, saugerLink } from '../lib/sauger.ts';
import { store } from '../lib/store.ts';
import { zone } from '../lib/util.ts';
import { utcToWall } from '../../supabase/functions/_shared/recurrence.ts';
import { Dialog, EvIcon } from './bits.tsx';
import { closeAll, pop, push, snack } from './state.ts';

const last = (at: string) => f(utcToWall(Date.parse(at), zone()), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

/** The line in the settings. */
export function SaugerSettings() {
  const s = saugerLink();
  return <><h3>{t('sgH')}</h3><div class="srow"><span class="grow">{s ? t('sgLast', s.name, last(s.at)) : t('sgOff')}</span><button type="button" class={s ? 'link' : 'prim'} onClick={() => push({ k: 'sauger' })}>{t(s ? 'edit' : 'sgSetup')}</button></div></>;
}

export function SaugerDialog() {
  const on = saugerLink(), old = store.settings.sauger;
  const [url, setUrl] = useState(old?.url ?? ''), [name, setName] = useState(old?.name ?? ''), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const go = async (e: Event) => {
    e.preventDefault();
    if (busy) return;
    if (!navigator.onLine) { setMsg(t('needOnline')); return; }
    setBusy(true); setMsg('');
    try {
      const n = await connectSauger(url, name), who = saugerLink()!.name;
      closeAll();
      snack(n > 1 ? t('sgGot', n, who) : t(n ? 'sgGot1' : 'sgGot0', who));
    } catch (x) {
      console.warn('sauger', x);
      const w = x instanceof SaugerError ? x : new SaugerError('net');
      setMsg(w.why === 'name' ? (w.names.length ? t('sgNo', name.trim(), w.names.join(', ')) : t('sgNo0')) : t(w.why === 'address' ? 'sgAddr' : 'sgFail'));
      setBusy(false);
    }
  };
  return (
    <Dialog title={t('sgH')} size="small" onClose={pop} head={<span class="sub"><EvIcon n="edelweiss" s={28} w={1.7} /></span>}>
      <form id="sauger" onSubmit={go}>
        <p class="sub">{t('sgSub')}</p>
        <label class="fl">{t('sgUrl')}<input class="inp" type="text" inputMode="url" autocapitalize="off" autocorrect="off" spellcheck={false} required maxLength={300} placeholder="https://" value={url} onInput={(e) => setUrl(e.currentTarget.value)} /></label>
        <label class="fl">{t('sgName')}<input class="inp" type="text" required maxLength={40} autocomplete="off" placeholder={t('sgNamePh')} value={name} onInput={(e) => setName(e.currentTarget.value)} /></label>
        {msg && <p class="err" role="alert">{msg}</p>}
        <button type="submit" class="prim" disabled={busy}>{t(busy ? 'sgBusy' : 'sgGo')}</button>
        <p class="sub">{t('sgOver')}</p>
        {on && <button type="button" class="link danger" disabled={busy} onClick={() => { pop(); void disconnectSauger(); snack(t('sgEnded')); }}>{t('sgEnd')}</button>}
      </form>
    </Dialog>
  );
}
