// Finds the calendars inside picked files: one or more .ics files, or the .zip that Google Calendar exports.
import { importIcs, unesc } from './ics.ts';
import { fold } from './util.ts';

export interface Source { name: string; /** One of our colour names, if the file gives a colour. */ color: string | null; text: string; count: number }

/** The app's colours as they look on white, in the order of COLORS in store.ts. */
const SHADES: Record<string, string> = { blue: '0b57d0', red: 'b3261e', yellow: 'f6bf26', green: '0b7a43', purple: '7440b8', orange: 'a84f0a', sky: '007eb5', cyan: '00778d', teal: '056965', mint: '8fe6c1', lime: 'b1dd54', olive: '5c5f1a', amber: 'f5a420', coral: 'd13b2b', crimson: '850e32', pink: 'f7afca', magenta: 'b70385', lavender: 'c1b3f2', indigo: '3d3fbb', navy: '13316d', brown: '623e29', sand: 'd6c298', grey: '676c73', graphite: '31363d' };
function oklab(hex: string): number[] {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
/** The closest of our colours. Hue counts more than brightness, so that a light green stays green. */
export function nearest(value: string): string | null {
  if (SHADES[value]) return value;
  const hex = /^#?([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(value.trim())?.[1];
  if (!hex) return null;
  const a = oklab(hex), d = (n: string) => { const b = oklab(SHADES[n]); return Math.hypot((a[0] - b[0]) * 0.3, a[1] - b[1], a[2] - b[2]); };
  return Object.keys(SHADES).reduce((x, y) => (d(y) < d(x) ? y : x));
}

/** Google adds the calendar's address to the file name. */
const fromFile = (n: string) => n.replace(/^.*[\\/]/, '').replace(/\.ics$/i, '').replace(/_[^_]+@[\w.-]*calendar\.google\.com$/i, '').trim();

export function calendarsIn(text: string, file: string): Source[] {
  const flat = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '');
  const found = new Map<string, { color: string | null; parts: string[] }>();
  const add = (name: string, color: string | null, part: string) => { const o = found.get(name); if (o) { o.parts.push(part); o.color ??= color; } else found.set(name, { color, parts: [part] }); };
  for (const cal of flat.split(/^(?=BEGIN:VCALENDAR\s*$)/im).filter((x) => /^BEGIN:VCALENDAR/i.test(x))) {
    const head = cal.slice(16).split(/^BEGIN:/im)[0];
    const one = (k: string) => { const m = new RegExp(`^${k}(?:;[^:\\n]*)?:(.*)$`, 'im').exec(head); return m ? unesc(m[1]).trim() : ''; };
    // The export of this app keeps all calendars in one file and names each event's calendar.
    const own = [...head.matchAll(/^X-BASIC-CALENDAR;COLOR=(\w+):(.*)$/gim)];
    if (own.length) {
      const by = new Map<string, string[]>(own.map((m) => [m[2].trim(), []]));
      for (const [ev] of cal.matchAll(/^BEGIN:VEVENT[\s\S]*?^END:VEVENT/gim)) by.get(/^CATEGORIES:(.*)$/im.exec(ev)?.[1].trim() ?? '')?.push(ev);
      for (const m of own) add(unesc(m[2]).trim(), nearest(m[1]), by.get(m[2].trim())!.join('\n'));
    } else add(one('X-WR-CALNAME') || one('NAME') || fromFile(file), nearest(one('X-APPLE-CALENDAR-COLOR') || one('COLOR')), cal);
  }
  return [...found].map(([name, { color, parts }]) => { const t = parts.join('\n'); return { name: name.slice(0, 200), color, text: t, count: importIcs(t, '').events.length }; });
}

/** Reads the .ics files out of a zip archive, by the directory at its end. */
export async function unzip(buf: ArrayBuffer): Promise<{ name: string; text: string }[]> {
  const v = new DataView(buf), out: { name: string; text: string }[] = [];
  let e = v.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip file');
  for (let n = v.getUint16(e + 10, true), p = v.getUint32(e + 16, true); n > 0; n--) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('broken zip file');
    const how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true), name = new TextDecoder().decode(new Uint8Array(buf, p + 46, nl));
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    if (!/\.ics$/i.test(name) || /(^|\/)(__MACOSX\/|\._)/.test(name)) continue;
    const data = new Uint8Array(buf, at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), size);
    if (how !== 0 && how !== 8) throw new Error('unknown compression');
    out.push({ name, text: how ? await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : new TextDecoder().decode(data) });
  }
  return out;
}

export async function readFiles(files: File[]): Promise<Source[]> {
  const out: Source[] = [];
  for (const f of files) {
    const buf = await f.arrayBuffer(), zip = buf.byteLength > 22 && new DataView(buf).getUint16(0, true) === 0x4b50;
    for (const x of zip ? await unzip(buf) : [{ name: f.name, text: new TextDecoder().decode(buf) }]) out.push(...calendarsIn(x.text, x.name));
  }
  return out;
}

/** Suggests where each calendar goes: into the one that already has its name, otherwise into a new one (null). */
export function targets(sources: Source[], mine: { id: string; name: string }[]): (string | null)[] {
  const used = new Set<string>();
  return sources.map((s) => { const c = mine.find((x) => !used.has(x.id) && fold(x.name) === fold(s.name)); if (c) used.add(c.id); return c?.id ?? null; });
}
