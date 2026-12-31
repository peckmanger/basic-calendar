import type { Settings } from './types.ts';

const KEY = 'basic-calendar:theme', sys = matchMedia('(prefers-color-scheme: dark)');
let now: Settings['theme'] = 'auto';
const paint = () => {
  const dark = now === 'dark' || (now === 'auto' && sys.matches), r = document.documentElement;
  r.dataset.theme = now;
  r.toggleAttribute('data-dark', dark);
  for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name=theme-color]')) m.content = dark ? '#17181b' : '#ffffff';
};
export function applyTheme(t: Settings['theme']) { now = t; localStorage.setItem(KEY, t); paint(); }
/** Used before the settings are read, so that a dark app does not start with a white flash. */
export function startTheme() { const t = localStorage.getItem(KEY); now = t === 'light' || t === 'dark' ? t : 'auto'; paint(); sys.addEventListener('change', paint); }
