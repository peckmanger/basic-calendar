import { b64, unb64 } from '../../supabase/functions/_shared/webpush.ts';
import { CLOUD } from './config.ts';
import { getLang } from './i18n.ts';
import { supa } from './sync.ts';

export type PushState = 'on' | 'off' | 'denied' | 'install' | 'unsupported' | 'local';
export const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const ios = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export async function pushState(): Promise<PushState> {
  if (!CLOUD) return 'local';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return ios() && !standalone() ? 'install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ? 'on' : 'off';
}
/** Returns false when the server part is not set up yet. */
export async function enablePush(): Promise<boolean> {
  // The permission question must come first, straight from the tap, or Safari refuses it.
  if ((await Notification.requestPermission()) !== 'granted') return true;
  const { data: key, error } = await supa.rpc('cal_push_key');
  if (error || !key) return false;
  const reg = await navigator.serviceWorker.ready;
  const old = await reg.pushManager.getSubscription();
  if (old && b64(old.options.applicationServerKey!) !== key) await old.unsubscribe();
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64(key) });
  await savePush(sub);
  return true;
}
async function savePush(sub: PushSubscription) {
  const { error } = await supa.rpc('cal_save_push', { p_endpoint: sub.endpoint, p_p256dh: b64(sub.getKey('p256dh')!), p_auth: b64(sub.getKey('auth')!), p_lang: getLang() });
  if (error) { await sub.unsubscribe(); throw error; }
}
/** Browsers replace subscriptions now and then, and the language can change. */
export async function refreshPush() {
  if (!CLOUD || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (sub) await savePush(sub).catch(() => {});
}
export async function disablePush() {
  const sub = await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription();
  if (!sub) return;
  await supa.from('cal_push_subs').delete().eq('endpoint', sub.endpoint);
  await sub.unsubscribe();
}
