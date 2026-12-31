// Makes src/lib/airports.txt: every airport with scheduled flights, one per line, tab separated:
// IATA, name, city, city in German if different, country, latitude, longitude, time zone, large (1) or not (0).
// Sources: OurAirports (public domain) and, for the time zones, mwgg/Airports (MIT).
// Run: node scripts/airports.mjs
import { writeFileSync } from 'node:fs';
const get = async (u) => (await fetch(u)).text();
const csv = await get('https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/airports.csv');
const zones = Object.values(JSON.parse(await get('https://raw.githubusercontent.com/mwgg/Airports/master/airports.json')));

const rows = [...csv.matchAll(/(?:"((?:[^"]|"")*)"|([^,\n]*))(,|\r?\n|$)/g)].reduce((a, m) => { a.at(-1).push((m[1] ?? m[2]).replace(/""/g, '"')); if (m[3] !== ',') a.push([]); return a; }, [[]]);
const head = rows.shift(), col = (r, n) => r[head.indexOf(n)] ?? '';
// Where the list names the suburb the runway lies in, people know the airport by its city.
const CITY = Object.fromEntries(`BRU Brussels;CRL Charleroi;FMO Münster;LEJ Leipzig;HHN Hahn;PAD Paderborn;FKB Baden-Baden;KSF Kassel;EDI Edinburgh;PIK Glasgow;KRK Kraków;WMI Warsaw;RZE Rzeszów;MRU Mauritius;RUN Saint-Denis;ZSE Saint-Pierre;LLW Lilongwe;FUE Fuerteventura;ACE Lanzarote;LPA Gran Canaria;SPC La Palma;TFS Tenerife;TFN Tenerife;FEZ Fes;OUD Oujda;BEM Beni Mellal;NDR Nador;ORN Oran;TLM Tlemcen;DJE Djerba;GJL Jijel;SHO Manzini;EBB Kampala;DXN Noida;PIE St. Petersburg;TIA Tirana;ECN Nicosia;ZAG Zagreb;MAH Menorca;LYS Lyon;MRS Marseille;LIL Lille;BSL Basel;MLH Basel;ATH Athens;CFU Corfu;HER Heraklion;MXP Milan;LIN Milan;BGY Bergamo;TRN Turin;TRS Trieste;VRN Verona;LJU Ljubljana;OSR Ostrava;MLA Malta;GRZ Graz;BNX Banja Luka;TZL Tuzla;OTP Bucharest;ADB Izmir;SAW Istanbul;SKP Skopje;XPL Comayagua;VRA Varadero;TRW Tarawa;HEA Herat;ELQ Buraidah;NUM Neom;GWD Gwadar;ISB Islamabad;KOA Kona;TPE Taipei;NRT Tokyo;FSZ Shizuoka;SDJ Sendai;MWX Gwangju;YNY Yangyang;CRK Angeles;ILO Iloilo;CEB Cebu;MVD Montevideo;CAY Cayenne;CCS Caracas;ANU Antigua;EIS Tortola;KUT Kutaisi;VVO Vladivostok;IAR Yaroslavl;KOS Sihanoukville;MFM Macau;BWA Bhairahawa;GOI Goa;GOX Goa;LED Saint Petersburg;USM Koh Samui;PQC Phu Quoc;DPS Bali;DJJ Jayapura;BDJ Banjarmasin;KNO Medan;JOG Yogyakarta;YIA Yogyakarta;KUL Kuala Lumpur;AVV Melbourne;SWA Shantou;XNN Xining;LXA Lhasa;FRA Frankfurt;CGN Cologne;MUC Munich;NUE Nuremberg;GOT Gothenburg;SVQ Seville;AGP Málaga;IBZ Ibiza;NYO Stockholm;LTN London;SEN London;STN London;EZE Buenos Aires;CTS Sapporo;DWC Dubai;PUJ Punta Cana;CIA Rome;FCO Rome;HRG Hurghada;SXM Saint Martin;SVD Saint Vincent;EWR New York`.split(';').map((x) => [x.slice(0, 3), x.slice(4)]));
const GERMAN = Object.fromEntries(`Cologne Köln;Munich München;Nuremberg Nürnberg;Brussels Brüssel;Warsaw Warschau;Kraków Krakau;Gdańsk Danzig;Wrocław Breslau;Rome Rom;Milan Mailand;Venice Venedig;Naples Neapel;Florence Florenz;Genoa Genua;Turin Turin;Athens Athen;Thessaloniki Thessaloniki;Corfu Korfu;Rhodes Rhodos;Prague Prag;Vienna Wien;Geneva Genf;Zurich Zürich;Zürich Zürich;Copenhagen Kopenhagen;Göteborg Göteborg;Gothenburg Göteborg;Lisbon Lissabon;Seville Sevilla;Tenerife Teneriffa;Menorca Menorca;Bucharest Bukarest;Belgrade Belgrad;Moscow Moskau;Saint Petersburg Sankt Petersburg;Kyiv Kyjiw;Tbilisi Tiflis;Yerevan Jerewan;Istanbul Istanbul;Nicosia Nikosia;Cairo Kairo;Marrakesh Marrakesch;Algiers Algier;Tunis Tunis;Tripoli Tripolis;Addis Ababa Addis Abeba;Cape Town Kapstadt;Mauritius Mauritius;Tokyo Tokio;Beijing Peking;Shanghai Shanghai;Hong Kong Hongkong;Singapore Singapur;Jakarta Jakarta;New Delhi Neu-Delhi;Delhi Delhi;Kathmandu Kathmandu;Tashkent Taschkent;Riyadh Riad;Jeddah Dschidda;Kuwait City Kuwait-Stadt;Tehran Teheran;Baghdad Bagdad;Muscat Maskat;Mexico City Mexiko-Stadt;Panama City Panama-Stadt;Havana Havanna;Guatemala City Guatemala-Stadt;Luxembourg Luxemburg;Reykjavík Reykjavík;Nice Nizza;Strasbourg Straßburg;Vilnius Vilnius;Valletta Valletta;Sofia Sofia`.split(';').map((x) => { const w = x.split(' '), h = w.length / 2; return [w.slice(0, Math.ceil(h)).join(' '), w.slice(Math.ceil(h)).join(' ')]; }));
const clean = (c) => c.split(/\s*[(/,]/)[0].trim();
const ok = new Map();
const valid = (z) => { if (!ok.has(z)) try { new Intl.DateTimeFormat('en', { timeZone: z }); ok.set(z, true); } catch { ok.set(z, false); } return ok.get(z); };
const known = zones.filter((z) => z.tz && valid(z.tz)), byCode = new Map(known.filter((z) => z.iata).map((z) => [z.iata, z]));
const near = (lat, lng, cc) => { let best = null, d = 1e9; for (const z of known) { if (z.country !== cc) continue; const x = (z.lat - lat) ** 2 + ((z.lon - lng) * Math.cos((lat * Math.PI) / 180)) ** 2; if (x < d) { d = x; best = z; } } return best; };
const out = new Map();
let guessed = 0;
for (const r of rows) {
  const code = col(r, 'iata_code'), type = col(r, 'type');
  if (!/^[A-Z]{3}$/.test(code) || col(r, 'scheduled_service') !== 'yes' || !/airport$/.test(type)) continue;
  const lat = +col(r, 'latitude_deg'), lng = +col(r, 'longitude_deg'), cc = col(r, 'iso_country');
  const same = byCode.get(code), z = same && Math.abs(same.lat - lat) < 1 && Math.abs(same.lon - lng) < 1 ? same : (guessed++, near(lat, lng, cc));
  if (!z) { console.warn('no time zone:', code); continue; }
  const name = col(r, 'name').replace(/\s+/g, ' ').trim(), city = CITY[code] ?? (clean(col(r, 'municipality')) || clean(name).replace(/ (International |Regional )?Airport$/, '')), de = GERMAN[city] ?? '';
  out.set(code, [code, name, city, de === city ? '' : de, cc, lat.toFixed(4), lng.toFixed(4), z.tz, type === 'large_airport' ? 1 : 0].join('\t'));
}
writeFileSync(new URL('../src/lib/airports.txt', import.meta.url), [...out.values()].sort().join('\n') + '\n');
console.log(out.size, 'airports,', guessed, 'time zones taken from the nearest airport in the country');
