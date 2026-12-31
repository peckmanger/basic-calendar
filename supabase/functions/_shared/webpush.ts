// Web Push: message encryption (RFC 8291, aes128gcm) and VAPID (RFC 8292) on WebCrypto alone.
type Bytes = Uint8Array<ArrayBuffer>;
const te = new TextEncoder();
export const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64 = (s: string): Bytes => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const cat = (...a: Uint8Array[]): Bytes => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };

async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, len: number): Promise<Bytes> {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}

export async function encrypt(body: string, p256dh: string, auth: string, keys?: CryptoKeyPair, salt: Bytes = crypto.getRandomValues(new Uint8Array(16))): Promise<Bytes> {
  const ec = { name: 'ECDH', namedCurve: 'P-256' };
  const ua = unb64(p256dh);
  const mine = keys ?? (await crypto.subtle.generateKey(ec, true, ['deriveBits'])) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', mine.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', ua, ec, false, []) }, mine.privateKey, 256));
  const ikm = await hkdf(unb64(auth), shared, cat(te.encode('WebPush: info\0'), ua, pub), 32);
  const cek = await hkdf(salt, ikm, cat(te.encode('Content-Encoding: aes128gcm\0')), 16);
  const nonce = await hkdf(salt, ikm, cat(te.encode('Content-Encoding: nonce\0')), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(te.encode(body), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, pub.length]), pub, ct);
}

export interface Vapid { publicKey: string; privateJwk: JsonWebKey }
export async function newVapid(): Promise<Vapid> {
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  return { publicKey: b64(await crypto.subtle.exportKey('raw', k.publicKey)), privateJwk: await crypto.subtle.exportKey('jwk', k.privateKey) };
}

export async function vapidHeader(endpoint: string, subject: string, v: Vapid): Promise<string> {
  const j = (o: unknown) => b64(te.encode(JSON.stringify(o)));
  const input = j({ typ: 'JWT', alg: 'ES256' }) + '.' + j({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject });
  const key = await crypto.subtle.importKey('jwk', v.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  return `vapid t=${input}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te.encode(input)))}, k=${v.publicKey}`;
}

export async function sendPush(sub: { endpoint: string; p256dh: string; auth: string }, payload: unknown, subject: string, v: Vapid): Promise<number> {
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: { Authorization: await vapidHeader(sub.endpoint, subject, v), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '3600', Urgency: 'high' },
    body: await encrypt(JSON.stringify(payload), sub.p256dh, sub.auth),
    signal: AbortSignal.timeout(10000),
  });
  await res.body?.cancel();
  return res.status;
}
