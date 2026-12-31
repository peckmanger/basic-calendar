// Names and search for time zones. Browsers know the zones but have no names for their cities, so common ones are listed here.
import { utcToWall } from '../../supabase/functions/_shared/recurrence.ts';
import { getLang, locale } from './i18n.ts';
import { fold } from './util.ts';

const DE: Record<string, string> = { 'Europe/Vienna': 'Wien', 'Europe/Zurich': 'Zürich', 'Europe/Rome': 'Rom', 'Europe/Athens': 'Athen', 'Europe/Lisbon': 'Lissabon', 'Europe/Brussels': 'Brüssel', 'Europe/Copenhagen': 'Kopenhagen', 'Europe/Warsaw': 'Warschau', 'Europe/Prague': 'Prag', 'Europe/Moscow': 'Moskau', 'Europe/Bucharest': 'Bukarest', 'Europe/Belgrade': 'Belgrad', 'Europe/Kiev': 'Kiew', 'Europe/Kyiv': 'Kiew', 'Europe/Luxembourg': 'Luxemburg', 'Atlantic/Canary': 'Kanaren', 'Atlantic/Azores': 'Azoren', 'Atlantic/Reykjavik': 'Reykjavík', 'Asia/Tokyo': 'Tokio', 'Asia/Singapore': 'Singapur', 'Asia/Hong_Kong': 'Hongkong', 'Asia/Jerusalem': 'Jerusalem', 'Asia/Kuwait': 'Kuwait', 'Asia/Riyadh': 'Riad', 'Asia/Beirut': 'Beirut', 'Asia/Tehran': 'Teheran', 'Asia/Calcutta': 'Kalkutta', 'Asia/Kolkata': 'Kalkutta', 'Asia/Shanghai': 'Shanghai', 'Asia/Makassar': 'Bali', 'Africa/Cairo': 'Kairo', 'Africa/Algiers': 'Algier', 'America/Havana': 'Havanna', 'America/Mexico_City': 'Mexiko-Stadt' };
const EN: Record<string, string> = { 'Asia/Calcutta': 'Kolkata', 'Asia/Saigon': 'Ho Chi Minh City', 'Asia/Katmandu': 'Kathmandu', 'Europe/Kiev': 'Kyiv', 'Atlantic/Canary': 'Canary Islands', 'Asia/Makassar': 'Bali', 'America/Buenos_Aires': 'Buenos Aires' };
/** Places people type that are not the name of a zone. */
const ALSO: Record<string, string> = {
  'America/Los_Angeles': 'San Francisco Las Vegas Seattle San Diego Kalifornien California USA', 'America/New_York': 'Miami Boston Washington Atlanta Orlando Florida USA', 'America/Chicago': 'Dallas Houston Austin New Orleans Texas USA', 'America/Denver': 'Salt Lake City Colorado Utah USA', 'America/Phoenix': 'Arizona Grand Canyon USA', 'Pacific/Honolulu': 'Hawaii USA', 'America/Toronto': 'Montreal Ottawa Kanada Canada', 'America/Vancouver': 'Kanada Canada Whistler', 'America/Cancun': 'Mexiko Mexico Tulum Yucatan', 'America/Mexico_City': 'Mexiko Mexico', 'America/Sao_Paulo': 'Rio de Janeiro Brasilien Brazil', 'America/Buenos_Aires': 'Argentinien Argentina', 'America/Argentina/Buenos_Aires': 'Argentinien Argentina',
  'Asia/Bangkok': 'Thailand Phuket Koh Samui', 'Asia/Makassar': 'Bali Lombok Denpasar Indonesien Indonesia', 'Asia/Jakarta': 'Indonesien Indonesia Java', 'Asia/Calcutta': 'Indien India Mumbai Delhi Goa Bangalore Kolkata', 'Asia/Kolkata': 'Indien India Mumbai Delhi Goa Bangalore', 'Asia/Shanghai': 'China Peking Beijing Shenzhen', 'Asia/Tokyo': 'Japan Osaka Kyoto', 'Asia/Seoul': 'Südkorea South Korea', 'Asia/Dubai': 'Vereinigte Arabische Emirate UAE Abu Dhabi', 'Asia/Saigon': 'Vietnam Hanoi Ho Chi Minh', 'Asia/Ho_Chi_Minh': 'Vietnam Hanoi Saigon', 'Asia/Kuala_Lumpur': 'Malaysia', 'Asia/Manila': 'Philippinen Philippines', 'Asia/Colombo': 'Sri Lanka', 'Asia/Katmandu': 'Nepal', 'Asia/Jerusalem': 'Israel Tel Aviv', 'Indian/Maldives': 'Malediven', 'Indian/Mauritius': 'Mauritius',
  'Australia/Sydney': 'Australien Canberra', 'Australia/Melbourne': 'Australien', 'Australia/Brisbane': 'Australien Gold Coast', 'Australia/Perth': 'Australien', 'Pacific/Auckland': 'Neuseeland New Zealand Wellington Queenstown',
  'Europe/Berlin': 'Deutschland Germany München Hamburg Köln Frankfurt', 'Europe/Madrid': 'Spanien Spain Barcelona Mallorca Ibiza', 'Europe/London': 'England Großbritannien UK Edinburgh Schottland', 'Europe/Paris': 'Frankreich France Nizza', 'Europe/Rome': 'Italien Italy Mailand Venedig', 'Europe/Vienna': 'Österreich Austria Salzburg', 'Europe/Zurich': 'Schweiz Switzerland Genf Bern', 'Europe/Amsterdam': 'Niederlande Netherlands', 'Europe/Lisbon': 'Portugal Porto Algarve', 'Europe/Athens': 'Griechenland Greece Kreta Santorini', 'Europe/Istanbul': 'Türkei Turkey Antalya', 'Europe/Dublin': 'Irland Ireland', 'Atlantic/Canary': 'Teneriffa Gran Canaria Lanzarote Fuerteventura Tenerife', 'Atlantic/Madeira': 'Funchal Portugal', 'Africa/Cairo': 'Ägypten Egypt Hurghada', 'Africa/Johannesburg': 'Südafrika South Africa Kapstadt Cape Town', 'Africa/Casablanca': 'Marokko Morocco Marrakesch', 'Africa/Nairobi': 'Kenia Kenya', 'Africa/Dar_es_Salaam': 'Tansania Tanzania Sansibar Zanzibar',
};
export const zoneName = (tz: string) => (getLang() === 'de' && DE[tz]) || EN[tz] || tz.split('/').pop()!.replace(/_/g, ' ');
export const valid = (tz: string) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } };

