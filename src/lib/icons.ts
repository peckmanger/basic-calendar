// The app's own icons for events: filled one-colour shapes on a 24 by 24 grid, with the words they are found by.
import type { Ev } from './types.ts';
import { fold } from './util.ts';

/** id: German words, English words. The drawings are in iconshapes.ts. The first word is the name that is read out. */
type Def = [de: string, en: string];
export const GROUPS: { de: string; en: string; icons: Record<string, Def> }[] = [
  { de: 'Reise', en: 'Travel', icons: {
    plane: ['Flug,Flugzeug,Flughafen', 'Flight,plane,airport'],
    train: ['Zug,Bahn,ICE,S-Bahn,U-Bahn', 'Train,rail,metro,subway'],
    bus: ['Bus,Haltestelle', 'Bus,coach'],
    car: ['Auto,Fahrt,Werkstatt,TÜV,Mietwagen,Fahrschule', 'Car,drive,garage,rental'],
    bike: ['Fahrrad,Radtour,Rad', 'Bike,bicycle,cycling'],
    ship: ['Schiff,Fähre,Kreuzfahrt,Boot,Segeln', 'Ship,ferry,cruise,boat,sailing'],
    suitcase: ['Reise,Koffer,Urlaub,Ferien,packen', 'Trip,suitcase,travel,vacation,holiday,packing'],
    bed: ['Hotel,Übernachtung,Bett,schlafen', 'Hotel,stay,bed,sleep'],
    tent: ['Camping,Zelt,Festival', 'Camping,tent,festival'],
    beach: ['Strand,Meer,Sonnenschirm', 'Beach,sea,parasol'],
    mountain: ['Berge,Wandern,Wanderung', 'Mountains,hike,hiking'],
    place: ['Ort,Treffpunkt,Ausflug', 'Place,meeting point,outing'],
  } },
  { de: 'Arbeit und Lernen', en: 'Work and study', icons: {
    briefcase: ['Arbeit,Büro,Job,Dienst,Schicht', 'Work,office,job,shift'],
    people: ['Meeting,Besprechung,Team,Treffen,Teamrunde,Freunde', 'Meeting,team,group,friends'],
    board: ['Präsentation,Workshop,Vortrag,Konferenz,Marketing', 'Presentation,workshop,talk,conference'],
    laptop: ['Laptop,Computer,Homeoffice,Webinar', 'Laptop,computer,home office,webinar'],
    phone: ['Anruf,Telefon,Telefonat,anrufen', 'Call,phone,telephone'],
    mail: ['Brief,E-Mail,Post', 'Mail,letter,email'],
    document: ['Dokument,Vertrag,Steuer,Antrag,Behörde,Amt', 'Document,contract,tax,form,office visit'],
    money: ['Geld,Zahlung,Rechnung,Miete,Gehalt,Bank', 'Money,payment,bill,rent,salary,bank'],
    target: ['Ziel,Frist,Deadline,Abgabe', 'Goal,deadline,due'],
    book: ['Buch,Lesen,Lernen,Bibliothek,Buchclub', 'Book,reading,study,library'],
    hat: ['Studium,Uni,Prüfung,Klausur,Abschluss,Vorlesung', 'University,exam,graduation,lecture'],
    school: ['Schule,Kita,Elternabend,Unterricht', 'School,kindergarten,class,lesson'],
    idea: ['Idee,Projekt,Brainstorming', 'Idea,project,brainstorming'],
  } },
  { de: 'Gesundheit und Sport', en: 'Health and sport', icons: {
    medical: ['Arzt,Arzttermin,Krankenhaus,Untersuchung,Praxis', 'Doctor,hospital,check-up,medical'],
    tooth: ['Zahnarzt,Zahn,Zahnreinigung,Kieferorthopäde', 'Dentist,tooth'],
    pill: ['Tablette,Medikament,Apotheke,Rezept', 'Pill,medicine,pharmacy'],
    syringe: ['Impfung,Spritze,Blutabnahme', 'Vaccination,injection,blood test'],
    eye: ['Augenarzt,Optiker,Brille', 'Eye doctor,optician,glasses'],
    calm: ['Yoga,Meditation,Massage,Entspannung,Wellness', 'Yoga,meditation,massage,relax,spa'],
    gym: ['Training,Fitness,Gym,Krafttraining,Sport', 'Workout,fitness,gym,training,sport'],
    run: ['Laufen,Joggen,Marathon,Lauf', 'Run,running,jogging,marathon'],
    ball: ['Fußball,Spiel,Ball,Handball', 'Football,soccer,match,ball'],
    racket: ['Tennis,Padel,Badminton,Squash', 'Tennis,padel,badminton,squash'],
    swim: ['Schwimmen,Schwimmbad,Freibad', 'Swimming,pool'],
    edelweiss: ['Edelweiß,Alpenverein,Klettern,Kletterhalle,Bouldern,Alpen', 'Edelweiss,alpine club,climbing,bouldering,Alps'],
    snow: ['Ski,Skifahren,Winter,Schnee', 'Ski,skiing,winter,snow'],
  } },
  { de: 'Feiern und Familie', en: 'Celebrations and family', icons: {
    gift: ['Geschenk,Geburtstag,Weihnachten', 'Gift,present,birthday,christmas'],
    cake: ['Kuchen,Geburtstag,Torte,Jubiläum', 'Cake,birthday,anniversary'],
    party: ['Party,Feier,Fest,Luftballon,Silvester', 'Party,celebration,balloon'],
    rings: ['Hochzeit,Hochzeitstag,Verlobung,Ringe', 'Wedding,engagement,rings'],
    heart: ['Herz,Date,Liebe,Jahrestag,Valentinstag', 'Heart,date,love,anniversary,valentine'],
    star: ['Stern,Wichtig,Highlight', 'Star,important,highlight'],
    flag: ['Flagge,Feiertag,Start', 'Flag,public holiday,start'],
    tree: ['Weihnachtsbaum,Weihnachten,Advent,Wald', 'Christmas tree,christmas,advent,forest'],
    baby: ['Baby,Kind,Taufe,Hebamme,Babysitter', 'Baby,child,christening,babysitter'],
    church: ['Kirche,Gottesdienst,Konfirmation,Kommunion', 'Church,service,communion'],
    paw: ['Haustier,Hund,Katze,Tierarzt,Gassi', 'Pet,dog,cat,vet'],
    candle: ['Kerze,Gedenken,Beerdigung,Trauerfeier', 'Candle,memorial,funeral'],
  } },
  { de: 'Essen und Freizeit', en: 'Food and leisure', icons: {
    food: ['Essen,Restaurant,Dinner,Abendessen,Mittagessen,Lunch', 'Food,restaurant,dinner,lunch'],
    coffee: ['Kaffee,Café,Frühstück,Brunch,Tee,Pause', 'Coffee,café,breakfast,brunch,tea,break'],
    drink: ['Wein,Bar,Drinks,Weinprobe', 'Wine,bar,drinks'],
    beer: ['Bier,Stammtisch,Kneipe,Biergarten,Oktoberfest', 'Beer,pub'],
    pot: ['Kochen,Kochkurs,Grillen', 'Cooking,cooking class,barbecue'],
    music: ['Musik,Konzert,Chor,Bandprobe,Klavier', 'Music,concert,choir,band,piano'],
    mic: ['Mikrofon,Podcast,Karaoke,Interview', 'Microphone,podcast,karaoke,interview'],
    ticket: ['Ticket,Eintritt,Veranstaltung,Theater,Museum', 'Ticket,event,show,theatre,museum'],
    film: ['Kino,Film,Serie', 'Cinema,film,movie'],
    camera: ['Foto,Kamera,Fotoshooting', 'Photo,camera,photo shoot'],
    game: ['Spiele,Gaming,Spieleabend', 'Games,gaming,game night'],
    paint: ['Kunst,Malen,Basteln,Ausstellung', 'Art,painting,crafts,exhibition'],
  } },
  { de: 'Zuhause und Alltag', en: 'Home and everyday', icons: {
    home: ['Zuhause,Haus,Umzug,Wohnung,Besichtigung', 'Home,house,moving,flat,viewing'],
    key: ['Schlüssel,Übergabe,Einzug', 'Key,handover,moving in'],
    cart: ['Einkaufen,Einkauf,Supermarkt,Shopping', 'Shopping,groceries,supermarket'],
    box: ['Paket,Lieferung,Abholung', 'Parcel,delivery,pickup'],
    wrench: ['Reparatur,Handwerker,Wartung,Heizung', 'Repair,craftsman,maintenance'],
    clean: ['Putzen,Reinigung,Saugen,Aufräumen,Kehrwoche', 'Cleaning,vacuuming,tidying'],
    washer: ['Wäsche,Waschen,Waschmaschine', 'Laundry,washing machine'],
    bin: ['Müll,Mülltonne,Sperrmüll,Gelber Sack,Altpapier', 'Rubbish,trash,bin,recycling'],
    scissors: ['Friseur,Haare,Schneider', 'Hairdresser,haircut,barber'],
    plant: ['Pflanze,Garten,Gießen,Gartenarbeit', 'Plant,garden,watering'],
    sun: ['Sonne,Frei,Sommer', 'Sun,day off,summer'],
    moon: ['Nacht,Mond,Nachtschicht', 'Night,moon,night shift'],
    clock: ['Uhr,Zeit,Termin', 'Clock,time,appointment'],
    bell: ['Erinnerung,Glocke,Wecker', 'Reminder,bell,alarm'],
    power: ['Strom,Energie,Laden,Zählerstand', 'Power,energy,charging,electricity'],
  } },
];
export const ICONS: Record<string, Def> = Object.assign({}, ...GROUPS.map((g) => g.icons));
/** Chosen for an event that would get an icon by itself, but should have none. */
export const NO_ICON = 'none';

