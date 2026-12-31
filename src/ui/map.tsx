import { useEffect, useState } from 'preact/hooks';
import { TILE_URL } from '../lib/config.ts';
import { t } from '../lib/i18n.ts';
import { locate, mapTarget, mapUrl, worldPx } from '../lib/places.ts';

const Z = 16, W = 560, H = 150, T = 256;
/** A small still map of the place. Tapping it opens the maps app. Nothing is shown offline or for places without a position. */
export function MapPreview({ location, lat, lng }: { location: string; lat: number | null; lng: number | null }) {
  const [found, setFound] = useState<{ q: string; lat: number; lng: number } | null>(null), [bad, setBad] = useState('');
  useEffect(() => {
    if (lat !== null || !location || !navigator.onLine) return;
    const c = new AbortController(), tm = setTimeout(() => { locate(location, c.signal).then((p) => p && !c.signal.aborted && setFound({ q: location, ...p })).catch(() => { /* no map then */ }); }, 900);
    return () => { clearTimeout(tm); c.abort(); };
  }, [location, lat]);
  const p = !location ? null : lat !== null && lng !== null ? { lat, lng } : found?.q === location ? found : null;
  if (!p) return null;
  const key = `${p.lat},${p.lng}`;
  if (bad === key) return null;
  const [cx, cy] = worldPx(p.lat, p.lng, Z), tiles: [number, number][] = [];
  for (let x = Math.floor((cx - W / 2) / T); x * T < cx + W / 2; x++) for (let y = Math.floor((cy - H / 2) / T); y * T < cy + H / 2; y++) tiles.push([x, y]);
  return (
    <div class="map" style={{ height: `${H}px` }}>
      <a href={mapUrl(location, p.lat, p.lng)} {...mapTarget} aria-label={`${t('mapOf', location)}, ${t('openMap')}`}>
        <span class="tiles">{tiles.map(([x, y]) => <img key={`${x}.${y}`} alt="" width={T} height={T} draggable={false} src={TILE_URL.replace('{z}', String(Z)).replace('{x}', String(x)).replace('{y}', String(y))} style={{ left: `${Math.round(x * T - cx)}px`, top: `${Math.round(y * T - cy)}px` }} onError={() => setBad(key)} />)}</span>
        <svg class="mpin" width="34" height="42" viewBox="0 0 34 42" aria-hidden="true"><path d="M17 41S31 26.500 31 16A14 14 0 0 0 3 16C3 26.500 17 41 17 41Z" fill="#d93025" stroke="#fff" stroke-width="2" /><circle cx="17" cy="16" r="5" fill="#fff" /></svg>
      </a>
      <a class="osm" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>
    </div>
  );
}
