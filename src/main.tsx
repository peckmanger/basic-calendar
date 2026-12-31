import '@fontsource-variable/roboto';
import './style.css';
import { render } from 'preact';
import { t } from './lib/i18n.ts';
import { refreshPush } from './lib/push.ts';
import { store } from './lib/store.ts';
import { sync } from './lib/sync.ts';
import { startTheme } from './lib/theme.ts';
import { App } from './ui/app.tsx';
import { openFromLink, snack } from './ui/state.ts';

startTheme();
render(<App />, document.getElementById('app')!);
sync.notify = (m) => snack(m);
await store.open();
await sync.start();
const q = new URLSearchParams(location.search);
if (q.has('date')) { openFromLink(q.get('event'), q.get('date')); history.replaceState(null, '', location.pathname); }
void navigator.storage?.persist?.();
if (sync.step === 'in') void refreshPush();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('message', (e) => openFromLink(e.data?.open, e.data?.date));
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) snack(t('update'), undefined, { label: t('reload'), run: () => location.reload() }); });
  const reg = await navigator.serviceWorker.register('./sw.js');
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void reg.update().catch(() => {}); });
}
