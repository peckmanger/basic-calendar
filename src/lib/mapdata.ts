// Turns map data into a few simple shapes, which the app then draws in its own colours.
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { MAP_URL } from './config.ts';
import { getLang } from './i18n.ts';
import { worldPx } from './places.ts';

export interface MapShape { cls: string; d: string }
export interface MapLabel { text: string; d: string }
export interface MapArt { shapes: MapShape[]; labels: MapLabel[] }
// Drawn at zoom 16; the data is complete at zoom 14, where one tile covers 1024 of these pixels.
const Z = 16, TILE = 1024;
const ROADS: [RegExp, string][] = [[/^(motorway|trunk|primary)/, 'r1'], [/^(secondary|tertiary)/, 'r2'], [/^(minor|busway|raceway)/, 'r3'], [/^(service|track)/, 'r4'], [/^(path|pier)/, 'rp'], [/^(rail|transit)/, 'rr']];
const ORDER = ['wood', 'park', 'water', 'river', 'build', 'rp', 'r4', 'r3', 'r2', 'r1', 'rr'];

let source: Promise<string> | null = null;
const done = new Map<string, Promise<MapArt>>();
export function mapArt(lat: number, lng: number, w: number, h: number): Promise<MapArt> {
  const k = `${lat},${lng},${w},${h},${getLang()}`;
  let p = done.get(k);
  if (!p) { p = draw(lat, lng, w, h); done.set(k, p); p.catch(() => { done.delete(k); source = null; }); }
  return p;
}
async function draw(lat: number, lng: number, w: number, h: number): Promise<MapArt> {
  source ??= fetch(MAP_URL).then(async (r) => { if (!r.ok) throw new Error(String(r.status)); return (await r.json()).tiles[0] as string; });
  const url = await source, [cx, cy] = worldPx(lat, lng, Z), x0 = cx - w / 2, y0 = cy - h / 2, jobs: Promise<void>[] = [];
  const paths = new Map<string, string[]>(), names = new Map<string, [number, number][][]>();
  for (let tx = Math.floor(x0 / TILE); tx * TILE < x0 + w; tx++) for (let ty = Math.floor(y0 / TILE); ty * TILE < y0 + h; ty++) jobs.push((async () => {
    const r = await fetch(url.replace('{z}', String(Z - 2)).replace('{x}', String(tx)).replace('{y}', String(ty)));
    if (!r.ok) throw new Error(String(r.status));
    const layers = new VectorTile(new PbfReader(new Uint8Array(await r.arrayBuffer()))).layers;
    const each = (name: string, fn: (p: Record<string, unknown>, lines: [number, number][][], type: number) => void) => {
      const l = layers[name];
      for (let i = 0; l && i < l.length; i++) {
        const ft = l.feature(i), s = TILE / l.extent;
        const g = ft.loadGeometry().map((ring) => ring.map((q) => [tx * TILE + q.x * s - x0, ty * TILE + q.y * s - y0] as [number, number]));
        const b = [Infinity, Infinity, -Infinity, -Infinity];
        for (const ring of g) for (const [x, y] of ring) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
        if (b[2] < -10 || b[3] < -10 || b[0] > w + 10 || b[1] > h + 10) continue;
        fn(ft.properties, g, ft.type);
      }
    };
    const add = (cls: string, g: [number, number][][], close: boolean) => { const l = paths.get(cls) ?? []; paths.set(cls, l); for (const r of g) l.push('M' + r.map(([x, y]) => `${+x.toFixed(1)} ${+y.toFixed(1)}`).join('L') + (close ? 'Z' : '')); };
    each('landcover', (p, g, ty) => { if (ty === 3 && /wood|grass/.test(String(p.class))) add(p.class === 'wood' ? 'wood' : 'park', g, true); });
    each('landuse', (p, g, ty) => { if (ty === 3 && /cemetery|pitch|playground|zoo|garden/.test(String(p.class))) add('park', g, true); });
    each('park', (_, g, ty) => { if (ty === 3) add('park', g, true); });
    each('water', (p, g, ty) => { if (ty === 3 && p.brunnel !== 'tunnel') add('water', g, true); });
    each('waterway', (p, g, ty) => { if (ty === 2 && p.brunnel !== 'tunnel') add('river', g, false); });
    each('building', (_, g, ty) => { if (ty === 3) add('build', g, true); });
    each('transportation', (p, g, ty) => { const c = ROADS.find(([r]) => r.test(String(p.class)))?.[1]; if (ty === 2 && c && !(p.brunnel === 'tunnel' && (c === 'rr' || c === 'rp'))) add(c, g, false); });
    each('transportation_name', (p, g, ty) => { const n = String(p['name:' + getLang()] ?? p.name ?? ''); if (ty === 2 && n && !/^(path|rail|transit)/.test(String(p.class))) names.set(n, [...(names.get(n) ?? []), ...g]); });
  })());
  await Promise.all(jobs);
  return { shapes: ORDER.filter((c) => paths.has(c)).map((cls) => ({ cls, d: paths.get(cls)!.join('') })), labels: label(names, w, h) };
}

/** Puts a street's name along its longest visible stretch, if it fits there and touches no other name or the pin. */
function label(names: Map<string, [number, number][][]>, w: number, h: number): MapLabel[] {
  const inside = ([x, y]: [number, number]) => x > 12 && x < w - 12 && y > 12 && y < h - 22;
  const len = (l: [number, number][]) => l.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);
  const all: { text: string; line: [number, number][]; n: number }[] = [];
  for (const [text, lines] of names) {
    let best: [number, number][] = [], n = 0;
    for (const l of lines) {
      // Short steps, so that a line crossing the edge keeps its visible part.
      const fine: [number, number][] = l.flatMap((p, i) => { if (!i) return [p]; const q = l[i - 1], k = Math.max(1, Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / 12)); return Array.from({ length: k }, (_, j) => [q[0] + ((p[0] - q[0]) * (j + 1)) / k, q[1] + ((p[1] - q[1]) * (j + 1)) / k] as [number, number]); });
      let run: [number, number][] = [];
      for (const p of [...fine, [-99, -99] as [number, number]]) { if (inside(p)) { run.push(p); continue; } const m = len(run); if (m > n) { n = m; best = run; } run = []; }
    }
    if (n > text.length * 6 + 10) all.push({ text, line: best, n });
  }
  const taken: [number, number][] = [], out: MapLabel[] = [];
  for (let y = -34; y <= 4; y += 9) for (const x of [-12, 0, 12]) taken.push([w / 2 + x, h / 2 + y]);
  for (const { text, line, n } of all.sort((a, b) => b.n - a.n)) {
    const need = text.length * 6, spots: [number, number][] = [];
    let s = 0;
    line.forEach((p, i) => { if (i) s += Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]); if (Math.abs(s - n / 2) <= need / 2 + 4) spots.push(p); });
    // A sharp bend would tear the letters apart.
    const bend = spots.some((p, i) => { if (i < 2) return false; const a = Math.atan2(spots[i - 1][1] - spots[i - 2][1], spots[i - 1][0] - spots[i - 2][0]), b = Math.atan2(p[1] - spots[i - 1][1], p[0] - spots[i - 1][0]); return Math.abs(((b - a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) > 0.6; });
    if (bend || spots.some((p) => taken.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 17))) continue;
    taken.push(...spots);
    const l = line[0][0] <= line[line.length - 1][0] ? line : [...line].reverse();
    out.push({ text, d: 'M' + l.map(([x, y]) => `${+x.toFixed(1)} ${+y.toFixed(1)}`).join('L') });
  }
  return out;
}
