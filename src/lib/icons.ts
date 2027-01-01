// The app's own icons for events: one-colour line drawings on a 24 by 24 grid, with the words they are found by.
import type { Ev } from './types.ts';
import { fold } from './util.ts';

/** id: drawing, German words, English words. The first word is the name that is read out. */
type Def = [d: string, de: string, en: string];
export const GROUPS: { de: string; en: string; icons: Record<string, Def> }[] = [
  { de: 'Reise', en: 'Travel', icons: {
    plane: ['M10.200 13.800 3.500 11.300l1.200-1.200 7 .3 4.700-4.700c1-1 2.700-1.500 3.400-.8s.2 2.400-.8 3.400l-4.700 4.700.3 7-1.200 1.200-2.500-6.700-3 3 .3 2.300-.9.900-1.500-3-3-1.500.9-.9 2.300.3z', 'Flug,Flugzeug,Flughafen', 'Flight,plane,airport'],
    train: ['M7 3.500h10a2 2 0 0 1 2 2V15a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5.500a2 2 0 0 1 2-2zM5 11h14M8.500 14.500h.01M15.500 14.500h.01M8 18l-2 3M16 18l2 3', 'Zug,Bahn,ICE,S-Bahn,U-Bahn', 'Train,rail,metro,subway'],
    bus: ['M6 4h12a2 2 0 0 1 2 2v11.500H4V6a2 2 0 0 1 2-2zM4 12h16M7.500 17.500V20M16.500 17.500V20M8 14.800h.01M16 14.800h.01', 'Bus,Haltestelle', 'Bus,coach'],
    car: ['M4 12l2-5.500A2 2 0 0 1 7.900 5h8.200A2 2 0 0 1 18 6.500l2 5.500M3.500 12h17v6h-17zM6 18v2M18 18v2M7.500 15h.01M16.500 15h.01', 'Auto,Fahrt,Werkstatt,TÜV,Mietwagen,Fahrschule', 'Car,drive,garage,rental'],
    bike: ['M6 12a4 4 0 1 0 0 8 4 4 0 0 0 0-8M18 12a4 4 0 1 0 0 8 4 4 0 0 0 0-8M6 16l4-7h6l2 7M10 9l3.500 7H6M8.500 9h3M16 9l-.8-3H18', 'Fahrrad,Radtour,Rad', 'Bike,bicycle,cycling'],
    ship: ['M3.500 14h17l-2.500 5.500H6zM6 14V9h12v5M10 9V5h4v4M2.500 21.500h19', 'Schiff,Fähre,Kreuzfahrt,Boot,Segeln', 'Ship,ferry,cruise,boat,sailing'],
    suitcase: ['M6 8h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM9 8V4.500h6V8M8.500 8v12M15.500 8v12', 'Reise,Koffer,Urlaub,Ferien,packen', 'Trip,suitcase,travel,vacation,holiday,packing'],
    bed: ['M3 5v14M3 16h18M21 19v-5a3 3 0 0 0-3-3h-7v5M7 9.500a1.800 1.800 0 1 0 0 3.600 1.800 1.800 0 0 0 0-3.600', 'Hotel,Übernachtung,Bett,schlafen', 'Hotel,stay,bed,sleep'],
    tent: ['M12 5 3 19.500h18zM12 5l-1.500-2M12 5l1.500-2M12 12l-3.500 7.500M12 12l3.500 7.500', 'Camping,Zelt,Festival', 'Camping,tent,festival'],
    beach: ['M12 4a9 9 0 0 1 9 8H3a9 9 0 0 1 9-8zM12 2.500V4M12 12v8.500M5 20.500h14', 'Strand,Meer,Sonnenschirm', 'Beach,sea,parasol'],
    mountain: ['M2.500 19.500 9 7l4 7.500 2.500-4 6 9zM7 11l2 1.500 2-1.500', 'Berge,Wandern,Wanderung', 'Mountains,hike,hiking'],
    place: ['M12 21s-7-6.200-7-11.500a7 7 0 0 1 14 0C19 14.800 12 21 12 21M12 7a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5', 'Ort,Treffpunkt,Ausflug', 'Place,meeting point,outing'],
  } },
  { de: 'Arbeit und Lernen', en: 'Work and study', icons: {
    briefcase: ['M5 8h14a2 2 0 0 1 2 2v7.500a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2zM8.500 8V5h7v3M3 13h7.500M13.500 13H21M10.500 11.500h3v3h-3z', 'Arbeit,Büro,Job,Dienst,Schicht', 'Work,office,job,shift'],
    people: ['M8.500 11a3.300 3.300 0 1 0 0-6.600 3.300 3.300 0 0 0 0 6.600M2.500 19.500c0-3.300 2.600-5.300 6-5.300s6 2 6 5.300M15.500 4.800a3.200 3.200 0 0 1 0 6M17.500 14.600c2.500.6 4 2.400 4 4.900', 'Meeting,Besprechung,Team,Treffen,Teamrunde,Freunde', 'Meeting,team,group,friends'],
    board: ['M3 4h18M5 4v11h14V4M12 15v3M8 21l4-3 4 3M8.500 11.500l2.500-3 2 2 2.500-3', 'Präsentation,Workshop,Vortrag,Konferenz,Marketing', 'Presentation,workshop,talk,conference'],
    laptop: ['M6 5h12a1 1 0 0 1 1 1v9.500H5V6a1 1 0 0 1 1-1zM2.500 19h19l-2.500-3.500H5z', 'Laptop,Computer,Homeoffice,Webinar', 'Laptop,computer,home office,webinar'],
    phone: ['M6 3.500h3l1.700 4.500-2.200 1.700a12 12 0 0 0 5.800 5.800l1.700-2.200 4.500 1.700v3a2 2 0 0 1-2.200 2C10.800 19.400 4.600 13.200 4 5.700a2 2 0 0 1 2-2.200z', 'Anruf,Telefon,Telefonat,anrufen', 'Call,phone,telephone'],
    mail: ['M4 5.500h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1zM3.500 7l8.500 6.500L20.500 7', 'Brief,E-Mail,Post', 'Mail,letter,email'],
    document: ['M6 3h8l5 5v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M8.500 13h7M8.500 17h5', 'Dokument,Vertrag,Steuer,Antrag,Behörde,Amt', 'Document,contract,tax,form,office visit'],
    money: ['M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17M15.500 8.800A4.200 4.200 0 1 0 15.500 15.200M6.800 10.700h6M6.800 13.300h6', 'Geld,Zahlung,Rechnung,Miete,Gehalt,Bank', 'Money,payment,bill,rent,salary,bank'],
    target: ['M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 12h.01', 'Ziel,Frist,Deadline,Abgabe', 'Goal,deadline,due'],
    book: ['M12 6.500C10 5 7 4.500 3.500 4.500v13c3.500 0 6.500.5 8.500 2 2-1.500 5-2 8.500-2v-13C17 4.500 14 5 12 6.500zM12 6.500v13', 'Buch,Lesen,Lernen,Bibliothek,Buchclub', 'Book,reading,study,library'],
    hat: ['M12 5 2.500 9.500 12 14l9.500-4.500zM6.500 11.500V16c3 2.700 8 2.700 11 0v-4.500M21.500 9.500V15', 'Studium,Uni,Prüfung,Klausur,Abschluss,Vorlesung', 'University,exam,graduation,lecture'],
    school: ['M7 8a5 5 0 0 1 10 0v12H7zM10 4V2.500h4V4M7 13h10v7H7zM10.500 13v2.500h3V13M7 14H4.500v5.500H7M17 14h2.500v5.500H17', 'Schule,Kita,Elternabend,Unterricht', 'School,kindergarten,class,lesson'],
    idea: ['M9 17a6.500 6.500 0 1 1 6 0v1.500H9zM10 21.500h4', 'Idee,Projekt,Brainstorming', 'Idea,project,brainstorming'],
  } },
  { de: 'Gesundheit und Sport', en: 'Health and sport', icons: {
    medical: ['M9.500 4h5v5.500H20v5h-5.500V20h-5v-5.500H4v-5h5.500z', 'Arzt,Arzttermin,Krankenhaus,Untersuchung,Praxis', 'Doctor,hospital,check-up,medical'],
    tooth: ['M12 6.500C10.500 5.500 9 4 7 4 4.700 4 3.800 6 4 8.500c.2 2.200 1.200 3.300 1.500 5.500.4 3 .8 6.500 2.500 6.500 2.200 0 1.800-5.500 4-5.500s1.800 5.500 4 5.500c1.700 0 2.100-3.500 2.500-6.500.3-2.200 1.300-3.300 1.500-5.500C20.200 6 19.300 4 17 4c-2 0-3.500 1.500-5 2.500z', 'Zahnarzt,Zahn,Zahnreinigung,Kieferorthopäde', 'Dentist,tooth'],
    pill: ['M5 12.500l7.500-7.500a4.600 4.600 0 0 1 6.500 6.500L11.500 19A4.600 4.600 0 0 1 5 12.500zM8.800 8.800l6.500 6.500', 'Tablette,Medikament,Apotheke,Rezept', 'Pill,medicine,pharmacy'],
    syringe: ['M17 3l4 4M19 5l-3 3M9 7l8 8-6.500 5H7l-3-3v-3.500zM7 17l-4 4M12 10l-2 2M14.500 12.500l-2 2', 'Impfung,Spritze,Blutabnahme', 'Vaccination,injection,blood test'],
    eye: ['M2.500 12C5 7.500 8.300 5.500 12 5.500s7 2 9.500 6.500c-2.500 4.500-5.800 6.500-9.500 6.500s-7-2-9.500-6.500zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6', 'Augenarzt,Optiker,Brille', 'Eye doctor,optician,glasses'],
    calm: ['M12 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4M12 10.500v5M12 10.500c-3 0-4.500 2-6.500 4.500M12 10.500c3 0 4.500 2 6.500 4.500M12 15.500l-7 3c0 2 14 2 14 0z', 'Yoga,Meditation,Massage,Entspannung,Wellness', 'Yoga,meditation,massage,relax,spa'],
    gym: ['M7 6.500v11M17 6.500v11M4 9v6M20 9v6M7 12h10M2 12h2M20 12h2', 'Training,Fitness,Gym,Krafttraining,Sport', 'Workout,fitness,gym,training,sport'],
    run: ['M4 16.500V9.500l3 1.500 3.500-3 3.500 5 5 2a2.500 2.500 0 0 1 1.500 2.500V19H6a2 2 0 0 1-2-2.500zM11 10.500l-1.800 1.300M13 13l-1.800 1.300', 'Laufen,Joggen,Marathon,Lauf', 'Run,running,jogging,marathon'],
    ball: ['M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17M12 8.500l3.500 2.500-1.300 4h-4.400l-1.300-4zM12 8.500V4M15.500 11l4.500-1.500M14.200 15l2.800 3.500M9.800 15 7 18.500M8.500 11 4 9.500', 'Fußball,Spiel,Ball,Handball', 'Football,soccer,match,ball'],
    racket: ['M14.500 3.500a6 6 0 0 1 4.200 10.200c-2.300 2.300-5.700 2.200-8 0s-2.300-5.700 0-8a5.500 5.500 0 0 1 3.800-2.200zM10.700 13.700 4 20.500M12 7.500l5.500 5.500M16.500 6 11 11.500', 'Tennis,Padel,Badminton,Squash', 'Tennis,padel,badminton,squash'],
    swim: ['M16.500 5.500a2 2 0 1 0 0 4 2 2 0 0 0 0-4M3.500 13l7-6.500 5.500 6M2.500 16c1.600 0 1.600 1.200 3.200 1.200S7.300 16 8.900 16s1.600 1.200 3.100 1.200S13.600 16 15.200 16s1.600 1.200 3.200 1.200S20 16 21.500 16M4.500 20.500h15', 'Schwimmen,Schwimmbad,Freibad', 'Swimming,pool'],
    edelweiss: ['M10.7 9.1Q9.0 5.7 12.0 2.2Q15.0 5.7 13.3 9.1M13.9 9.4Q16.0 6.2 20.5 7.1Q19.0 11.4 15.2 11.7M15.2 12.3Q19.0 12.6 20.5 16.9Q16.0 17.8 13.9 14.6M13.3 14.9Q15.0 18.3 12.0 21.8Q9.0 18.3 10.7 14.9M10.1 14.6Q8.0 17.8 3.5 16.9Q5.0 12.6 8.8 12.3M8.8 11.7Q5.0 11.4 3.5 7.1Q8.0 6.2 10.1 9.4M12 11.99v.02', 'Edelweiß,Alpenverein,Klettern,Kletterhalle,Bouldern,Alpen', 'Edelweiss,alpine club,climbing,bouldering,Alps'],
    snow: ['M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9M9.500 4.500 12 7l2.500-2.500M9.500 19.500 12 17l2.500 2.500', 'Ski,Skifahren,Winter,Schnee', 'Ski,skiing,winter,snow'],
  } },
  { de: 'Feiern und Familie', en: 'Celebrations and family', icons: {
    gift: ['M4 8h16v4H4zM5.500 12v8.500h13V12M12 8v12.500M12 8C9 8 7 7 7 5.300 7 3 11 2.800 12 8c1-5.200 5-5 5-2.700C17 7 15 8 12 8', 'Geschenk,Geburtstag,Weihnachten', 'Gift,present,birthday,christmas'],
    cake: ['M4 20.500h16V14a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2zM4 16.500c1.600 1.300 2.700 1.300 4 0 1.300 1.300 2.700 1.300 4 0 1.300 1.300 2.700 1.300 4 0 1.300 1.300 2.400 1.300 4 0M12 12V8M12 5.300c-1.200-1-.8-2 0-3 .8 1 1.200 2 0 3', 'Kuchen,Geburtstag,Torte,Jubiläum', 'Cake,birthday,anniversary'],
    party: ['M12 3c3.300 0 5.500 2.600 5.500 5.800 0 3.400-2.700 6.700-5.500 6.700s-5.500-3.300-5.500-6.700C6.500 5.600 8.700 3 12 3zM10.800 17.500h2.400L12 15.500zM12 17.500c0 2-2 2-1 4M9.500 8.500A2.600 2.600 0 0 1 12 6', 'Party,Feier,Fest,Luftballon,Silvester', 'Party,celebration,balloon'],
    rings: ['M9 9a5.500 5.500 0 1 0 0 11A5.500 5.500 0 0 0 9 9M15 9a5.500 5.500 0 1 1-2.500 10.400M12.500 9.600A5.500 5.500 0 0 1 15 9M7 5.500 9 3.500l2 2L9 8z', 'Hochzeit,Hochzeitstag,Verlobung,Ringe', 'Wedding,engagement,rings'],
    heart: ['M12 20.500C6 16 3 12.500 3 9a4.700 4.700 0 0 1 9-2 4.700 4.700 0 0 1 9 2c0 3.500-3 7-9 11.500z', 'Herz,Date,Liebe,Jahrestag,Valentinstag', 'Heart,date,love,anniversary,valentine'],
    star: ['M12 3.500l2.600 5.500 6 .8-4.400 4.200 1.100 6L12 17.100 6.700 20l1.100-6L3.400 9.800l6-.8z', 'Stern,Wichtig,Highlight', 'Star,important,highlight'],
    flag: ['M5.500 21.500V3.500M5.500 4.500c4-2.500 7 2.500 13 0v9.500c-6 2.500-9-2.500-13 0', 'Flagge,Feiertag,Start', 'Flag,public holiday,start'],
    tree: ['M12 2.500 7.500 8.500h2L5.500 14h3L4 19h16l-4.500-5h3l-4-5.500h2zM12 19v3', 'Weihnachtsbaum,Weihnachten,Advent,Wald', 'Christmas tree,christmas,advent,forest'],
    baby: ['M9 2.500h6v3H9zM8 5.500h8l1 3.500H7zM7 9h10v10.500a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2zM13.500 12.500H17M13.500 16H17', 'Baby,Kind,Taufe,Hebamme,Babysitter', 'Baby,child,christening,babysitter'],
    church: ['M12 2v5M10 4h4M6 21V12l6-5 6 5v9zM10 21v-4.500a2 2 0 0 1 4 0V21', 'Kirche,Gottesdienst,Konfirmation,Kommunion', 'Church,service,communion'],
    paw: ['M12 12.500c-3 0-5.500 3-5.500 5.300 0 3.200 3.200 1.900 5.500 1.900s5.500 1.300 5.500-1.900c0-2.300-2.500-5.300-5.500-5.300M5 9.500v1.500M9.300 5.500V7.500M14.700 5.500V7.500M19 9.500v1.500', 'Haustier,Hund,Katze,Tierarzt,Gassi', 'Pet,dog,cat,vet'],
    candle: ['M9 11h6v10H9zM6 21h12M12 11V9M12 8.500c-2-1.500-1.300-3.300 0-5.500 1.300 2.200 2 4 0 5.500', 'Kerze,Gedenken,Beerdigung,Trauerfeier', 'Candle,memorial,funeral'],
  } },
  { de: 'Essen und Freizeit', en: 'Food and leisure', icons: {
    food: ['M5 3v5a2.500 2.500 0 0 0 5 0V3M7.500 3v18M17.500 13.500V21M17.500 13.500H14V8c0-3 1.500-5 3.500-5z', 'Essen,Restaurant,Dinner,Abendessen,Mittagessen,Lunch', 'Food,restaurant,dinner,lunch'],
    coffee: ['M4.500 9h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM16.500 10.500h1.500a2.500 2.500 0 0 1 0 5h-1.500M8 3v3M12.500 3v3', 'Kaffee,Café,Frühstück,Brunch,Tee,Pause', 'Coffee,café,breakfast,brunch,tea,break'],
    drink: ['M7 3h10l-.6 6a4.400 4.400 0 0 1-8.800 0zM12 13.500V20.500M8 20.500h8M7.300 7.500h9.400', 'Wein,Bar,Drinks,Weinprobe', 'Wine,bar,drinks'],
    beer: ['M5.500 8h10v12.500h-10zM15.500 10.500H18a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-2.500M9 12v5M12 12v5M5.500 8a2.500 2.500 0 0 1 1.500-4.500c1-1.500 4-1.500 5 0a2.300 2.300 0 0 1 3.500 4.500', 'Bier,Stammtisch,Kneipe,Biergarten,Oktoberfest', 'Beer,pub'],
    pot: ['M5 10h14v7a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3zM2.500 12.500H5M19 12.500h2.500M4 7h16M12 7V4.500', 'Kochen,Kochkurs,Grillen', 'Cooking,cooking class,barbecue'],
    music: ['M9 17.500V5.500L19.500 3.500v12M6.500 15a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5M17 13a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5', 'Musik,Konzert,Chor,Bandprobe,Klavier', 'Music,concert,choir,band,piano'],
    mic: ['M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21M8.500 21h7', 'Mikrofon,Podcast,Karaoke,Interview', 'Microphone,podcast,karaoke,interview'],
    ticket: ['M3 6.500h18v3.800a1.800 1.800 0 0 0 0 3.500v3.700H3v-3.700a1.800 1.800 0 0 0 0-3.500zM14.500 6.500v2M14.500 11v2M14.500 15.500v2', 'Ticket,Eintritt,Veranstaltung,Theater,Museum', 'Ticket,event,show,theatre,museum'],
    film: ['M4 9.500h16v10H4zM4 9.500 3.300 6.500 18.800 3l.7 3zM8 5.400l2.500 2.800M13 4.300l2.500 2.800', 'Kino,Film,Serie', 'Cinema,film,movie'],
    camera: ['M4.500 7.500H8L9.500 5h5L16 7.500h3.500A1.500 1.500 0 0 1 21 9v9a1.500 1.500 0 0 1-1.500 1.500h-15A1.500 1.500 0 0 1 3 18V9a1.500 1.500 0 0 1 1.500-1.500zM12 9.800a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7', 'Foto,Kamera,Fotoshooting', 'Photo,camera,photo shoot'],
    game: ['M7.500 7h9a5 5 0 0 1 5 5.500c-.2 2.500-.7 5.500-2.700 5.500s-2.300-3-4.300-3h-5c-2 0-2.300 3-4.300 3s-2.500-3-2.700-5.500a5 5 0 0 1 5-5.500zM8 9.500v3M6.500 11h3M15 11h.01M17.500 11h.01', 'Spiele,Gaming,Spieleabend', 'Games,gaming,game night'],
    paint: ['M12 3.500a8.500 8.500 0 0 0 0 17c1.800 0 2-1.200 1.500-2.300-.7-1.600.2-2.700 1.800-2.700h2.200c2 0 3-1.300 3-3.500 0-4.700-3.800-8.500-8.500-8.500zM7.500 12h.01M9.500 8h.01M14.500 8h.01', 'Kunst,Malen,Basteln,Ausstellung', 'Art,painting,crafts,exhibition'],
  } },
  { de: 'Zuhause und Alltag', en: 'Home and everyday', icons: {
    home: ['M3.500 11.500 12 4l8.500 7.500M5.500 10v10.500h13V10M10 20.500V14h4v6.500', 'Zuhause,Haus,Umzug,Wohnung,Besichtigung', 'Home,house,moving,flat,viewing'],
    key: ['M8 11a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9M11.200 12.300 20 3.500M16 7.500l3 3M8 15.500h.01', 'Schlüssel,Übergabe,Einzug', 'Key,handover,moving in'],
    cart: ['M2.500 4H5l2.500 11h10.500L20.500 7.500H6M9 18.500a1 1 0 1 0 0 2 1 1 0 0 0 0-2M16.500 18.500a1 1 0 1 0 0 2 1 1 0 0 0 0-2', 'Einkaufen,Einkauf,Supermarkt,Shopping', 'Shopping,groceries,supermarket'],
    box: ['M12 3l8.500 4.500v9L12 21l-8.500-4.500v-9zM3.500 7.500 12 12l8.500-4.500M12 12v9M7.700 5.300l8.500 4.500', 'Paket,Lieferung,Abholung', 'Parcel,delivery,pickup'],
    wrench: ['M20 7.500a5 5 0 0 1-6.700 4.700L7 18.500a2.100 2.100 0 0 1-3-3l6.300-6.300A5 5 0 0 1 16.500 3l-2.800 2.800.5 3 3 .5z', 'Reparatur,Handwerker,Wartung,Heizung', 'Repair,craftsman,maintenance'],
    clean: ['M18.500 3l-6 8M8.500 10l7 5-2.500 6H4c2-2 3-6.500 4.500-11zM8 21l1.500-3.500', 'Putzen,Reinigung,Saugen,Aufräumen,Kehrwoche', 'Cleaning,vacuuming,tidying'],
    washer: ['M5 3h14v18H5zM5 7.500h14M12 10a4.200 4.200 0 1 0 0 8.400 4.200 4.200 0 0 0 0-8.400M8 5.300h.01M9 14.500c2-1 4 1 6 0', 'Wäsche,Waschen,Waschmaschine', 'Laundry,washing machine'],
    bin: ['M4 6.500h16M9 6.500V3.500h6v3M6 6.500l1 14h10l1-14M10 10.500v6M14 10.500v6', 'Müll,Mülltonne,Sperrmüll,Gelber Sack,Altpapier', 'Rubbish,trash,bin,recycling'],
    scissors: ['M6 4a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5M6 15a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5M8 8l12.500 9.500M8 16 20.500 6.500', 'Friseur,Haare,Schneider', 'Hairdresser,haircut,barber'],
    plant: ['M12 21v-9M12 14c-5 0-7.500-2.500-7.500-7 5 0 7.500 2.500 7.500 7M12 11c0-4.500 2.500-7 7.500-7 0 4.500-2.500 7-7.500 7', 'Pflanze,Garten,Gießen,Gartenarbeit', 'Plant,garden,watering'],
    sun: ['M12 7.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.400 1.400M17.600 17.600 19 19M19 5l-1.400 1.400M6.400 17.600 5 19', 'Sonne,Frei,Sommer', 'Sun,day off,summer'],
    moon: ['M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z', 'Nacht,Mond,Nachtschicht', 'Night,moon,night shift'],
    clock: ['M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17M12 7.500V12l3.500 2', 'Uhr,Zeit,Termin', 'Clock,time,appointment'],
    bell: ['M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15zM10 21h4', 'Erinnerung,Glocke,Wecker', 'Reminder,bell,alarm'],
    power: ['M13 2.500 5 13.500h6l-1 8 8-11h-6z', 'Strom,Energie,Laden,Zählerstand', 'Power,energy,charging,electricity'],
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
  return Object.keys(ICONS).filter((k) => { const hay = words(`${ICONS[k][1]},${ICONS[k][2]}`); return w.every((x) => hay.some((h) => h.startsWith(x))); });
}
/** Up to four icons that fit a title, as an offer. German compounds count too: "Zahnarzttermin" finds the tooth. */
export function suggestIcons(title: string): string[] {
  const w = words(title).filter((x) => x.length > 2), rank = new Map<string, number>();
  for (const k of Object.keys(ICONS)) for (const h of words(`${ICONS[k][1]},${ICONS[k][2]}`)) for (const x of w) {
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
