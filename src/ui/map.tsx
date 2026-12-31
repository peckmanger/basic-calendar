import { useEffect, useState } from 'preact/hooks';
import { t } from '../lib/i18n.ts';
import type { MapArt } from '../lib/mapdata.ts';
import { locate, mapTarget, mapUrl } from '../lib/places.ts';

const W = 560, H = 160;
let ids = 0;
/** A small still map of the place in the app's own colours. Tapping it opens the maps app. Nothing is shown offline or for places without a position. */
export function MapPreview({ location, lat, lng, cls = '' }: { location: string; lat: number | null; lng: number | null; cls?: string }) {
  const [found, setFound] = useState<{ q: string; lat: number; lng: number } | null>(null), [art, setArt] = useState<{ k: string; a: MapArt } | null>(null), [id] = useState(() => 'mp' + ++ids);
  useEffect(() => {
    if (lat !== null || !location || !navigator.onLine) return;
    const c = new AbortController(), tm = setTimeout(() => { locate(location, c.signal).then((p) => p && !c.signal.aborted && setFound({ q: location, ...p })).catch(() => { /* no map then */ }); }, 900);
    return () => { clearTimeout(tm); c.abort(); };
  }, [location, lat]);
  const p = !location ? null : lat !== null && lng !== null ? { lat, lng } : found?.q === location ? found : null, key = p ? `${p.lat},${p.lng}` : '';
  useEffect(() => {
    if (!p) return;
    let on = true;
    import('../lib/mapdata.ts').then((m) => m.mapArt(p.lat, p.lng, W, H)).then((a) => on && setArt({ k: key, a })).catch(() => { /* the address alone is shown */ });
    return () => { on = false; };
  }, [key]);
  if (!p || art?.k !== key) return null;
  return (
    <div class={'map ' + cls} style={{ height: `${H}px` }}>
      <a href={mapUrl(location, p.lat, p.lng)} {...mapTarget} aria-label={`${t('mapOf', location)}, ${t('openMap')}`}>
        <svg class="mapart" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          {art.a.shapes.map((s) => <path key={s.cls + 'c'} class={'m-' + s.cls + (/^r[1-4]$/.test(s.cls) ? ' case' : '')} d={s.d} />)}
          {art.a.shapes.filter((s) => /^r[1-4]$/.test(s.cls)).map((s) => <path key={s.cls} class={'m-' + s.cls} d={s.d} />)}
          {art.a.labels.map((l, i) => <g key={l.text}><path id={`${id}-${i}`} d={l.d} fill="none" /><text dy="3.500"><textPath href={`#${id}-${i}`} startOffset="50%" text-anchor="middle">{l.text}</textPath></text></g>)}
        </svg>
        <svg class="mpin" width="34" height="42" viewBox="0 0 34 42" aria-hidden="true"><path d="M17 41S31 26.500 31 16A14 14 0 0 0 3 16C3 26.500 17 41 17 41Z" /><circle cx="17" cy="16" r="5" /></svg>
      </a>
      <span class="osm"><a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></span>
    </div>
  );
}
