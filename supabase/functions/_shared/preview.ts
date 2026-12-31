// Reads the title, text, picture and logo that a web page offers for link previews.
export interface Link { url: string; title: string; text: string; image: string; icon: string }

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', eacute: 'é', laquo: '«', raquo: '»', bdquo: '„', ldquo: '“', rdquo: '”', rsquo: '’', middot: '·', euro: '€' };
const point = (n: number) => (n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n < 0xe000) ? String.fromCodePoint(n) : '');
const decode = (s: string) => s.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w+));/gi, (m, d, h, n) => (d ? point(+d) : h ? point(parseInt(h, 16)) : ENT[n] ?? m)).replace(/\s+/g, ' ').trim();
function attrs(tag: string): Record<string, string> {
  const o: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) o[m[1].toLowerCase()] ??= m[2] ?? m[3] ?? m[4] ?? '';
  return o;
}
export function readPage(html: string, base: string): Link {
  const head = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/gi, '');
  const meta: Record<string, string> = {};
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) { const a = attrs(m[0]), k = (a.property ?? a.name ?? '').toLowerCase(); if (k && a.content) meta[k] ??= decode(a.content); }
  // Pictures are shown inside the app, so only safe addresses pass.
  const abs = (u: string | undefined) => { try { const x = new URL(decode(u ?? ''), base); return u && x.protocol === 'https:' && x.href.length <= 1000 ? x.href : ''; } catch { return ''; } };
  let icon = '', best = 0;
  for (const m of head.matchAll(/<link\b[^>]*>/gi)) {
    const a = attrs(m[0]), rel = (a.rel ?? '').toLowerCase().split(/\s+/);
    const size = rel.some((r) => r.startsWith('apple-touch-icon')) ? 180 : rel.includes('icon') ? Math.min(170, parseInt(a.sizes ?? '') || (/svg/.test((a.type ?? '') + (a.href ?? '')) ? 160 : 16)) : 0;
    if (size > best && abs(a.href)) { best = size; icon = abs(a.href); }
  }
  return {
    url: base, title: (meta['og:title'] || meta['twitter:title'] || decode(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1] ?? '')).slice(0, 200), text: (meta['og:description'] || meta['twitter:description'] || meta.description || '').slice(0, 300),
    image: abs(meta['og:image:secure_url'] || meta['og:image'] || meta['twitter:image']), icon: icon || abs('/favicon.ico'),
  };
}

/** Addresses inside a private network must never be fetched on behalf of a user. */
export function privateIp(ip: string): boolean {
  const a = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (a.includes(':')) {
    const m = /^::(?:ffff:)?(?:0:)?(\d+\.\d+\.\d+\.\d+)$/.exec(a);
    // Of IPv6 only the global range is allowed, without the parts that wrap IPv4 addresses.
    return m ? privateIp(m[1]) : !/^[23]/.test(a) || /^(2002:|2001:0{0,3}:|2001:db8)/.test(a);
  }
  const p = a.split('.').map(Number);
  if (p.length !== 4 || p.some((x) => !(x >= 0 && x < 256))) return true;
  const [x, y] = p;
  return x === 0 || x === 10 || x === 127 || x >= 224 || (x === 100 && y >= 64 && y < 128) || (x === 169 && y === 254) || (x === 172 && y >= 16 && y < 32) || (x === 192 && (y === 168 || y === 0)) || (x === 198 && (y === 18 || y === 19));
}
export function mayFetch(u: URL): boolean {
  const h = u.hostname.toLowerCase();
  return (u.protocol === 'https:' || u.protocol === 'http:') && !u.port && !u.username && !u.password && h.includes('.') && !/^[\d.]+$/.test(h) && !h.startsWith('[') && !/\.(local|localhost|internal|lan|home|corp|intranet|arpa)\.?$/.test(h);
}
export type Resolve = (host: string) => Promise<string[]>;

export async function preview(address: string, resolve: Resolve, get: typeof fetch = fetch): Promise<Link | null> {
  let u: URL;
  try { u = new URL(address); } catch { return null; }
  const stop = AbortSignal.timeout(8000);
  for (let hop = 0; hop < 5; hop++) {
    if (!mayFetch(u)) return null;
    const ips = await resolve(u.hostname);
    if (!ips.length || ips.some(privateIp)) return null;
    const r = await get(u.href, { redirect: 'manual', signal: stop, headers: { 'user-agent': 'Mozilla/5.0 (compatible; LinkPreview/1.0)', accept: 'text/html,application/xhtml+xml', 'accept-language': 'de,en;q=0.7' } });
    const to = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && to) { await r.body?.cancel(); try { u = new URL(to, u); } catch { return null; } continue; }
    const type = r.headers.get('content-type') ?? '';
    if (!r.ok || !/html/i.test(type) || !r.body) { await r.body?.cancel(); return null; }
    // Everything of interest is at the top of the page.
    const parts: Uint8Array[] = [], rd = r.body.getReader();
    let n = 0;
    while (n < 600000) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; }
    await rd.cancel().catch(() => {});
    const all = new Uint8Array(n);
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    const cs = /charset=["']?([\w-]+)/i.exec(type)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(new TextDecoder('latin1').decode(all.subarray(0, 4000)))?.[1] ?? 'utf-8';
    let html: string;
    try { html = new TextDecoder(cs).decode(all); } catch { html = new TextDecoder().decode(all); }
    return { ...readPage(html, u.href), url: address };
  }
  return null;
}