/** Flights and trips have an icon without anyone choosing it. */
export const ownIcon = (e: Pick<Ev, 'flight'>): string => (!e.flight ? '' : 'from' in e.flight ? 'plane' : 'trip' in e.flight ? 'suitcase' : '');
export function iconOf(e: Pick<Ev, 'flight' | 'icon'>): string | null { const i = e.icon || ownIcon(e); return ICONS[i] ? i : null; }

const words = (s: string) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);
/** Icons whose words start with everything typed. */
export function findIcons(q: string): string[] {
  const w = words(q);
  return Object.keys(ICONS).filter((k) => { const hay = words(`${ICONS[k][0]},${ICONS[k][1]}`); return w.every((x) => hay.some((h) => h.startsWith(x))); });
}
/** Up to four icons that fit a title, as an offer. German compounds count too: "Zahnarzttermin" finds the tooth. */
export function suggestIcons(title: string): string[] {
  const w = words(title).filter((x) => x.length > 2), rank = new Map<string, number>();
  for (const k of Object.keys(ICONS)) for (const h of words(`${ICONS[k][0]},${ICONS[k][1]}`)) for (const x of w) {
    const s = x === h ? 100 + h.length : h.length < 4 ? 0 : x.startsWith(h) ? 50 + h.length : x.endsWith(h) ? h.length : 0;
    if (s > (rank.get(k) ?? 0)) rank.set(k, s);
  }
  return [...rank].sort((a, b) => b[1] - a[1]).slice(0, 4).map((x) => x[0]);
}

// On the server the icon travels inside the flight column, so nobody has to change their database for it.
export function toCloud<T extends Ev>(e: T): Omit<T, 'icon'> { const { icon, ...x } = e; return icon ? { ...x, flight: { ...x.flight, icon } as unknown as Ev['flight'] } : x; }
export function fromCloud<T extends Ev>(e: T): T {
  if (!e.flight || !('icon' in e.flight)) return e;
  const { icon, ...rest } = e.flight as unknown as { icon: unknown };
  return { ...e, icon: typeof icon === 'string' ? icon : '', flight: Object.keys(rest).length ? (rest as unknown as Ev['flight']) : null };
}