/** "+8 Std." seen from another zone, at a moment. Empty when both clocks agree. */
export function diffText(tz: string, from: string, utc = Date.now()): string {
  const m = Math.round((utcToWall(utc, tz) - utcToWall(utc, from)) / 6e4);
  if (!m) return '';
  return `${m > 0 ? '+' : '−'}${(Math.abs(m) / 60).toLocaleString(locale(), { maximumFractionDigits: 2 })} ${getLang() === 'de' ? 'Std.' : 'h'}`;
}

let all: { id: string; hay: string; area: string }[] | null = null;
export function searchZones(q: string, limit = 40): string[] {
  all ??= (Intl.supportedValuesOf?.('timeZone') ?? [...new Set([...Object.keys(DE), ...Object.keys(ALSO)])].filter(valid)).filter((z) => z.includes('/') && !z.startsWith('Etc/')).map((id) => ({ id, area: id, hay: ' ' + fold(`${id.split('/').pop()!.replace(/_/g, ' ')} ${DE[id] ?? ''} ${EN[id] ?? ''} ${ALSO[id] ?? ''} ${id.replace(/[/_]/g, ' ')}`) }));
  const w = fold(q.trim()).split(/\s+/).filter(Boolean);
  if (!w.length) return ['Europe/Berlin', 'Europe/London', 'America/New_York', 'America/Los_Angeles', 'Asia/Dubai', 'Asia/Bangkok', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney'].filter(valid);
  const rank = (z: string) => (fold(zoneName(z)).startsWith(w[0]) ? 0 : 1);
  return all.filter((z) => w.every((x) => z.hay.includes(' ' + x))).map((z) => z.id).sort((a, b) => rank(a) - rank(b) || zoneName(a).localeCompare(zoneName(b))).slice(0, limit);
}
