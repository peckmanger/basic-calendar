import type { Link } from '../../supabase/functions/_shared/preview.ts';
import { CLOUD } from './config.ts';
import { supa } from './sync.ts';
import { readCall } from './video.ts';
export type { Link } from '../../supabase/functions/_shared/preview.ts';

export const LINKS_MAX = 10;
/** A link as typed or pasted, without its preview yet. */
export function makeLink(s: string): Link | null { const c = readCall(s); return c && c.url.length <= 2000 ? { url: c.url, title: '', text: '', image: '', icon: '' } : null; }
/** The server reads the page. Without a server the link shows its address and the logo of the site. */
export async function fetchPreview(l: Link): Promise<Link | null> {
  if (!CLOUD || !navigator.onLine) return null;
  const { data, error } = await supa.functions.invoke('cal-preview', { body: { url: l.url } });
  const s = (x: unknown, n: number) => (typeof x === 'string' ? x.slice(0, n) : '');
  return error || !data ? null : { url: l.url, title: s(data.title, 200), text: s(data.text, 300), image: s(data.image, 1000), icon: s(data.icon, 1000) };
}
/** Readable words from the address: "rezepte/kaese-spaetzle.html" becomes "Kaese spaetzle". */
export function nameFromUrl(url: string): string {
  const u = new URL(url), host = u.hostname.replace(/^www\./, '');
  let p = u.pathname.split('/').filter((x) => /[a-z]{3}/i.test(x)).pop() ?? '';
  try { p = decodeURIComponent(p); } catch { /* as it is */ }
  p = p.replace(/\.\w{2,5}$/, '').replace(/[-_+]+/g, ' ').trim();
  return p && !/\d{5}|[a-z]\d[a-z]\d/i.test(p) && p.length < 80 ? p[0].toUpperCase() + p.slice(1) : host;
}
