// Video call links: finds the link in whatever was pasted and names the service.
const KNOWN: [RegExp, string][] = [
  [/(^|\.)zoom\.(us|com|de)$/, 'Zoom'], [/(^|\.)zoomgov\.com$/, 'Zoom'], [/^teams\.(microsoft|live)\.(com|us)$/, 'Microsoft Teams'], [/^teams\.cloud\.microsoft$/, 'Microsoft Teams'], [/^meet\.google\.com$/, 'Google Meet'], [/(^|\.)webex\.com$/, 'Webex'], [/^facetime\.apple\.com$/, 'FaceTime'], [/(^|\.)whereby\.com$/, 'Whereby'],
  [/^meet\.jit\.si$|(^|\.)jitsi\./, 'Jitsi'], [/^call\.whatsapp\.com$/, 'WhatsApp'], [/^signal\.link$/, 'Signal'], [/^(discord\.gg|discord\.com)$/, 'Discord'], [/^join\.skype\.com$/, 'Skype'], [/(^|\.)gotomeet(ing)?\.(com|me)$/, 'GoTo Meeting'], [/^app\.slack\.com$/, 'Slack'],
];
export interface Call { url: string; service: string; host: string; id: string }

/** Only web addresses are accepted: the link may come from another person's shared calendar. */
export function readCall(s: string | null | undefined): Call | null {
  let u: URL;
  const x = (s ?? '').trim();
  if (!x || /\s/.test(x)) return null;
  try { u = new URL(/^[a-z][a-z\d+.-]*:/i.test(x) && !/^[\w.-]+:\d+(\/|$)/.test(x) ? x : 'https://' + x); } catch { return null; }
  if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.username || u.password || !/^[^.]+(\.[^.]+)+$/.test(u.hostname)) return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, ''), service = KNOWN.find(([r]) => r.test(host))?.[1] ?? '';
  const zoom = service === 'Zoom' ? /\/(?:j|w|wc\/join)\/(\d{9,11})/.exec(u.pathname)?.[1] : undefined, meet = service === 'Google Meet' ? /^\/([a-z]{3}-[a-z]{4}-[a-z]{3})/.exec(u.pathname)?.[1] : undefined;
  return { url: u.href, service, host, id: zoom ? zoom.replace(/^(\d{3})(\d{3,4})(\d{3,4})$/, '$1 $2 $3') : meet ?? '' };
}
/** Takes a whole invitation text and returns its call link: a known service first, otherwise the only link there is. */
export function findCall(text: string, knownOnly = false): Call | null {
  const l = (text.match(/https?:\/\/[^\s<>"']+/gi) ?? []).map((x) => readCall(x.replace(/[).,;\]]+$/, ''))).filter((x) => x !== null);
  return l.find((x) => x.service && x.id) ?? l.find((x) => x.service) ?? (knownOnly ? null : l[0] ?? readCall(text));
}
